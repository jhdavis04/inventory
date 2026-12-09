import { Router } from 'express';
import rateLimit from 'express-rate-limit';
import { db } from '../prisma/db';
import { hashApiKey } from '../lib/apiKeys';
import { isDuplicate, isNum, isText } from '../lib/helperFunctions';
import { toDbTime } from '../lib/time';
import { costSnapshot, resolveProductId, saveExternalOrder } from '../lib/orders';
import type { IncomingLine } from '../lib/orders';
import { pushStockUpdates } from '../lib/stockSync';

const router = Router();
const orm = db.orm.public;

const limiter = rateLimit({ windowMs: 60_000, limit: 120, standardHeaders: true, legacyHeaders: false });

type SiteItem = { sku: string; title: string; quantity: number; unitPrice: number };

// returns the cleaned items, or a message saying what's wrong.
function parseItems(raw: unknown): SiteItem[] | string {
  if (!Array.isArray(raw) || raw.length === 0 || raw.length > 50) return 'items must be a list of 1 to 50 entries';

  const items: SiteItem[] = [];
  for (const entry of raw) {
    const { sku, title, quantity, unitPrice } = (entry ?? {}) as Record<string, unknown>;
    if (!isText(sku) || sku.trim().length > 64) return 'each item needs a sku (64 characters max)';
    if (typeof quantity !== 'number' || !Number.isInteger(quantity) || quantity < 1 || quantity > 10_000) {
      return 'quantity must be a whole number from 1 to 10000';
    }
    if (!isNum(unitPrice) || unitPrice < 0 || unitPrice >= 100_000_000) return 'unitPrice must be a number from 0 up to 99999999.99';
    if (title !== undefined && (!isText(title) || title.trim().length > 200)) return 'title must be text (200 characters max)';
    items.push({ sku: sku.trim(), title: isText(title) ? title.trim() : sku.trim(), quantity, unitPrice });
  }
  return items;
}

// POST /api/site/orders      Header: x-api-key
// { orderId, orderedAt?, items: [{ sku, title?, quantity, unitPrice }] }
router.post('/orders', limiter, async (req, res) => {
  const key = req.get('x-api-key');
  const channel = key ? await orm.SalesChannel.where({ type: 'custom', apiKeyHash: hashApiKey(key) }).first() : null;
  if (!channel) {
    res.status(401).json({ error: 'Invalid API key' });
    return;
  }

  const { orderId, orderedAt, items: rawItems } = req.body ?? {};
  if (typeof orderId !== 'string' || !/^[A-Za-z0-9._-]{1,64}$/.test(orderId)) {
    res.status(400).json({ error: 'orderId is required (letters, numbers, . _ - only, 64 characters max)' });
    return;
  }

  const items = parseItems(rawItems);
  if (typeof items === 'string') {
    res.status(400).json({ error: items });
    return;
  }

  let orderedMs = Date.now();
  if (orderedAt !== undefined) {
    const parsed = typeof orderedAt === 'string' ? Date.parse(orderedAt) : NaN;
    if (Number.isNaN(parsed) || parsed > Date.now() + 5 * 60_000 || parsed < Date.UTC(2000, 0, 1)) {
      res.status(400).json({ error: 'orderedAt must be a valid past date, like 2026-11-24T15:30:00Z' });
      return;
    }
    orderedMs = parsed;
  }

  // match each SKU to one of the products
  // also grabs the current cost to make
  const lines: IncomingLine[] = await Promise.all(
    items.map(async (item, n) => {
      const productId = await resolveProductId(channel.id, channel.businessId, [item.sku]);
      return {
        externalLineItemId: `${orderId}-${n + 1}`,
        title: item.title,
        sku: item.sku,
        quantity: item.quantity,
        unitPrice: item.unitPrice,
        productId,
        unitCost: productId ? await costSnapshot(channel.businessId, productId) : null,
      };
    }),
  );

  try {
    await db.transaction(async (tx) => {
      // event id prevents same thing from being processed more than once
      await tx.orm.public.WebhookEvent.create({
        id: `site:${channel.id}:${orderId}`, source: 'site', topic: 'order.created',
        shopId: String(channel.id), status: 'processed',
      });
      await saveExternalOrder(tx, channel, { externalOrderId: orderId, orderedAt: toDbTime(orderedMs) }, lines);
    });
  } catch (e) {
    if (isDuplicate(e)) {
      res.status(200).json({ ok: true, duplicate: true }); // already received, nothing changed
      return;
    }
    throw e;
  }

  // tells the other channels about the new stock
  // also prevents sync issues from undoing a save
  void pushStockUpdates(channel.businessId, channel.id, lines.flatMap((l) => (l.productId ? [l.productId] : [])))
    .catch((e) => console.error('Stock sync failed:', e));

  res.status(201).json({ ok: true, items: lines.length, unmatched: lines.filter((l) => !l.productId).length });
});

export default router;