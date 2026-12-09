import 'dotenv/config';
import { db } from '../src/prisma/db';
import { hashPassword } from '../src/lib/password';
import { hashApiKey } from '../src/lib/apiKeys';
import { mockEtsyShopId } from '../src/lib/etsyMode';
import { toDbTime } from '../src/lib/time';
import { toDecimal } from '../src/lib/helperFunctions';
import { DEMO, PRODUCTS, SUPPLIES } from '../src/seed/catalog';
import { simulate } from '../src/seed/simulate';
import { buildExpenses } from '../src/seed/expenses';

const orm = db.orm.public;
const DAY = 86_400_000;
const log = (message: string) => console.log(`• ${message}`);

function chunked<T>(rows: T[], size = 250): T[][] {
    const out: T[][] = [];
    for (let n = 0; n < rows.length; n += size) out.push(rows.slice(n, n + size));
    return out;
}

// Deletes the demo business's data in an order that respects the foreign keys.
async function wipe(businessId: number) {
    await orm.BatchSupplyUsage.where({ businessId }).deleteAndCount();
    await orm.Batch.where({ businessId }).deleteAndCount();
    await orm.ExternalOrderItem.where({ businessId }).deleteAndCount();
    await orm.ExternalOrder.where({ businessId }).deleteAndCount();
    await orm.ProductMapping.where({ businessId }).deleteAndCount();
    await orm.StockAdjustment.where({ businessId }).deleteAndCount();
    await orm.SyncLog.where({ businessId }).deleteAndCount();
    await orm.BillOfMaterial.where({ businessId }).deleteAndCount();
    await orm.SupplyLot.where({ businessId }).deleteAndCount();
    await orm.Supply.where({ businessId }).deleteAndCount();
    await orm.Product.where({ businessId }).deleteAndCount();
    await orm.Category.where({ businessId }).deleteAndCount();
    await orm.Expense.where({ businessId }).deleteAndCount();
    await orm.OauthState.where({ businessId }).deleteAndCount();
    await orm.WebhookEvent.where({ shopId: mockEtsyShopId(businessId) }).deleteAndCount();
    await orm.WebhookEvent.where({ source: 'site' }).where({ status: 'processed' }); // (no-op: site events are cleaned with their channel below)
    await orm.SalesChannel.where({ businessId }).deleteAndCount();
}

