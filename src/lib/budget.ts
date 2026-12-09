export const SUPPLIES_CATEGORY = 'Supplies';
const TOLERANCE = 0.05; // within five percent to stay on track (may change later) (may make possible to be changed business to busines)

export type ExpenseEntry = { date: Temporal.PlainDate; category: string; cents: number };

type Status = 'under' | 'over' | 'on_track';

const statusFor = (cents: number, average: number, partial: boolean): Status => {
    // over or under the average spending
    if (partial) return cents > average ? 'over' : 'under'; 
    if (cents > average * (1 + TOLERANCE)) return 'over';
    if (cents < average * (1 - TOLERANCE)) return 'under';
    return 'on_track';
};

export function budgetReport(entries: ExpenseEntry[], today: Temporal.PlainDate, completedMonths: number) {
    const thisMonth = today.toPlainYearMonth();

    const byMonth = new Map<string, { cents: number; categories: Map<string, number> }>();
    for (const e of entries) {
        const key = e.date.toPlainYearMonth().toString(); // "2026-11"
        const month = byMonth.get(key) ?? { cents: 0, categories: new Map<string, number>() };
        month.cents += e.cents;
        month.categories.set(e.category, (month.categories.get(e.category) ?? 0) + e.cents);
        byMonth.set(key, month);
    }

    // compares against number of past finished months, ensures does not go before first month of spending
    const firstMonth = [...byMonth.keys()].sort()[0];
    const finished: Temporal.PlainYearMonth[] = [];
        for (let back = completedMonths; back >= 1; back--) {
            const month = thisMonth.subtract({ months: back });
            if (firstMonth !== undefined && month.toString() >= firstMonth) finished.push(month);
    }

    const totalOf = (m: Temporal.PlainYearMonth) => byMonth.get(m.toString())?.cents ?? 0;
    const averageCents = finished.length
        ? Math.round(finished.reduce((sum, m) => sum + totalOf(m), 0) / finished.length)
        : null;

    const describe = (month: Temporal.PlainYearMonth, partial: boolean) => {
        const data = byMonth.get(month.toString());
        const cents = data?.cents ?? 0;
        return {
            month: month.toString(),
            partial,
            total: cents / 100,
            difference: averageCents === null ? null : (cents - averageCents) / 100, // positive is more than average
            percentOfAverage: averageCents ? Math.round((cents / averageCents) * 1000) / 10 : null,
            status: averageCents === null ? null : statusFor(cents, averageCents, partial),
            categories: Object.fromEntries(
            [...(data?.categories ?? [])].sort((a, b) => b[1] - a[1]).map(([name, c]) => [name, c / 100]),
            ),
        };
    };

    return {
        averageMonthly: averageCents === null ? null : averageCents / 100,
        monthsInAverage: finished.length,
        months: [...finished.map((m) => describe(m, false)), describe(thisMonth, true)],
    };
}