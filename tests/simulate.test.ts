import { describe, expect, it } from 'vitest';
import { simulate } from '../src/seed/simulate';
import { PRODUCTS } from '../src/seed/catalog';

const NOW = Date.UTC(2026, 10, 24, 22, 0, 0);
const sim = simulate(NOW);

describe('demo data', () => {
    it('is the same every run', () => {
        const again = simulate(NOW);
        expect(again.orders.length).toBe(sim.orders.length);
        expect(again.finished).toEqual(sim.finished);
    });

    it('never overspends a supply purchase, and never goes negative', () => {
        for (const lot of sim.lots) {
            const used = sim.batches.flatMap((b) => b.usage).filter((u) => u.lot === lot.id).reduce((s, u) => s + u.qty, 0);
            expect(lot.remaining).toBeGreaterThanOrEqual(0);
            expect(used + lot.remaining).toBeCloseTo(lot.qty, 3);
        }
    });

    it('only uses supplies after they were bought', () => {
        const bought = new Map(sim.lots.map((l) => [l.id, l.purchasedMs]));
        for (const b of sim.batches) for (const u of b.usage) expect(bought.get(u.lot)!).toBeLessThanOrEqual(b.madeMs);
    });

    it('keeps finished stock equal to made - sold + adjusted, and never negative', () => {
        for (const p of PRODUCTS) {
            const made = sim.batches.filter((b) => b.product === p.key).reduce((s, b) => s + b.qty, 0);
            const sold = sim.orders.flatMap((o) => o.items).filter((i) => i.product === p.key).reduce((s, i) => s + i.qty, 0);
            const adjusted = sim.adjustments.filter((a) => a.product === p.key).reduce((s, a) => s + a.change, 0);
            expect(sim.finished[p.key]).toBe(made - sold + adjusted);
            expect(sim.finished[p.key]).toBeGreaterThanOrEqual(0);
        }
    });

    it('tells the intended story', () => {
        const sold = new Set(sim.orders.flatMap((o) => o.items.map((i) => i.product)));
        expect(sold.has('eucalyptus')).toBe(false);
        expect(sim.batches.some((b) => b.product === 'eucalyptus')).toBe(false);
        expect(sim.finished['cedar-candle']).toBeGreaterThan(0);
        expect(sim.orders.length).toBeGreaterThan(500);
        expect(sim.orders.every((o) => o.orderedMs <= NOW)).toBe(true);
    });
});
