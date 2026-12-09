import express from 'express';
import type { Request, Response } from 'express';
import { db } from '../prisma/db';
import { currentUser } from '../lib/tenant';
import { ownsChannel, parseId } from '../lib/helperFunctions';
import { parseDate } from '../lib/time';
import { loadExpenseEntries, loadSales } from '../lib/salesData';
import { budgetReport } from '../lib/budget';
import { materialCosts, productCosts } from '../lib/cost';
import {
    type Interval, between, bucketStart, groupTotals, leastProducts, percentChange,
    present, salesSeries, step, topProducts, totalsOf,
} from '../lib/analytics';
import { toInstant } from '../lib/time';

const router = express.Router();

const intervals: Interval[] = ['day', 'week', 'month', 'year'];
const asInterval = (v: unknown) => intervals.find((i) => i === v);
const MAX_DAYS = 366 * 5;

// everything an analytics request needs: the business, its timezone, today in that timezone,
// and the optional channel filter. Replies with an error and returns null if something's wrong.
async function setup(req: Request, res: Response) {
    const { businessId } = currentUser(res);

    const business = await db.orm.public.Business.where({ id: businessId }).first();
    if (!business) {
        res.status(404).json({ error: 'Business not found' });
        return null;
    }

    let channelId: number | undefined;
    if (req.query.channelId !== undefined) {
        channelId = parseId(req.query.channelId) ?? undefined;
        if (!channelId || !(await ownsChannel(businessId, channelId))) {
            res.status(404).json({ error: 'Channel not found' });
            return null;
        }
    }

    const timeZone = business.timezone;
    return { businessId, timeZone, channelId, today: Temporal.Now.plainDateISO(timeZone) };
}

// reads date range and returns null if invalid and throws 400
function readRange(req: Request, res: Response, today: Temporal.PlainDate, defaultFrom: (to: Temporal.PlainDate) => Temporal.PlainDate, ) {
    const bad = (name: 'from' | 'to') => req.query[name] !== undefined && !parseDate(req.query[name]);
    if (bad('from') || bad('to')) {
        res.status(400).json({ error: 'from and to must look like 2026-01-31' });
        return null;
    }

    const to = parseDate(req.query.to) ?? today;
    const from = parseDate(req.query.from) ?? defaultFrom(to);

    if (Temporal.PlainDate.compare(from, to) > 0 || to.since(from).days > MAX_DAYS) {
        res.status(400).json({ error: 'from must be on or before to, and at most 5 years apart' });
        return null;
    }
    return { from, to };
}

const rankingOptions = (req: Request) => ({
    by: req.query.by === 'units' ? ('units' as const) : ('revenue' as const),
    limit: Math.min(parseId(req.query.limit) ?? 10, 50),
});

// /api/analytics/summary
router.get('/summary', async (req, res) => {
    const ctx = await setup(req, res);
    if (!ctx) return;
        const range = readRange(req, res, ctx.today, (to) => to.subtract({ days: 29 }));
    if (!range) return;

    const lines = between(await loadSales(ctx.businessId, ctx.timeZone, ctx.channelId), range.from, range.to);
    const channels = await db.orm.public.SalesChannel.where({ businessId: ctx.businessId }).select('id', 'type', 'displayName').all();

    const byChannel = [...groupTotals(lines, (l) => l.salesChannelId)].map(([id, bucket]) => {
        const channel = channels.find((c) => c.id === id);
        return { salesChannelId: id, type: channel?.type ?? null, name: channel?.displayName ?? null, ...present(bucket) };
    });

    res.json({
        from: range.from.toString(),
        to: range.to.toString(),
        timezone: ctx.timeZone,
        totals: totalsOf(lines),
        unmatched: totalsOf(lines.filter((l) => l.productId === null)),
        byChannel,
    });
});

// GET /api/analytics/sales
// Preset: ?range=7d|14d|weekly|6months|monthly|yearly (default monthly)
// Custom: ?interval=day|week|month|year with optional ?from=&to=
type Preset = { interval: Interval; back: Temporal.DurationLike };

const presets: Record<string, Preset> = {
    '7d': { interval: 'day', back: { days: 6 } },          // 7 days, ending today
    '14d': { interval: 'day', back: { days: 13 } },
    weekly: { interval: 'week', back: { weeks: 11 } },     // 12 weeks, including this one
    '6months': { interval: 'month', back: { months: 5 } }, // 6 months, including this one
    monthly: { interval: 'month', back: { months: 11 } },
    yearly: { interval: 'year', back: { years: 4 } },
};

const defaultBack: Record<Interval, Temporal.DurationLike> = {
    day: { days: 29 }, week: { weeks: 11 }, month: { months: 11 }, year: { years: 4 },
};

router.get('/sales', async (req, res) => {
    const ctx = await setup(req, res);
    if (!ctx) return;

    let interval: Interval;
    let range: { from: Temporal.PlainDate; to: Temporal.PlainDate } | null;
    let rangeName: string | null = null;

    if (req.query.interval !== undefined) {
    const requested = asInterval(req.query.interval);
    if (!requested) {
        res.status(400).json({ error: 'interval must be day, week, month, or year' });
        return;
    }
    interval = requested;
    range = readRange(req, res, ctx.today, (to) => bucketStart(to, requested).subtract(defaultBack[requested]));
    } else {
        const name = typeof req.query.range === 'string' ? req.query.range : 'monthly';
        const preset = Object.hasOwn(presets, name) ? presets[name] : undefined;
        if (!preset) {
        res.status(400).json({ error: `range must be one of: ${Object.keys(presets).join(', ')}` });
        return;
        }
        rangeName = name;
        interval = preset.interval;
        range = { from: bucketStart(ctx.today, interval).subtract(preset.back), to: ctx.today };
    }
    if (!range) return;

    const lines = await loadSales(ctx.businessId, ctx.timeZone, ctx.channelId);

    res.json({
        range: rangeName,
        interval,
        from: range.from.toString(),
        to: range.to.toString(),
        timezone: ctx.timeZone,
        buckets: salesSeries(lines, range, interval, ctx.today),
    });
});

