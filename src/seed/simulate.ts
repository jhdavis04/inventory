import { PRODUCTS, SUPPLIES } from './catalog';
import type { ProductDef } from './catalog';

const H = 3_600_000;
const DAY = 24 * H;
const round2 = (n: number) => Math.round(n * 100) / 100;
const round4 = (n: number) => Math.round(n * 10_000) / 10_000;

export type SimLot = {
    id: number; supply: string; purchasedMs: number;
    qty: number; remaining: number; unitCost: number; totalCost: number;
};
export type SimBatch = {
    id: number; product: string; madeMs: number; qty: number;
    usage: { lot: number; qty: number }[];
};
export type SimItem = { product: string; qty: number; unitPrice: number; unitCost: number | null };
export type SimOrder = {
    id: number; channel: 'etsy' | 'site'; orderedMs: number;
    items: SimItem[]; stockAfter: Record<string, number>;
};
export type SimAdjustment = { product: string; ms: number; change: number; reason: string; note: string };
export type SimResult = {
    startMs: number;
    lots: SimLot[]; batches: SimBatch[]; orders: SimOrder[]; adjustments: SimAdjustment[];
    finished: Record<string, number>;
};

export function makeRng(seed: number) {
    let a = seed >>> 0;
    return () => {
        a = (a + 0x6d2b79f5) >>> 0;
        let t = a;
        t = Math.imul(t ^ (t >>> 15), t | 1);
        t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
        return ((t ^ (t >>> 14)) >>> 0) / 4_294_967_296;
    };
}

function poisson(lambda: number, rng: () => number): number {
    const limit = Math.exp(-lambda);
    let k = 0;
    let p = 1;
    do {
        k += 1;
        p *= rng();
    } while (p > limit);
    return k - 1;
}

const MONTH_FACTOR = [0.8, 0.85, 0.9, 0.95, 1.0, 0.95, 0.9, 0.95, 1.0, 1.2, 1.6, 1.9];
const WEEKDAY_FACTOR = [1.15, 0.9, 0.9, 0.95, 1.0, 1.05, 1.2];

function adjustmentsDue(date: Date, dayIndex: number) {
    const due: { product: string; change: number; reason: string; note: string }[] = [];
    if (date.getUTCMonth() === 9 && date.getUTCDate() === 15) {
        due.push({ product: 'giftset', change: 30, reason: 'restock', note: 'Assembled holiday gift sets' });
    }
    if (dayIndex === 90) due.push({ product: 'lav-candle', change: -2, reason: 'damaged', note: 'Cracked jars found while packing' });
    if (dayIndex === 210) due.push({ product: 'vanilla-candle', change: -1, reason: 'gift', note: 'Gift for a craft fair organizer' });
    if (dayIndex === 300) due.push({ product: 'citrus-bomb', change: 3, reason: 'recount', note: 'Shelf count found 3 extra' });
    return due;
}

