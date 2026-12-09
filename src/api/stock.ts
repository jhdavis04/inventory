import express from 'express';
import { db } from '../prisma/db';
import { currentUser } from '../lib/tenant';
import { isText, ownsProduct, parseId } from '../lib/helperFunctions';
import { loadStock } from '../lib/stock';

const router = express.Router();
const StockAdjustment = db.orm.public.StockAdjustment;

const REASONS = ['restock', 'damaged', 'gift', 'returned', 'other'];
const MAX_UNITS = 1_000_000;

const isWhole = (v: unknown): v is number => typeof v === 'number' && Number.isInteger(v);
const validNote = (v: unknown) => v === undefined || (isText(v) && v.trim().length <= 200);

// filters by status and loads stock
router.get('/', async (req, res) => {
  const { businessId } = currentUser(res);
  const status = typeof req.query.status === 'string' ? req.query.status : undefined;

  const rows = await loadStock(businessId);
  res.json(status ? rows.filter((r) => r.status === status) : rows);
});

// gets adjustment history for specific product
router.get('/adjustments', async (req, res) => {
  const { businessId } = currentUser(res);

  const productId = req.query.productId === undefined ? undefined : parseId(req.query.productId);
  if (req.query.productId !== undefined && !productId) {
    res.status(400).json({ error: 'Invalid productId' });
    return;
  }

  const rows = await StockAdjustment.where({ businessId, ...(productId ? { productId } : {}) }).all();
  res.json(rows.sort((a, b) => b.id - a.id).slice(0, 200)); // newest first
});

// gets the stock of a productId
router.get('/:productId', async (req, res) => {
  const { businessId } = currentUser(res);

  const productId = parseId(req.params.productId);
  if (!productId) {
    res.status(400).json({ error: 'Invalid id' });
    return;
  }

  const row = (await loadStock(businessId)).find((r) => r.productId === productId);
  if (!row) {
    res.status(404).json({ error: 'Product not found' });
    return;
  }
  res.json(row);
});

// creates a row that handles adjustments or manually adding inventory changes
router.post('/adjustments', async (req, res) => {
  const { businessId } = currentUser(res);
  const { productId: rawProductId, quantityChange, reason, note } = req.body ?? {};

  const productId = parseId(rawProductId);
  if (
    !productId || !isWhole(quantityChange) || quantityChange === 0 || Math.abs(quantityChange) > MAX_UNITS ||
    typeof reason !== 'string' || !REASONS.includes(reason) || !validNote(note)
  ) {
    res.status(400).json({
      error: `productId, a non-zero whole quantityChange, and a reason (${REASONS.join(', ')}) are required`,
    });
    return;
  }
  if (!(await ownsProduct(businessId, productId))) {
    res.status(404).json({ error: 'Product not found' });
    return;
  }

  const current = (await loadStock(businessId)).find((r) => r.productId === productId);
  if (current && current.onHand + quantityChange < 0) {
    res.status(409).json({ error: `That would take stock below zero (you have ${current.onHand})` });
    return;
  }

  await StockAdjustment.create({
    businessId, productId, quantityChange, reason,
    ...(isText(note) ? { note: note.trim() } : {}),
  });

  res.status(201).json((await loadStock(businessId)).find((r) => r.productId === productId));
});

// handles recounting in person stock incase there are conflicts
router.post('/recount', async (req, res) => {
  const { businessId } = currentUser(res);
  const { productId: rawProductId, counted, note } = req.body ?? {};

  const productId = parseId(rawProductId);
  if (!productId || !isWhole(counted) || counted < 0 || counted > MAX_UNITS || !validNote(note)) {
    res.status(400).json({ error: 'productId and counted (a whole number, 0 or more) are required' });
    return;
  }

  // loadStock only returns this business's products, so a miss also covers "not yours".
  const current = (await loadStock(businessId)).find((r) => r.productId === productId);
  if (!current) {
    res.status(404).json({ error: 'Product not found' });
    return;
  }

  const change = counted - current.onHand;
  if (change !== 0) {
    await StockAdjustment.create({
      businessId, productId, quantityChange: change, reason: 'recount',
      ...(isText(note) ? { note: note.trim() } : {}),
    });
  }

  res.status(change === 0 ? 200 : 201).json((await loadStock(businessId)).find((r) => r.productId === productId));
});

export default router;