import express from 'express';

import { db } from '../prisma/db'
import { currentUser } from '../lib/tenant';
import { parseId, ownsSupply, isNum, isText, toDecimal } from '../lib/helperFunctions'

const router = express.Router();
const Supply = db.orm.public.Supply;
const SupplyLot = db.orm.public.SupplyLot;

// gets the supplies
router.get('/', async (req, res) => {
    const { businessId } = currentUser(res);
    res.json(await Supply.where({ businessId }).all());
}); 

// creates a new supply
router.post('/', async (req, res) => {
    const { name } = req.body ?? {};
    const { businessId } = currentUser(res);
    res.status(201).json(await Supply.create({ name, businessId }));
});

// gets supply for specific id
router.get('/:id', async (req, res) => {
    const { businessId } = currentUser(res);

    const id = parseId(req.params.id);
    if (!id) return res.status(400).json({ error: 'Invalid id' });

    const supply = await Supply.where({ id, businessId }).include('supplyLots').first();
    res.json(supply);
});

// deletes supply based on id
router.delete('/:id', async (req, res) => {
    const { businessId } = currentUser(res);

    const id = parseId(req.params.id);
    if (!id) return res.status(400).json({ error: 'Invalid id' });

    const rows = await Supply.where({ id, businessId }).deleteAll();
    res.status(204).send();
});

// gets the corresponding lot to id
router.get('/:id/lots', async (req, res) => {
    const id = parseId(req.params.id);
    if (!id) return res.status(400).json({ error: 'Invalid id' });

    res.json(await SupplyLot.where({ supplyId: id }).all());
});

// creates a lot to its coressponding supplyId
router.post('/:id/lots', async (req, res) => {
    const { businessId } = currentUser(res);
    
    const id = parseId(req.params.id);
    if (!id) return res.status(400).json({ error: 'Invalid supplyId'});
    
    const { qtyPurchased, unit, totalCost } = req.body ?? {};
    if (!isNum(qtyPurchased) || qtyPurchased <= 0 || !isText(unit) || !isNum(totalCost) || totalCost < 0) {
        return res.status(400).json({ error: 'qtyPurchased, unit, and totalCost are required' });
    }

    if (!(await ownsSupply(businessId, id))) return res.status(404).json({ error: 'Supply not found' });

    const lot = await SupplyLot.create({
        supplyId: id,
        businessId,
        qtyPurchased: toDecimal(qtyPurchased),
        qtyRemaining: toDecimal(qtyPurchased),
        unit,
        totalCost: toDecimal(totalCost),
    });

    res.status(201).json(lot);
});

export default router;