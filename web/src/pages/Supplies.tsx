import { Fragment, useState } from 'react';
import type { FormEvent } from 'react';
import { api } from '../api';
import { dateOnly, money, unitMoney } from '../format';
import { useAction, useLoad } from '../hooks';
import { Async, Card, Empty, Notice } from '../ui';

type Material = {
    supplyId: number;
    name: string;
    unit: string | null;
    mixedUnits: boolean;
    latestUnitCost: number | null;
    averageUnitCost: number | null;
    onHand: number | null;
    stockValue: number;
    purchases: number;
};

type Lot = {
    id: number;
    purchasedAt: string;
    qtyPurchased: string;
    qtyRemaining: string;
    unit: string;
    totalCost: string;
};

function History({ supplyId }: { supplyId: number }) {
    const lots = useLoad<Lot[]>(`/api/supplies/${supplyId}/lots`);

    return (
        <Async state={lots}>
            {(rows) =>
                rows.length === 0 ? (
                    <Empty>No purchases yet.</Empty>
                ) : (
                    <table className="inner">
                        <thead>
                            <tr><th>Bought</th><th>Quantity</th><th>Remaining</th><th>Total cost</th><th>Cost per unit</th></tr>
                        </thead>
                        <tbody>
                            {[...rows].sort((a, b) => b.id - a.id).map((l) => (
                                <tr key={l.id}>
                                    <td>{dateOnly(l.purchasedAt)}</td>
                                    <td>{Number(l.qtyPurchased)} {l.unit}</td>
                                    <td>{Number(l.qtyRemaining)} {l.unit}</td>
                                    <td>{money(l.totalCost)}</td>
                                    <td>{unitMoney(Number(l.totalCost) / Number(l.qtyPurchased))}</td>
                                </tr>
                            ))}
                        </tbody>
                    </table>
                )
            }
        </Async>
    );
}

export default function Supplies() {
    const materials = useLoad<Material[]>('/api/analytics/materials');
    const [openId, setOpenId] = useState<number | null>(null);
    const [version, setVersion] = useState(0);

    const action = useAction(() => {
        materials.reload();
        setVersion((v) => v + 1);
    });

    const [name, setName] = useState('');
    const [supplyId, setSupplyId] = useState('');
    const [qty, setQty] = useState('');
    const [unit, setUnit] = useState('');
    const [cost, setCost] = useState('');

    async function createSupply(e: FormEvent) {
        e.preventDefault();
        const ok = await action.run(() => api('/api/supplies', { body: { name } }), `Added ${name}`);
        if (ok) setName('');
    }

    async function createPurchase(e: FormEvent) {
        e.preventDefault();
        const ok = await action.run(
            () => api(`/api/supplies/${supplyId}/lots`, { body: { qtyPurchased: Number(qty), unit, totalCost: Number(cost) } }),
            'Purchase recorded',
        );
        if (ok) {
            setQty('');
            setCost('');
        }
    }

    function pickSupply(id: string) {
        setSupplyId(id);
        const m = materials.data?.find((x) => String(x.supplyId) === id);
        if (m?.unit) setUnit(m.unit);
    }

    function remove(id: number, supplyName: string) {
        if (!window.confirm(`Delete "${supplyName}"?`)) return;
        void action.run(() => api(`/api/supplies/${id}`, { method: 'DELETE' }), `Deleted ${supplyName}`);
    }

    return (
        <>
            <h1>Supplies</h1>
            <Notice message={action.message} error={action.error} />

            <div className="grid">
                <Card title="Add a supply">
                    <form onSubmit={createSupply}>
                        <label>
                            Name
                            <input value={name} onChange={(e) => setName(e.target.value)} placeholder="Soy wax" required />
                        </label>
                        <button disabled={action.busy}>Add supply</button>
                    </form>
                </Card>

                <Card title="Record a purchase">
                    <form onSubmit={createPurchase}>
                        <label>
                            Supply
                            <select value={supplyId} onChange={(e) => pickSupply(e.target.value)} required>
                                <option value="">Choose…</option>
                                {(materials.data ?? []).map((m) => (
                                    <option key={m.supplyId} value={m.supplyId}>{m.name}</option>
                                ))}
                            </select>
                        </label>
                        <label>
                            Quantity
                            <input type="number" step="any" min="0" value={qty} onChange={(e) => setQty(e.target.value)} required />
                        </label>
                        <label>
                            Unit
                            <input value={unit} onChange={(e) => setUnit(e.target.value)} placeholder="oz" required />
                        </label>
                        <label>
                            Total cost
                            <input type="number" step="0.01" min="0" value={cost} onChange={(e) => setCost(e.target.value)} required />
                        </label>
                        <button disabled={action.busy}>Record purchase</button>
                    </form>
                </Card>
            </div>

            <Card title="Materials">
                <Async state={materials}>
                    {(rows) =>
                        rows.length === 0 ? (
                            <Empty>No supplies yet. Add your first one above.</Empty>
                        ) : (
                            <table>
                                <thead>
                                    <tr>
                                        <th>Supply</th><th>On hand</th><th>Cost per unit</th><th>Average cost</th><th>Stock value</th><th>Purchases</th><th></th>
                                    </tr>
                                </thead>
                                <tbody>
                                    {rows.map((m) => (
                                        <Fragment key={m.supplyId}>
                                            <tr>
                                                <td>{m.name}</td>
                                                <td>{m.onHand === null ? 'mixed units' : `${Number(m.onHand.toFixed(2))} ${m.unit}`}</td>
                                                <td>{m.latestUnitCost === null ? <span className="muted">never purchased</span> : unitMoney(m.latestUnitCost)}</td>
                                                <td>{unitMoney(m.averageUnitCost)}</td>
                                                <td>{money(m.stockValue)}</td>
                                                <td>{m.purchases}</td>
                                                <td>
                                                    <button className="link" onClick={() => setOpenId(openId === m.supplyId ? null : m.supplyId)}>
                                                        {openId === m.supplyId ? 'Hide' : 'Purchases'}
                                                    </button>{' '}
                                                    <button className="link" onClick={() => remove(m.supplyId, m.name)}>Delete</button>
                                                </td>
                                            </tr>
                                            {openId === m.supplyId && (
                                                <tr>
                                                    <td colSpan={7}><History key={`${m.supplyId}-${version}`} supplyId={m.supplyId} /></td>
                                                </tr>
                                            )}
                                        </Fragment>
                                    ))}
                                </tbody>
                            </table>
                        )
                    }
                </Async>
                <p className="muted small">
                    Cost per unit comes from the most recent purchase. Stock value prices what is left of each purchase at its own cost.
                    A supply that has purchases or is used in a recipe can't be deleted.
                </p>
            </Card>
        </>
    );
}