// GET /api/analytics/compare?period=week|month|year   (this one so far vs the same stretch of the last)
// GET /api/analytics/compare?window=7|14|30|90        (the last N days vs the N days before)
router.get('/compare', async (req, res) => {
    const ctx = await setup(req, res);
    if (!ctx) return;

    let current: { from: Temporal.PlainDate; to: Temporal.PlainDate };
    let previous: { from: Temporal.PlainDate; to: Temporal.PlainDate };

    if (req.query.window !== undefined) {
    const days = parseId(req.query.window);
    if (!days || ![7, 14, 30, 90].includes(days)) {
        res.status(400).json({ error: 'window must be 7, 14, 30, or 90' });
        return;
    }
    current = { from: ctx.today.subtract({ days: days - 1 }), to: ctx.today };
    previous = { from: current.from.subtract({ days }), to: current.from.subtract({ days: 1 }) };
    } else {
        const period = asInterval(req.query.period);
        if (!period || period === 'day') {
        res.status(400).json({ error: 'give period=week|month|year or window=7|14|30|90' });
        return;
        }

        const currentStart = bucketStart(ctx.today, period);
        const elapsedDays = ctx.today.since(currentStart).days;
        const previousStart = currentStart.subtract(step[period]);

        // same number of elapsed days, but never spilling past the end of the previous period.
        const lastDayOfPrevious = currentStart.subtract({ days: 1 });
        const sameElapsed = previousStart.add({ days: elapsedDays });

        current = { from: currentStart, to: ctx.today };
        previous = {
        from: previousStart,
        to: Temporal.PlainDate.compare(sameElapsed, lastDayOfPrevious) > 0 ? lastDayOfPrevious : sameElapsed,
        };
    }

    const lines = await loadSales(ctx.businessId, ctx.timeZone, ctx.channelId);
    const now = totalsOf(between(lines, current.from, current.to));
    const before = totalsOf(between(lines, previous.from, previous.to));

    res.json({
        current: { from: current.from.toString(), to: current.to.toString(), ...now },
        previous: { from: previous.from.toString(), to: previous.to.toString(), ...before },
        change: {
            revenue: percentChange(now.revenue, before.revenue),
            profit: percentChange(now.profit, before.profit),
            orders: percentChange(now.orders, before.orders),
            units: percentChange(now.units, before.units),
        },
    });
});

// /api/analytics/best-sellers
// gets the best selling items
router.get('/best-sellers', async (req, res) => {
    const ctx = await setup(req, res);
    if (!ctx) return;
    const range = readRange(req, res, ctx.today, (to) => to.subtract({ days: 29 }));
    if (!range) return;
    const { by, limit } = rankingOptions(req);

    const lines = between(await loadSales(ctx.businessId, ctx.timeZone, ctx.channelId), range.from, range.to);
    const best = topProducts(lines, by, limit);

    const products = await db.orm.public.Product.where({ businessId: ctx.businessId }).all();
    const names = new Map(products.map((p) => [p.id, p.name]));

    res.json({
        from: range.from.toString(),
        to: range.to.toString(),
        by,
        products: best.map(({ title, ...rest }) => ({
            ...rest,
            name: rest.productId !== null ? (names.get(rest.productId) ?? title) : (title ?? 'Unmatched item'),
        })),
    });
});

// /api/analytics/least-sellers
// gets the least sold items 
router.get('/least-sellers', async (req, res) => {
    const ctx = await setup(req, res);
    if (!ctx) return;
    const range = readRange(req, res, ctx.today, (to) => to.subtract({ days: 29 }));
    if (!range) return;
    const { by, limit } = rankingOptions(req);

    const products = await db.orm.public.Product.where({ businessId: ctx.businessId }).all();
    const lines = between(await loadSales(ctx.businessId, ctx.timeZone, ctx.channelId), range.from, range.to);

    const result = leastProducts(
        lines,
        products.map((p) => ({
            id: p.id,
            name: p.name,
            createdOn: toInstant(p.createdAt).toZonedDateTimeISO(ctx.timeZone).toPlainDate(),
        })),
        range.from,
        by,
        limit,
    );

    res.json({ from: range.from.toString(), to: range.to.toString(), by, ...result });
});

// /api/analytics/budget?months=6
// spending by month vs. your average
router.get('/budget', async (req, res) => {
    const ctx = await setup(req, res);
    if (!ctx) return;
    const months = Math.min(parseId(req.query.months) ?? 6, 24);

    const entries = await loadExpenseEntries(ctx.businessId, ctx.timeZone);
        res.json({ timezone: ctx.timeZone, ...budgetReport(entries, ctx.today, months) });
});

// /api/analytics/materials
router.get('/materials', async (req, res) => {
    res.json(await materialCosts(currentUser(res).businessId));
});

// /api/analytics/product-costs
router.get('/product-costs', async (req, res) => {
    res.json(await productCosts(currentUser(res).businessId));
});

export default router;