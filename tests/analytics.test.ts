import 'temporal-polyfill/full/global';
import { describe, expect, it } from 'vitest';
import { leastProducts, salesSeries, toSaleLines } from '../src/lib/analytics';
import { budgetReport } from '../src/lib/budget';

const d = (s: string) => Temporal.PlainDate.from(s);

const order = (id: number, iso: string, price: string, cost: string | null) => ({
    id,
    salesChannelId: 1,
    orderedAt: Temporal.Instant.from(iso),
    items: [{ productId: 1, title: 'Candle', quantity: 2, unitPrice: price, unitCost: cost }],
});

describe('sales', () => {
    it('assigns a sale to the business timezone, not UTC', () => {
        const lines = toSaleLines([order(1, '2026-11-01T03:00:00Z', '10.00', '4.00')], 'America/Chicago');
        expect(lines[0].date.toString()).toBe('2026-10-31');
    });

    it('fills empty months, reports changes, and only counts profit where cost is known', () => {
        const lines = toSaleLines(
            [order(1, '2026-01-15T18:00:00Z', '10.00', '4.00'), order(2, '2026-03-02T18:00:00Z', '10.00', null)],
            'UTC',
        );
        const series = salesSeries(lines, { from: d('2026-01-01'), to: d('2026-03-31') }, 'month', d('2026-04-15'));

        expect(series.map((b) => b.revenue)).toEqual([20, 0, 20]);
        expect(series[0].profit).toBe(12);
        expect(series[2].costCoverage).toBe(0);
        expect(series[1].revenueChange).toBe(-100);
        expect(series[2].revenueChange).toBeNull();
    });

    it('builds daily buckets and flags today as partial', () => {
        const lines = toSaleLines([order(1, '2026-05-10T15:00:00Z', '10.00', '4.00')], 'UTC');
        const series = salesSeries(lines, { from: d('2026-05-08'), to: d('2026-05-10') }, 'day', d('2026-05-10'));

        expect(series.map((b) => b.start)).toEqual(['2026-05-08', '2026-05-09', '2026-05-10']);
        expect(series.map((b) => b.partial)).toEqual([false, false, true]);
    });
});

describe('rankings', () => {
    it('includes products with no sales, and skips ones created after the range began', () => {
        const lines = toSaleLines([order(1, '2026-04-10T18:00:00Z', '10.00', '4.00')], 'UTC');
        const result = leastProducts(
            lines,
            [
                { id: 1, name: 'Candle', createdOn: d('2026-01-01') },
                { id: 2, name: 'Soap', createdOn: d('2026-01-01') },
                { id: 3, name: 'New thing', createdOn: d('2026-05-01') },
            ],
            d('2026-04-01'),
            'units',
            10,
        );

        expect(result.products.map((p) => p.name)).toEqual(['Soap', 'Candle']);
        expect(result.excludedNewProducts).toBe(1);
    });
});

describe('budget', () => {
    const entry = (date: string, dollars: number) => ({ date: d(date), category: 'Rent', cents: dollars * 100 });

    it('averages finished months, ignores months before any spending, and flags over and under', () => {
        const report = budgetReport(
            [entry('2026-01-05', 100), entry('2026-02-05', 300), entry('2026-03-05', 200)],
            d('2026-04-10'),
            6,
        );

        expect(report.monthsInAverage).toBe(3);
        expect(report.averageMonthly).toBe(200);
        expect(report.months.map((m) => m.status)).toEqual(['under', 'over', 'on_track', 'under']);
        expect(report.months[3].partial).toBe(true);
    });
});
