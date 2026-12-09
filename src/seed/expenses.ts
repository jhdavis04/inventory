import type { SimOrder } from './simulate';

export type SeedExpense = { category: string; description: string; amount: number; date: string };

const isoDate = (ms: number) => new Date(ms).toISOString().slice(0, 10);
const round2 = (n: number) => Math.round(n * 100) / 100;

export function buildExpenses(orders: SimOrder[], startMs: number, nowMs: number): SeedExpense[] {
    const first = isoDate(startMs);
    const last = isoDate(nowMs);

    const ordersByMonth = new Map<string, number>();
    const etsyRevenueByMonth = new Map<string, number>();
    for (const o of orders) {
        const month = isoDate(o.orderedMs).slice(0, 7);
        ordersByMonth.set(month, (ordersByMonth.get(month) ?? 0) + 1);
        if (o.channel === 'etsy') {
            const revenue = o.items.reduce((sum, it) => sum + it.qty * it.unitPrice, 0);
            etsyRevenueByMonth.set(month, (etsyRevenueByMonth.get(month) ?? 0) + revenue);
        }
    }

    const out: SeedExpense[] = [];
    const add = (date: string, category: string, description: string, amount: number) => {
        if (date >= first && date <= last && amount > 0) out.push({ category, description, amount: round2(amount), date });
    };

    const start = new Date(startMs);
    const end = new Date(nowMs);
    let y = start.getUTCFullYear();
    let m = start.getUTCMonth();
    let index = 0;

    while (y < end.getUTCFullYear() || (y === end.getUTCFullYear() && m <= end.getUTCMonth())) {
        const month = `${y}-${String(m + 1).padStart(2, '0')}`;
        const day = (d: number) => `${month}-${String(d).padStart(2, '0')}`;
        const previous = new Date(Date.UTC(y, m - 1, 1)).toISOString().slice(0, 7);

        add(day(1), 'Rent', 'Studio rent', 350);
        add(day(2), 'Platform fees', 'Etsy fees for last month', (etsyRevenueByMonth.get(previous) ?? 0) * 0.095);
        add(day(5), 'Software', 'Inventory and email software', 29);
        add(day(12), 'Advertising', 'Etsy and social ads', 55 + (m >= 9 ? 90 : 0) + ((m * 7) % 5) * 8);
        add(day(27), 'Shipping', 'Labels and packaging', (ordersByMonth.get(month) ?? 0) * 3.1);
        if (index === 2) add(day(14), 'Equipment', 'Wax melting pot', 180);
        if (m === 9 || m === 10) add(day(18), 'Events', 'Craft fair booth fee', 85);

        index += 1;
        m += 1;
        if (m > 11) { m = 0; y += 1; }
    }
    return out;
}