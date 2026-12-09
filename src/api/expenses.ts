import express from 'express';
import { db } from '../prisma/db';
import { currentUser } from '../lib/tenant';
import { defined, isNum, isText, parseId, toDecimal } from '../lib/helperFunctions';
import { parseDate } from '../lib/time';
import { SUPPLIES_CATEGORY } from '../lib/budget';

const router = express.Router();
const Expense = db.orm.public.Expense;

const show = <T extends { amount: unknown }>(e: T) => ({ ...e, amount: Number(e.amount) });

const validAmount = (v: unknown): v is number => isNum(v) && v > 0 && v < 100_000_000;

// returns if category not available
const categoryProblem = (category: unknown): string | null => {
    if (!isText(category) || category.trim().length > 60) return 'category is required (60 characters max)';
    if (category.trim().toLowerCase() === SUPPLIES_CATEGORY.toLowerCase()) {
        return 'Supply purchases are counted automatically. Record them on the supply instead.';
    }
    return null;
};

// gets the expense for an item
router.get('/', async (req, res) => {
    const { businessId } = currentUser(res);

    const from = req.query.from === undefined ? undefined : parseDate(req.query.from);
    const to = req.query.to === undefined ? undefined : parseDate(req.query.to);
    if ((req.query.from !== undefined && !from) || (req.query.to !== undefined && !to)) {
        res.status(400).json({ error: 'from and to must look like 2026-01-31' });
        return;
    }
    const category = typeof req.query.category === 'string' ? req.query.category.trim().toLowerCase() : undefined;

    const rows = (await Expense.where({ businessId }).all())
    .filter(
        (e) =>
        (!from || e.incurredOn >= from.toString()) &&
        (!to || e.incurredOn <= to.toString()) &&
        (!category || e.category.toLowerCase() === category),
    )
    .sort((a, b) => b.incurredOn.localeCompare(a.incurredOn) || b.id - a.id)
    .slice(0, 200);

    res.json(rows.map(show));
});

// creates an expense for an item
router.post('/', async (req, res) => {
    const { businessId } = currentUser(res);
    const { category, description, amount, incurredOn } = req.body ?? {};

    const problem = categoryProblem(category);
    const date = parseDate(incurredOn);
    if (problem || !isText(category)) {
        res.status(400).json({ error: problem ?? 'category is required' });
        return;
    }
    if (!validAmount(amount) || !date) {
        res.status(400).json({ error: 'amount (a positive number) and incurredOn (like 2026-11-05) are required' });
        return;
    }

    const expense = await Expense.create({
        businessId,
        category: category.trim(),
        amount: toDecimal(amount, 2),
        incurredOn: date.toString(),
        ...defined({ description: isText(description) ? description.trim() : undefined }),
    });
    res.status(201).json(show(expense));
});

// updates the expense for a specific item
router.patch('/:id', async (req, res) => {
    const { businessId } = currentUser(res);
    const id = parseId(req.params.id);
    if (!id) {
        res.status(400).json({ error: 'Invalid id' });
        return;
    }

    const { category, description, amount, incurredOn } = req.body ?? {};
    if (category !== undefined && (categoryProblem(category) || !isText(category))) {
        res.status(400).json({ error: categoryProblem(category) ?? 'category must be text' });
        return;
    }
    if (amount !== undefined && !validAmount(amount)) {
        res.status(400).json({ error: 'amount must be a positive number' });
        return;
    }
    const date = incurredOn === undefined ? undefined : parseDate(incurredOn);
    if (incurredOn !== undefined && !date) {
        res.status(400).json({ error: 'incurredOn must look like 2026-11-05' });
        return;
    }

    const changes = defined({
        category: isText(category) ? category.trim() : undefined,
        description: isText(description) ? description.trim() : undefined,
        amount: amount === undefined ? undefined : toDecimal(amount, 2),
        incurredOn: date?.toString(),
    });
    if (Object.keys(changes).length === 0) {
        res.status(400).json({ error: 'No fields to update' });
        return;
    }

    const rows = await Expense.where({ id, businessId }).updateAll(changes);
    if (rows.length === 0) {
        res.status(404).json({ error: 'Expense not found' });
        return;
    }
    res.json(show(rows[0]));
});

// removes the expense for a specific item
router.delete('/:id', async (req, res) => {
    const { businessId } = currentUser(res);
    const id = parseId(req.params.id);
    if (!id) {
        res.status(400).json({ error: 'Invalid id' });
        return;
    }
    const rows = await Expense.where({ id, businessId }).deleteAll();
    if (rows.length === 0) {
        res.status(404).json({ error: 'Expense not found' });
        return;
    }
    res.status(204).send();
});

export default router;