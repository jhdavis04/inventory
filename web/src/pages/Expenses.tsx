import { useState } from 'react';
import type { FormEvent } from 'react';
import { Bar, BarChart, CartesianGrid, Cell, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { api } from '../api';
import { money } from '../format';
import { useAction, useLoad } from '../hooks';
import { Async, Badge, Card, Empty, Notice, Stat } from '../ui';

type Status = 'under' | 'over' | 'on_track';
type BudgetMonth = {
    month: string;
    partial: boolean;
    total: number;
    difference: number | null;
    percentOfAverage: number | null;
    status: Status | null;
    categories: Record<string, number>;
};
type Budget = { averageMonthly: number | null; monthsInAverage: number; months: BudgetMonth[] };
type Expense = { id: number; category: string; description: string | null; amount: number; incurredOn: string };
type Runner = (action: () => Promise<unknown>, success: string) => Promise<boolean>;

const STATUS_COLOR: Record<string, string> = { over: '#dc2626', under: '#16a34a', on_track: '#2563eb', none: '#94a3b8' };
const SUGGESTED = ['Rent', 'Advertising', 'Software', 'Shipping', 'Platform fees', 'Equipment', 'Events'];

const monthLabel = (month: string) =>
    new Date(`${month}-01T12:00:00`).toLocaleDateString('en-US', { month: 'short', year: '2-digit' });
const signed = (n: number | null) => (n === null ? '—' : `${n > 0 ? '+' : ''}${money(n)}`);

function ExpenseRow({ expense, run }: { expense: Expense; run: Runner }) {
    const [editing, setEditing] = useState(false);
    const [draft, setDraft] = useState({ category: '', description: '', amount: '', incurredOn: '' });

    function startEdit() {
        setDraft({
            category: expense.category,
            description: expense.description ?? '',
            amount: String(expense.amount),
            incurredOn: expense.incurredOn,
        });
        setEditing(true);
    }

    async function save() {
        const ok = await run(
            () =>
                api(`/api/expenses/${expense.id}`, {
                    method: 'PATCH',
                    body: {
                        category: draft.category,
                        description: draft.description,
                        amount: Number(draft.amount),
                        incurredOn: draft.incurredOn,
                    },
                }),
            'Expense updated',
        );
        if (ok) setEditing(false);
    }

    function remove() {
        if (!window.confirm('Delete this expense?')) return;
        void run(() => api(`/api/expenses/${expense.id}`, { method: 'DELETE' }), 'Expense deleted');
    }

    if (editing) {
        return (
            <tr>
                <td><input type="date" value={draft.incurredOn} onChange={(e) => setDraft({ ...draft, incurredOn: e.target.value })} /></td>
                <td><input list="expense-categories" value={draft.category} onChange={(e) => setDraft({ ...draft, category: e.target.value })} /></td>
                <td><input value={draft.description} onChange={(e) => setDraft({ ...draft, description: e.target.value })} /></td>
                <td><input type="number" step="0.01" min="0" style={{ width: 100 }} value={draft.amount} onChange={(e) => setDraft({ ...draft, amount: e.target.value })} /></td>
                <td>
                    <button className="link" onClick={save}>Save</button>{' '}
                    <button className="link" onClick={() => setEditing(false)}>Cancel</button>
                </td>
            </tr>
        );
    }

    return (
        <tr>
            <td>{expense.incurredOn}</td>
            <td>{expense.category}</td>
            <td className="muted">{expense.description ?? ''}</td>
            <td>{money(expense.amount)}</td>
            <td>
                <button className="link" onClick={startEdit}>Edit</button>{' '}
                <button className="link" onClick={remove}>Delete</button>
            </td>
        </tr>
    );
}

export default function Expenses() {
    const budget = useLoad<Budget>('/api/analytics/budget?months=12');
    const expenses = useLoad<Expense[]>('/api/expenses');

    const action = useAction(() => {
        budget.reload();
        expenses.reload();
    });

    const [category, setCategory] = useState('');
    const [description, setDescription] = useState('');
    const [amount, setAmount] = useState('');
    const [date, setDate] = useState(new Date().toLocaleDateString('en-CA'));

    const categories = Array.from(new Set([...SUGGESTED, ...(expenses.data ?? []).map((x) => x.category)]));

    async function add(e: FormEvent) {
        e.preventDefault();
        const ok = await action.run(
            () =>
                api('/api/expenses', {
                    body: { category, amount: Number(amount), incurredOn: date, ...(description ? { description } : {}) },
                }),
            'Expense added',
        );
        if (ok) {
            setAmount('');
            setDescription('');
        }
    }

    return (
        <>
            <h1>Expenses & budget</h1>
            <Notice message={action.message} error={action.error} />

            <Async state={budget}>
                {(b) => {
                    const current = b.months[b.months.length - 1];
                    const chartData = b.months.map((m) => ({
                        name: monthLabel(m.month),
                        total: m.total,
                        status: m.status ?? 'none',
                        partial: m.partial,
                    }));

                    return (
                        <>
                            <div className="stats">
                                <Stat
                                    label="Average month"
                                    value={money(b.averageMonthly)}
                                    note={
                                        b.averageMonthly === null
                                            ? 'Needs at least one finished month of spending'
                                            : `Based on ${b.monthsInAverage} finished month${b.monthsInAverage === 1 ? '' : 's'}`
                                    }
                                />
                                <Stat
                                    label="This month so far"
                                    value={money(current?.total ?? 0)}
                                    note={current?.percentOfAverage != null ? `${current.percentOfAverage}% of an average month` : undefined}
                                />
                            </div>

                            <Card title="Spending by month">
                                <ResponsiveContainer width="100%" height={280}>
                                    <BarChart data={chartData}>
                                        <CartesianGrid strokeDasharray="3 3" />
                                        <XAxis dataKey="name" />
                                        <YAxis tickFormatter={(v: number) => `$${v}`} />
                                        <Tooltip formatter={(v) => money(Number(v))} />
                                        {b.averageMonthly !== null && (
                                            <ReferenceLine
                                                y={b.averageMonthly}
                                                stroke="#6b7785"
                                                strokeDasharray="6 4"
                                                label={{ value: 'Average', position: 'insideTopRight', fontSize: 12 }}
                                            />
                                        )}
                                        <Bar dataKey="total" name="Spent">
                                            {chartData.map((d, i) => (
                                                <Cell key={i} fill={STATUS_COLOR[d.status]} fillOpacity={d.partial ? 0.45 : 1} />
                                            ))}
                                        </Bar>
                                    </BarChart>
                                </ResponsiveContainer>
                                <p className="muted small">
                                    Green: under your average. Blue: about average (within 5%). Red: over. Faded: month still in progress.
                                    Supply purchases are counted automatically.
                                </p>
                            </Card>

                            <Card title="Month by month">
                                <table>
                                    <thead>
                                        <tr><th>Month</th><th>Spent</th><th>Compared with average</th><th>Status</th><th>Biggest categories</th></tr>
                                    </thead>
                                    <tbody>
                                        {[...b.months].reverse().map((m) => (
                                            <tr key={m.month}>
                                                <td>{monthLabel(m.month)}{m.partial ? ' (so far)' : ''}</td>
                                                <td>{money(m.total)}</td>
                                                <td>{signed(m.difference)}</td>
                                                <td>{m.status ? <Badge status={m.status} /> : '—'}</td>
                                                <td className="muted small">
                                                    {Object.entries(m.categories).slice(0, 3).map(([name, value]) => `${name} ${money(value)}`).join(' · ')}
                                                </td>
                                            </tr>
                                        ))}
                                    </tbody>
                                </table>
                            </Card>
                        </>
                    );
                }}
            </Async>

            <Card title="Add an expense">
                <form onSubmit={add}>
                    <label>
                        Category
                        <input list="expense-categories" value={category} onChange={(e) => setCategory(e.target.value)} required />
                    </label>
                    <label>
                        Description (optional)
                        <input value={description} onChange={(e) => setDescription(e.target.value)} />
                    </label>
                    <label>
                        Amount
                        <input type="number" step="0.01" min="0" value={amount} onChange={(e) => setAmount(e.target.value)} required />
                    </label>
                    <label>
                        Date
                        <input type="date" value={date} onChange={(e) => setDate(e.target.value)} required />
                    </label>
                    <button disabled={action.busy}>Add expense</button>
                </form>
                <datalist id="expense-categories">
                    {categories.map((c) => <option key={c} value={c} />)}
                </datalist>
            </Card>

            <Card title="Recent expenses">
                <Async state={expenses}>
                    {(rows) =>
                        rows.length === 0 ? (
                            <Empty>No expenses entered yet.</Empty>
                        ) : (
                            <table>
                                <thead>
                                    <tr><th>Date</th><th>Category</th><th>Description</th><th>Amount</th><th></th></tr>
                                </thead>
                                <tbody>
                                    {rows.map((x) => <ExpenseRow key={x.id} expense={x} run={action.run} />)}
                                </tbody>
                            </table>
                        )
                    }
                </Async>
                <p className="muted small">
                    Showing the 200 most recent. Supply purchases count toward the budget automatically, so they aren't listed here
                    and the "Supplies" category can't be entered by hand.
                </p>
            </Card>
        </>
    );
}