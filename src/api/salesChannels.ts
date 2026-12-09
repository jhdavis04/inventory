import express from 'express';

import { db } from '../prisma/db'
import { currentUser } from '../lib/tenant';
import { parseId, isText, isDuplicate, isInUse } from '../lib/helperFunctions'
import { hashApiKey, newApiKey } from '../lib/apiKeys';
const router = express.Router();
const SalesChannel = db.orm.public.SalesChannel;

const types = [ 'etsy', 'shopify', 'custon' ];

router.get('/', async (req, res) => {
    const { businessId } = currentUser(res);
    const channels = await SalesChannel.where({ businessId }).select('id', 'type', 'displayName', 'externalShopId', 'lastSyncedAt', 'needsReauth')
        .all();
    res.json(channels);
});

// creates a sales channel
router.post('/', async (req, res) => {
    const { businessId } = currentUser(res);
    const { type, displayName, externalShopId } = req.body ?? {};
    if (!types.includes(type) || !isText(displayName)) {
        return res.status(400).json({ error: `type (${types.join('/')}) and displayName are required` });
    }

    // DUE TO OAUTH CONNECTING ETSY AND SHOPIFY IS THIS BLOCK STILL NECESSARY??
    /* try {
        const channel = await SalesChannel.create({
            type, displayName, businessId, ...defined({ externalShopId }),
        });
        res.status(201).json({ id: channel.id, type: channel.type, displayName: channel.displayName });
    } catch (e) {
        if (isDuplicate(e)) return res.status(409).json({ error: 'That shop is already connected' });
        throw e
    }*/
    const apiKey = newApiKey();
    const channel = await SalesChannel.create({
    type: 'custom', displayName: displayName.trim(), businessId, apiKeyHash: hashApiKey(apiKey),
  });
  res.status(201).json({ id: channel.id, type: channel.type, displayName: channel.displayName, apiKey });
});

// removes a specific sales channel
router.delete('/:id', async (req, res) => {
    const { businessId } = currentUser(res);
    const id = parseId(req.params.id);
    if(!id) return res.status(400).json({ error: 'Invalid id '});

    try {
        const rows = await SalesChannel.where ({ id, businessId }).deleteAll();
        if (rows.length === 0) return res.status(404).json({ error: 'Channel not found'});
        res.status(204).send();
    } catch (e) {
        if (isInUse(e)) return res.status(409).json({ error: 'Channel has orders or product mappings' });
        throw e;
    }
});

// POST /api/sales-channels/:id/rotate-key  (a lost key can't be recovered, only replaced)
router.post('/:id/rotate-key', async (req, res) => {
  const { businessId } = currentUser(res);
  const id = parseId(req.params.id);
  if (!id) {
    res.status(400).json({ error: 'Invalid id' });
    return;
  }

  const apiKey = newApiKey();
  const rows = await SalesChannel.where({ id, businessId, type: 'custom' }).updateAll({ apiKeyHash: hashApiKey(apiKey) });
  if (rows.length === 0) {
    res.status(404).json({ error: 'Channel not found' });
    return;
  }
  res.json({ apiKey });
});

export default router

