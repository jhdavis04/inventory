import { toInstant } from '../lib/time'

export type Interval = 'day' | 'week' | 'month' | 'year';

export const step: Record<Interval, Temporal.DurationLike> = {
    day: { days: 1 },
    week: { weeks: 1},
    month: { months: 1},
    year: { years: 1},
};

export type SaleLine = {
    date: Temporal.PlainDate; // accounts for timezones
    orderId: number;
    salesChannelId: number;
    productId: number | null;
    title: string | null;
    quantity: number;
    revenueCents: number;
    costCents: number | null;
};

export type OrderRow = {
    id: number;
    salesChannelId: number;
    orderedAt: Date | Temporal.Instant;
    items: {
        productId: number | null;
        title: string | null;
        quantity: number;
        unitPrice: unknown;
        unitCost: unknown;
    }[];
};

export const toCents = (n: unknown) => Math.round(Number(n) * 100); // makes whole cents, no drifting

export function toSaleLines(orders: OrderRow[], timeZone: string): SaleLine[] {
    return orders.flatMap((order) => {
        const date = toInstant(order.orderedAt).toZonedDateTimeISO(timeZone).toPlainDate();
        return order.items.map((item) => ({
            date,
            orderId: order.id,
            salesChannelId: order.salesChannelId,
            productId: item.productId,
            title: item.title,
            quantity: item.quantity,
            revenueCents: item.quantity * toCents(item.unitPrice),
            costCents: item.unitCost == null ? null : item.quantity * toCents(item.unitCost),
        }));
    });
}

export const between = (lines: SaleLine[], from: Temporal.PlainDate, to: Temporal.PlainDate) => lines.filter((l) => Temporal.PlainDate.compare(l.date, from) >= 0 && Temporal.PlainDate.compare(l.date, to) <= 0);

// finds date within first day of whatever its browsing for
export function bucketStart(date: Temporal.PlainDate, interval: Interval): Temporal.PlainDate {
if (interval === 'day') return date;
if (interval === 'week') return date.subtract({ days: date.dayOfWeek - 1 });
if (interval === 'month') return date.with({ day: 1 });
return date.with({ month: 1, day: 1 });
}

// Null when dividing by zero
export const percentChange = (current: number, previous: number): number | null => previous === 0 ? null : Math.round(((current - previous) / previous) * 1000) / 10;

type Bucket = {
    revenueCents: number;
    costCents: number;
    revenueWithCostCents: number;
    units: number;
    orderIds: Set<number>;
};

const emptyBucket = (): Bucket => ({
    revenueCents: 0, costCents: 0, revenueWithCostCents: 0, units: 0, orderIds: new Set(),
});

function add(bucket: Bucket, line: SaleLine) {
    bucket.revenueCents += line.revenueCents;
    bucket.units += line.quantity;
    bucket.orderIds.add(line.orderId);
    if (line.costCents !== null) {
        bucket.costCents += line.costCents;
        bucket.revenueWithCostCents += line.revenueCents;
    }
}

export function present(b: Bucket) {
    const orders = b.orderIds.size;
    return {
        revenue: b.revenueCents / 100,
        cost: b.costCents / 100,
        profit: (b.revenueWithCostCents - b.costCents) / 100,
        costCoverage: b.revenueCents ? b.revenueWithCostCents / b.revenueCents : 1,
        orders,
        units: b.units,
        averageOrderValue: orders ? Math.round(b.revenueCents / orders) / 100 : 0,
    };
}

export function totalsOf(lines: SaleLine[]) {
    const bucket = emptyBucket();
    for (const line of lines) add(bucket, line);
    return present(bucket);
}

export function groupTotals<K>(lines: SaleLine[], key: (line: SaleLine) => K): Map<K, Bucket> {
    const groups = new Map<K, Bucket>();
    for (const line of lines) {
        const k = key(line);
        const bucket = groups.get(k) ?? emptyBucket();
        add(bucket, line);
        groups.set(k, bucket);
    }
    return groups;
}

// ensures everything in range is filled, stores zeros to prevent emtpy spaces
export function salesSeries(
    lines: SaleLine[],
    range: { from: Temporal.PlainDate; to: Temporal.PlainDate },
    interval: Interval,
    today: Temporal.PlainDate,
) {
const buckets = new Map<string, Bucket>();
for (
    let d = bucketStart(range.from, interval);
    Temporal.PlainDate.compare(d, range.to) <= 0;
    d = d.add(step[interval])
) {
    buckets.set(d.toString(), emptyBucket());
}

for (const line of between(lines, range.from, range.to)) {
    const bucket = buckets.get(bucketStart(line.date, interval).toString());
    if (bucket) add(bucket, line);
}

const rows = [...buckets].map(([start, bucket]) => {
    const first = Temporal.PlainDate.from(start);
    const last = first.add(step[interval]).subtract({ days: 1 });
    return {
        start,
        partial: Temporal.PlainDate.compare(last, today) >= 0 || Temporal.PlainDate.compare(first, range.from) < 0,
        ...present(bucket),
    };
});

return rows.map((row, i) => ({
    ...row,
    revenueChange: i === 0 ? null : percentChange(row.revenue, rows[i - 1].revenue),
    profitChange: i === 0 ? null : percentChange(row.profit, rows[i - 1].profit),
    }));
}

export function topProducts(lines: SaleLine[], by: 'revenue' | 'units', limit: number) {
    const groups = new Map<string, { productId: number | null; title: string | null; bucket: Bucket }>();

    for (const line of lines) {
        // uses title from platform when not connected to an item
        const key = line.productId !== null ? `p${line.productId}` : `t${line.title ?? ''}`;
        const group = groups.get(key) ?? { productId: line.productId, title: line.title, bucket: emptyBucket() };
        add(group.bucket, line);
        groups.set(key, group);
    }

    return [...groups.values()]
    .map(({ productId, title, bucket }) => ({ productId, title, ...present(bucket) }))
    .sort((a, b) => (by === 'revenue' ? b.revenue - a.revenue : b.units - a.units))
    .slice(0, limit);
}

// finds lowest selling products
export function leastProducts(
    lines: SaleLine[],
    products: { id: number; name: string; createdOn: Temporal.PlainDate }[],
    from: Temporal.PlainDate,
    by: 'revenue' | 'units',
    limit: number,
) { 
    const sales = groupTotals(lines.filter((l) => l.productId !== null), (l) => l.productId as number);

    // creates a safety for things created after range given
    const eligible = products.filter((p) => Temporal.PlainDate.compare(p.createdOn, from) <= 0);

    const ranked = eligible
    .map((p) => ({ productId: p.id, name: p.name, ...present(sales.get(p.id) ?? emptyBucket()) }))
    .sort((a, b) => (by === 'revenue' ? a.revenue - b.revenue : a.units - b.units) || a.name.localeCompare(b.name));

    return { products: ranked.slice(0, limit), excludedNewProducts: products.length - eligible.length };
}
