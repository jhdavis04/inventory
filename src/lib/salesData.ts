import { db } from '../prisma/db';
import { toCents, toSaleLines } from '../lib/analytics';
import { SUPPLIES_CATEGORY } from '../lib/budget';
import type { ExpenseEntry } from '../lib/budget';
import { toInstant } from '../lib//time';

// loads every order for the business as flat sale lines
// fine for small shops at tens of thousands of orders, push a date filter into this query
// or move to a daily rollup table. Nothing else in the analytics code has to change

// loads every order into flat sales line, only works for small shops, require change for huge stores
// date query? date rollup table?
export async function loadSales(businessId: number, timeZone: string, salesChannelId?: number) {
    const orders = await db.orm.public.ExternalOrder.where({ businessId, ...(salesChannelId ? { salesChannelId } : {}) }).include('items').all();
    return toSaleLines(orders, timeZone);
}

// everything the business spent money on
export async function loadExpenseEntries(businessId: number, timeZone: string): Promise<ExpenseEntry[]> {
    const manual = await db.orm.public.Expense.where({ businessId }).all();

    // supply purchases count as spending automatically so no double entries
    const supplies = await db.orm.public.Supply.where({ businessId }).all();
    const lots = (
        await Promise.all(supplies.map((s) => db.orm.public.SupplyLot.where({ supplyId: s.id }).all()))
    ).flat();

    return [
        ...manual.map((e) => ({
            date: Temporal.PlainDate.from(e.incurredOn),
            category: e.category,
            cents: toCents(e.amount),
        })),
        ...lots.map((l) => ({
            date: toInstant(l.purchasedAt).toZonedDateTimeISO(timeZone).toPlainDate(),
            category: SUPPLIES_CATEGORY,
            cents: toCents(l.totalCost),
        })),
    ];
}