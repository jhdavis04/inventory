import { Router } from 'express';
import { db } from '../prisma/db';
import { currentUser } from '../lib/tenant';
import { etsyMock } from '../lib/etsyMode';
import { isText } from '../lib/helperFunctions';
import { loadStock } from '../lib/stock';
import { processEtsyEvents } from '../jobs/etsyOrders';
import { rememberReceipt } from '../mock/etsyMock';
import type { Scenario } from '../mock/etsyMock';
import type { EtsyReceipt } from '../lib/etsyReceipts';

const router = Router();
const orm = db.orm.public;

// these routes only exist in mock mode.
router.use((req, res, next) => {
  if (etsyMock()) {
    next();
    return;
  }
  res.status(404).json({ error: 'Not found' });
});

const SCENARIOS: Scenario[] = ['ok', 'flaky', 'reauth'];

type Line = { productId: number; name: string; sku: string; price: number; quantity: number };

// /api/etsy/mock/orders
// creates a mock order
router.post('/orders', async (req, res) => {
  const { businessId } = currentUser(res);
  const { scenario = 'ok', items } = req.body ?? {};

  if (typeof scenario !== 'string' || !SCENARIOS.includes(scenario as Scenario)) {
    res.status(400).json({ error: `scenario must be one of: ${SCENARIOS.join(', ')}` });
    return;
  }

  const channel = await orm.SalesChannel.where({ businessId, type: 'etsy' }).first();
  if (!channel?.externalShopId) {
    res.status(409).json({ error: 'Connect Etsy first' });
    return;
  }

  const products = await orm.Product.where({ businessId }).all();
  const bySku = new Map(products.flatMap((p) => (p.sku ? [[p.sku, p] as const] : [])));
  const lines: Line[] = [];

  if (items !== undefined) {
    if (!Array.isArray(items) || items.length === 0 || items.length > 10) {
      res.status(400).json({ error: 'items must be a list of 1 to 10 entries' });
      return;
    }
    for (const entry of items) {
      const { sku, quantity } = (entry ?? {}) as Record<string, unknown>;
      const product = isText(sku) ? bySku.get(sku.trim()) : undefined;
      if (!product || typeof quantity !== 'number' || !Number.isInteger(quantity) || quantity < 1 || quantity > 100) {
        res.status(400).json({ error: 'each item needs a known sku and a whole quantity from 1 to 100' });
        return;
      }
      lines.push({ productId: product.id, name: product.name, sku: product.sku!, price: Number(product.price), quantity });
    }
  } else {
    // No items given: sell 1 to 3 products that are actually in stock.
    const inStock = (await loadStock(businessId)).filter((r) => r.sku && r.onHand > 0);
    if (inStock.length === 0) {
      res.status(409).json({ error: 'Nothing is in stock to sell. Record a batch or a stock adjustment first.' });
      return;
    }
    const picks = [...inStock].sort(() => Math.random() - 0.5).slice(0, 1 + Math.floor(Math.random() * 3));
    for (const row of picks) {
      const product = products.find((p) => p.id === row.productId)!;
      const quantity = row.onHand >= 3 && Math.random() < 0.25 ? 2 : 1;
      lines.push({ productId: product.id, name: product.name, sku: row.sku!, price: Number(product.price), quantity });
    }
  }

  // pretend Etsy receipt, in the same shape Etsy sends.
  const receiptId = String(Date.now() * 1000 + Math.floor(Math.random() * 1000));
  const receipt: EtsyReceipt = {
    receipt_id: Number(receiptId),
    is_paid: true,
    created_timestamp: Math.floor(Date.now() / 1000),
    transactions: lines.map((l, n) => ({
      transaction_id: Date.now() * 10 + n,
      title: l.name,
      listing_id: 100_000 + l.productId,
      product_id: 200_000 + l.productId,
      sku: l.sku,
      quantity: l.quantity,
      price: { amount: Math.round(l.price * 100), divisor: 100 },
    })),
  };
  rememberReceipt(receiptId, receipt, scenario as Scenario);

  // the same event the real webhook route would have saved.
  const eventId = `etsy:mock-${receiptId}`;
  await orm.WebhookEvent.create({
    id: eventId,
    source: 'etsy',
    topic: 'order.paid',
    shopId: channel.externalShopId,
    resourceUrl: `https://api.etsy.com/v3/application/shops/${channel.externalShopId}/receipts/${receiptId}`,
  });

  // run the REAL processor now, so the result shows up immediately.
  await processEtsyEvents();

  const event = await orm.WebhookEvent.where({ id: eventId }).first();
  res.status(201).json({
    receiptId, eventId, status: event?.status ?? null, attempts: event?.attempts ?? 0, lastError: event?.lastError ?? null,
  });
});

export default router;