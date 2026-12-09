import { Fragment, useState } from 'react';
import type { FormEvent } from 'react';
import { api } from '../api';
import { dateOnly, dateTime, money } from '../format';
import { useAction, useLoad } from '../hooks';
import { Async, Card, Empty, Notice } from '../ui';

type Batch = { id: number; productId: number; madeAt: string; qtyMade: number };

type BatchDetail = Batch & {
    usage: {
        supplyLotId: number;
        qtyUsed: string;
        supplyLot: { supplyId: number; purchasedAt: string; unit: string; qtyPurchased: string; totalCost: string } | null;
    }[];
};

type ProductCost = { productId: number; name: string; cost: number | null; lines: unknown[] };
type Supply = { id: number; name: string };

function Detail({ id, qtyMade, names }: { id: number; qtyMade: number; names: Map<number, string> }) {
    const detail = useLoad<BatchDetail>(`/api/batches/${id}`);

    return (
        <Async state={detail}>
            {(b) => {
                const lines = b.usage.map((u) => {
                    const lot = u.supplyLot;
                    const used = Number(u.qtyUsed);
                    const unitCost = lot ? Number(lot.totalCost) / Number(lot.qtyPurchased) : null;
                    return { key: u.supplyLotId, lot, used, cost: unitCost === null ? null : used * unitCost };
                });
                const total = lines.reduce((sum, l) => sum + (l.cost ?? 0), 0);

                return (
                    <>
                        <table className="inner">
                            <thead>
                                <tr><th>Supply</th><th>From the purchase of</th><th>Used</th><th>Cost</th></tr>
                            </thead>
                            <tbody>
                                {lines.map((l) => (
                                    <tr key={l.key}>
                                        <td>{l.lot ? (names.get(l.lot.supplyId) ?? `Supply ${l.lot.supplyId}`) : '—'}</td>
                                        <td>{l.lot ? dateOnly(l.lot.purchasedAt) : '—'}</td>
                                        <td>{Number(l.used.toFixed(4))} {l.lot?.unit}</td>
                                        <td>{money(l.cost)}</td>
                                    </tr>
                                ))}
                            </tbody>
                        </table>
                        <p className="muted small">
                            Materials for this batch cost {money(total)}, about {money(total / qtyMade)} per unit.
                            Each supply is used from its oldest purchase first.
                        </p>
                    </>
                );
            }}
        </Async>
    );
}

export default function Batches() {
    const batches = useLoad<Batch[]>('/api/batches');
    const products = useLoad<ProductCost[]>('/api/analytics/product-costs');
    const supplies = useLoad<Supply[]>('/api/supplies');
    const action = useAction(batches.reload);

    const [productId, setProductId] = useState('');
    const [qty, setQty] = useState('');
    const [openId, setOpenId] = useState<number | null>(null);

    const supplyNames = new Map((supplies.data ?? []).map((s) => [s.id, s.name]));
    const productNames = new Map((products.data ?? []).map((p) => [p.productId, p.name]));

    const makeable = (products.data ?? []).filter((p) => p.lines.length > 0);
    const chosen = makeable.find((p) => String(p.productId) === productId);
    const qtyNumber = Number(qty);
    const estimate = chosen && chosen.cost !== null && qtyNumber > 0 ? chosen.cost * qtyNumber : null;

    const friendly = (error: string | null) =>
        error ? error.replace(/supply (\d+)/, (_, id: string) => supplyNames.get(Number(id)) ?? `supply ${id}`) : null;

    async function record(e: FormEvent) {
        e.preventDefault();
        const ok = await action.run(
            () => api('/api/batches', { body: { productId: Number(productId), qtyMade: Number(qty) } }),
            'Batch recorded. Supplies were used up, oldest purchase first.',
        );
        if (ok) setQty('');
    }

    return (
        <>
            <h1>Batches</h1>
            <Notice message={action.message} error={friendly(action.error)} />

            <Card title="Record a batch">
                {makeable.length === 0 && !products.loading ? (
                    <Empty>No product has a recipe yet. Add ingredients to a product on the Products page first.</Empty>
                ) : (
                    <form onSubmit={record}>
                        <label>
                            Product
                            <select value={productId} onChange={(e) => setProductId(e.target.value)} required>
                                <option value="">Choose…</option>
                                {makeable.map((p) => (
                                    <option key={p.productId} value={p.productId}>{p.name}</option>
                                ))}
                            </select>
                        </label>
                        <label>
                            How many were made
                            <input type="number" step="1" min="1" value={qty} onChange={(e) => setQty(e.target.value)} required />
                        </label>
                        <button disabled={action.busy}>Record batch</button>
                    </form>
                )}
                {chosen && estimate !== null && <p className="muted small">Estimated materials: {money(estimate)}</p>}
                {chosen && chosen.cost === null && (
                    <p className="muted small">The cost is unknown: an ingredient has no purchase recorded yet, so the batch will fail until it does.</p>
                )}
            </Card>

            <Card title="Recent batches">
                <Async state={batches}>
                    {(rows) =>
                        rows.length === 0 ? (
                            <Empty>No batches recorded yet.</Empty>
                        ) : (
                            <table>
                                <thead>
                                    <tr><th>Made</th><th>Product</th><th>Quantity</th><th></th></tr>
                                </thead>
                                <tbody>
                                    {rows.map((b) => (
                                        <Fragment key={b.id}>
                                            <tr>
                                                <td>{dateTime(b.madeAt)}</td>
                                                <td>{productNames.get(b.productId) ?? `Product ${b.productId}`}</td>
                                                <td>{b.qtyMade}</td>
                                                <td>
                                                    <button className="link" onClick={() => setOpenId(openId === b.id ? null : b.id)}>
                                                        {openId === b.id ? 'Hide' : 'Items'}
                                                    </button>
                                                </td>
                                            </tr>
                                            {openId === b.id && (
                                                <tr>
                                                    <td colSpan={4}><Detail id={b.id} qtyMade={b.qtyMade} names={supplyNames} /></td>
                                                </tr>
                                            )}
                                        </Fragment>
                                    ))}
                                </tbody>
                            </table>
                        )
                    }
                </Async>
                <p className="muted small">Showing the 50 most recent batches. Recorded batches can't be undone yet.</p>
            </Card>
        </>
    );
}