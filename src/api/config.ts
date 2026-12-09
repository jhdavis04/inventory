import express from 'express';
import { enabledChannelTypes } from '../lib/features';
import { etsyMock } from '../lib/etsyMode';
const router = express.Router();

// the frontend reads this to decide what to show.
router.get('/', (req, res) => {
  res.json({ channels: enabledChannelTypes(), etsyMode: etsyMock() ? 'mock' : 'live' });
});

export default router;