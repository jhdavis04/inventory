import express from 'express';
import { db } from '../prisma/db';
import { currentUser } from '../lib/tenant';

const router = express.Router();
const Business = db.orm.public.Business;

// gets business information
router.get('/', async (req, res) => {
    const { businessId } = currentUser(res);
    const business = await Business.where({id: businessId}).first();
    if (!business) { return res.status(404).json({error: 'Business not found' }) };
    res.json(business);
});

// update business profile
router.patch('/', async (req, res) => {
    const { businessId } = currentUser(res);
    const { name } = req.body ?? {};
    if (!name) { return res.status(400).json({ error: 'Name is required' })};
    const rows = await Business.where({id: businessId}).updateAll({name});
    res.json(rows[0]);
});

export default router