async function main() {
    if (process.env.NODE_ENV === 'production') throw new Error('The demo seed never runs in production.');
    const started = Date.now();
    const nowMs = Date.now();
    const sim = simulate(nowMs);
    const productDefs = new Map(PRODUCTS.map((p) => [p.key, p]));

    // ---- The demo account ----
    let businessId: number;
    const passwordHash = await hashPassword(DEMO.password);
    const existing = await orm.User.where({ email: DEMO.email }).first();

    if (existing) {
        businessId = existing.businessId;
        log('Found the demo account. Clearing its data...');
        await wipe(businessId);
        await orm.Business.where({ id: businessId }).updateAll({ name: DEMO.businessName, timezone: DEMO.timezone });
        await orm.User.where({ id: existing.id }).updateAll({ passwordHash }); // so the login always works
    } else {
        log('Creating the demo account...');
        const business = await orm.Business.create({
            name: DEMO.businessName, timezone: DEMO.timezone, createdAt: toDbTime(sim.startMs - 20 * DAY),
        });
        businessId = business.id;
        await orm.User.create({ businessId, email: DEMO.email, passwordHash, name: 'Demo Owner' });
    }

    // ---- Channels ----
    log('Channels...');
    const etsyShopId = mockEtsyShopId(businessId);
    const etsy = await orm.SalesChannel.create({
        businessId, type: 'etsy', displayName: 'Wildflower Candle Co. (demo Etsy shop)', externalShopId: etsyShopId,
    });
    const site = await orm.SalesChannel.create({
        businessId, type: 'custom', displayName: DEMO.siteName, apiKeyHash: hashApiKey(DEMO.siteApiKey),
    });

    // ---- Catalog ----
    log('Categories, supplies, products, recipes...');
    const categoryIds = new Map<string, number>();
    for (const name of new Set(PRODUCTS.map((p) => p.category))) {
        categoryIds.set(name, (await orm.Category.create({ businessId, name })).id);
    }

    const supplyIds = new Map<string, number>();
    for (const s of SUPPLIES) supplyIds.set(s.key, (await orm.Supply.create({ businessId, name: s.name })).id);

    // Cedar & Sage ends the year low on stock, on purpose, so the low-stock flag shows.
    const lowStockAt = (key: string, reorderBelow?: number) =>
        key === 'cedar-candle' && sim.finished[key] > 0
            ? sim.finished[key] + 2
            : Math.max(2, Math.floor((reorderBelow ?? 4) / 2));

    const productIds = new Map<string, number>();
    for (const p of PRODUCTS) {
        const created = await orm.Product.create({
            businessId,
            name: p.name,
            sku: p.sku,
            price: toDecimal(p.price, 2),
            categoryId: categoryIds.get(p.category)!,
            lowStockAt: lowStockAt(p.key, p.reorderBelow),
            createdAt: toDbTime(sim.startMs + (p.createdDay ?? -15) * DAY),
            ...(p.manualCost !== undefined ? { cost: toDecimal(p.manualCost, 2) } : {}),
        });
        productIds.set(p.key, created.id);
    }

    const supplyUnit = new Map(SUPPLIES.map((s) => [s.key, s.unit]));
    const recipeRows = PRODUCTS.flatMap((p) =>
        p.recipe.map((line) => ({
            businessId,
            productId: productIds.get(p.key)!,
            supplyId: supplyIds.get(line.supply)!,
            qtyRequired: toDecimal(line.qty, 4),
            unit: supplyUnit.get(line.supply)!,
        })),
    );
    await orm.BillOfMaterial.createAndCount(recipeRows);

    const mappingRows = [etsy, site].flatMap((channel) =>
        PRODUCTS.map((p) => ({
            businessId, salesChannelId: channel.id, externalSkuOrProductId: p.sku, productId: productIds.get(p.key)!,
        })),
    );
    await orm.ProductMapping.createAndCount(mappingRows);

    // ---- Supply purchases (oldest first, so ids grow with time) ----
    log(`${sim.lots.length} supply purchases...`);
    const lotIds = new Map<number, number>();
    const lotsInOrder = [...sim.lots].sort((a, b) => a.purchasedMs - b.purchasedMs || a.id - b.id);
    for (const lot of lotsInOrder) {
        const created = await orm.SupplyLot.create({
            businessId,
            supplyId: supplyIds.get(lot.supply)!,
            purchasedAt: toDbTime(lot.purchasedMs),
            qtyPurchased: toDecimal(lot.qty, 4),
            qtyRemaining: toDecimal(lot.remaining, 4), // what's left after every batch below
            unit: supplyUnit.get(lot.supply)!,
            totalCost: toDecimal(lot.totalCost, 4),
        });
        lotIds.set(lot.id, created.id);
    }

    // ---- Production ----
    log(`${sim.batches.length} batches...`);
    const usageRows: {
        businessId: number; batchId: number; supplyLotId: number; qtyUsed: string;
    }[] = [];
    for (const b of sim.batches) {
        const created = await orm.Batch.create({
            businessId, productId: productIds.get(b.product)!, qtyMade: b.qty, madeAt: toDbTime(b.madeMs),
        });
        for (const u of b.usage) {
            usageRows.push({ businessId, batchId: created.id, supplyLotId: lotIds.get(u.lot)!, qtyUsed: toDecimal(u.qty, 4) });
        }
    }
    for (const rows of chunked(usageRows)) await orm.BatchSupplyUsage.createAndCount(rows);

    // ---- Orders ----
    log(`${sim.orders.length} orders...`);
    const itemRows: {
        businessId: number; orderId: number; externalLineItemId: string; productId: number;
        title: string; sku: string; quantity: number; unitPrice: string; unitCost?: string;
    }[] = [];
    const externalIds = new Map<number, string>();

    for (const o of sim.orders) {
        const isEtsy = o.channel === 'etsy';
        const externalOrderId = isEtsy ? String(3_000_000_000 + o.id) : `WEB-${1000 + o.id}`;
        externalIds.set(o.id, externalOrderId);

        const order = await orm.ExternalOrder.create({
            businessId, salesChannelId: isEtsy ? etsy.id : site.id, externalOrderId, orderedAt: toDbTime(o.orderedMs),
        });
        o.items.forEach((item, n) => {
            const def = productDefs.get(item.product)!;
            itemRows.push({
                businessId,
                orderId: order.id,
                externalLineItemId: `${externalOrderId}-${n + 1}`,
                productId: productIds.get(item.product)!,
                title: def.name,
                sku: def.sku,
                quantity: item.qty,
                unitPrice: toDecimal(item.unitPrice, 2),
                ...(item.unitCost !== null ? { unitCost: toDecimal(item.unitCost, 2) } : {}),
            });
        });
    }
    for (const rows of chunked(itemRows)) await orm.ExternalOrderItem.createAndCount(rows);

    // ---- Stock adjustments, expenses ----
    log('Adjustments and expenses...');
    await orm.StockAdjustment.createAndCount(
        sim.adjustments.map((a) => ({
            businessId, productId: productIds.get(a.product)!, quantityChange: a.change,
            reason: a.reason, note: a.note, createdAt: toDbTime(a.ms),
        })),
    );

    const expenses = buildExpenses(sim.orders, sim.startMs, nowMs);
    await orm.Expense.createAndCount(
        expenses.map((e) => ({
            businessId, category: e.category, description: e.description, amount: toDecimal(e.amount, 2), incurredOn: e.date,
        })),
    );

    // ---- A populated activity feed ----
    log('Activity feed...');
    const recentEtsy = sim.orders.filter((o) => o.channel === 'etsy').slice(-12);
    await orm.WebhookEvent.createAndCount(
        recentEtsy.map((o) => {
            const receiptId = String(3_000_000_000 + o.id);
            return {
                id: `etsy:seed-${receiptId}`,
                source: 'etsy',
                topic: 'order.paid',
                shopId: etsyShopId,
                resourceUrl: `https://api.etsy.com/v3/application/shops/${etsyShopId}/receipts/${receiptId}`,
                status: 'processed',
                receivedAt: toDbTime(o.orderedMs),
            };
        }),
    );

    // A recent sale on one channel tells the other channel the new stock number (mocked).
    const syncRows: {
        businessId: number; salesChannelId: number; productId: number; sku: string; quantity: number;
        mode: string; status: string; detail: string; createdAt: Date;
    }[] = [];
    for (const o of sim.orders.slice(-10)) {
        const target = o.channel === 'etsy' ? site : etsy;
        for (const item of o.items) {
            const def = productDefs.get(item.product)!;
            const quantity = Math.max(0, o.stockAfter[item.product]);
            syncRows.push({
                businessId, salesChannelId: target.id, productId: productIds.get(item.product)!, sku: def.sku, quantity,
                mode: 'mock', status: 'sent', detail: `Set stock for ${def.sku} to ${quantity} on ${target.displayName}`,
                createdAt: toDbTime(o.orderedMs + 1000),
            });
        }
    }
    await orm.SyncLog.createAndCount(syncRows);

    console.log(`\nDone in ${Math.round((Date.now() - started) / 1000)}s.`);
    console.log(`  ${sim.orders.length} orders, ${sim.batches.length} batches, ${sim.lots.length} supply purchases, ${expenses.length} expenses`);
    console.log(`\nLog in with:  ${DEMO.email}  /  ${DEMO.password}`);
    console.log(`Demo website API key (for POST /api/site/orders):  ${DEMO.siteApiKey}\n`);
}

main()
    .catch((e) => {
        console.error(e);
        process.exitCode = 1;
    })
    .finally(() => db.close());