export function simulate(nowMs: number, seed = 20261124): SimResult {
    const rng = makeRng(seed);
    const today = new Date(nowMs);
    const todayNoon = Date.UTC(today.getUTCFullYear(), today.getUTCMonth(), today.getUTCDate(), 12);
    const startMs = todayNoon - 364 * DAY;

    const lots: SimLot[] = [];
    const batches: SimBatch[] = [];
    const orders: SimOrder[] = [];
    const adjustments: SimAdjustment[] = [];
    const finished: Record<string, number> = Object.fromEntries(PRODUCTS.map((p) => [p.key, 0]));
    const latestUnitCost = new Map<string, number>();
    const supplyDefs = new Map(SUPPLIES.map((s) => [s.key, s]));
    const productDefs = new Map(PRODUCTS.map((p) => [p.key, p]));

    const remainingOf = (supply: string) =>
        lots.filter((l) => l.supply === supply).reduce((sum, l) => sum + l.remaining, 0);

    function buyLot(supply: string, atMs: number, dayIndex: number) {
        const def = supplyDefs.get(supply)!;
        const unitCost = round4(def.unitCost * (1 + 0.05 * (dayIndex / 364)) * (1 + (rng() - 0.5) * 0.06));
        lots.push({
            id: lots.length + 1, supply, purchasedMs: atMs,
            qty: def.lotQty, remaining: def.lotQty, unitCost, totalCost: round4(def.lotQty * unitCost),
        });
        latestUnitCost.set(supply, unitCost);
    }

    function makeBatch(p: ProductDef, atMs: number, dayIndex: number) {
        const size = p.batchSize ?? 0;
        const usage = new Map<number, number>();

        for (const line of p.recipe) {
            let need = round4(line.qty * size);
            while (remainingOf(line.supply) < need - 1e-9) buyLot(line.supply, atMs - 22 * H, dayIndex);

            for (const lot of lots) {
                if (need <= 1e-9) break;
                if (lot.supply !== line.supply || lot.remaining <= 1e-9) continue;
                const take = round4(Math.min(lot.remaining, need));
                lot.remaining = round4(lot.remaining - take);
                usage.set(lot.id, round4((usage.get(lot.id) ?? 0) + take));
                need = round4(need - take);
            }
        }

        batches.push({
            id: batches.length + 1, product: p.key, madeMs: atMs, qty: size,
            usage: [...usage].map(([lot, qty]) => ({ lot, qty })),
        });
        finished[p.key] += size;
    }

    function unitCostOf(p: ProductDef): number | null {
        if (p.recipe.length === 0) return p.manualCost ?? null;
        let total = 0;
        for (const line of p.recipe) {
            const cost = latestUnitCost.get(line.supply);
            if (cost === undefined) return null;
            total += line.qty * cost;
        }
        return round2(total);
    }

    function pickProduct(date: Date): ProductDef | undefined {
        const holiday = date.getUTCMonth() >= 10;
        const weights = PRODUCTS.map((p) => (p.holidayWeight !== undefined ? (holiday ? p.holidayWeight : 0) : p.weight));
        const total = weights.reduce((a, b) => a + b, 0);
        let roll = rng() * total;
        for (let n = 0; n < PRODUCTS.length; n++) {
            roll -= weights[n];
            if (roll < 0) return PRODUCTS[n];
        }
        return undefined;
    }

    for (let i = 0; i <= 364; i++) {
        const dayMs = startMs + i * DAY;
        const date = new Date(dayMs);
        const isLast = i === 364;
        const batchMs = isLast ? nowMs - 5.5 * H : dayMs - 6 * H;

        for (const p of PRODUCTS) {
            if (p.batchSize && finished[p.key] < (p.reorderBelow ?? 0)) makeBatch(p, batchMs, i);
        }

        for (const a of adjustmentsDue(date, i)) {
            if (finished[a.product] + a.change < 0) continue;
            finished[a.product] += a.change;
            adjustments.push({ ...a, ms: batchMs + 60_000 });
        }

        const growth = 0.6 + 0.8 * (i / 364);
        const lambda = 2.4 * MONTH_FACTOR[date.getUTCMonth()] * growth * WEEKDAY_FACTOR[date.getUTCDay()];

        const times = Array.from({ length: poisson(lambda, rng) }, () =>
            isLast ? nowMs - (0.02 + rng() * 0.98) * 5 * H : dayMs + (rng() * 10 - 5) * H,
        ).sort((a, b) => a - b);

        for (const orderedMs of times) {
            const wanted = new Map<string, number>();
            const lineCount = 1 + (rng() < 0.35 ? 1 : 0) + (rng() < 0.12 ? 1 : 0);
            for (let n = 0; n < lineCount; n++) {
                const p = pickProduct(date);
                if (!p) continue;
                const qty = rng() < 0.7 ? 1 : rng() < 0.7 ? 2 : 3;
                wanted.set(p.key, (wanted.get(p.key) ?? 0) + qty);
            }

            const items: SimItem[] = [];
            for (const [key, wantQty] of wanted) {
                const qty = Math.min(wantQty, finished[key]);
                if (qty <= 0) continue;
                finished[key] -= qty;
                const p = productDefs.get(key)!;
                items.push({ product: key, qty, unitPrice: p.price, unitCost: unitCostOf(p) });
            }
            if (items.length === 0) continue;

            orders.push({
                id: orders.length + 1,
                channel: rng() < 0.78 ? 'etsy' : 'site',
                orderedMs,
                items,
                stockAfter: Object.fromEntries(items.map((it) => [it.product, finished[it.product]])),
            });
        }
    }

    return { startMs, lots, batches, orders, adjustments, finished };
}