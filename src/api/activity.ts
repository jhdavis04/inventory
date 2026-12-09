import { Router } from 'express';
import { db } from '../prisma/db';
import { currentUser } from '../lib/tenant';
import { enabledChannelTypes } from '../lib/features';
import { toMillis } from '../lib/time';
import { pushStockUpdates } from '../lib/stockSync';

const router = Router();
const orm = db.orm.public;
const iso = (value: Date | Temporal.Instant) => new Date(toMillis(value)).toISOString();

// GET /api/activity   (recent webhook events and the stock-sync log)
router.get('/', async (req, res) => {
  const { businessId } = currentUser(res);
  const channels = (await orm.SalesChannel.where({ businessId }).all()).filter((c) => enabledChannelTypes().includes(c.type));

  // Events carry no businessId, so find them through this business's own channels.
  const pairs = channels.flatMap((c) =>
    c.type === 'custom'
      ? [{ source: 'site', shopId: String(c.id) }]
      : c.externalShopId ? [{ source: c.type, shopId: c.externalShopId }] : [],
  );

  const lists = await Promise.all(
    pairs.map((p) =>
      orm.WebhookEvent.where({ source: p.source, shopId: p.shopId }).orderBy((e) => e.receivedAt.desc()).limit(30).all(),
    ),
  );

  const events = lists
    .flat()
    .sort((a, b) => toMillis(b.receivedAt) - toMillis(a.receivedAt))
    .slice(0, 30)
    .map((e) => ({
      id: e.id, source: e.source, topic: e.topic, status: e.status,
      attempts: e.attempts, lastError: e.lastError, at: iso(e.receivedAt),
    }));

  const syncRows = await orm.SyncLog.where({ businessId }).orderBy((s) => s.createdAt.desc()).limit(30).all();
  const syncs = syncRows.map((s) => ({
    id: s.id, salesChannelId: s.salesChannelId, sku: s.sku, quantity: s.quantity,
    mode: s.mode, status: s.status, detail: s.detail, at: iso(s.createdAt),
  }));

  res.json({ events, syncs });
});

// POST /api/activity/sync-all   (push every product's stock to every channel, mocked)
router.post('/sync-all', async (req, res) => {
  const { businessId } = currentUser(res);
  const products = await orm.Product.where({ businessId }).all();
  await pushStockUpdates(businessId, 0, products.map((p) => p.id));
  res.status(202).json({ ok: true });
});

export default router;