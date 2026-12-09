import { useState } from 'react';
import type { FormEvent } from 'react';
import { api, messageOf } from '../api';
import { useLoad } from '../hooks';
import { Async, Badge, Card, Empty, ErrorBox } from '../ui';

type Row = {
	productId: number;
	name: string;
	sku: string | null;
	made: number;
	sold: number;
	adjusted: number;
	onHand: number;
	lowStockAt: number;
	status: string;
};

const REASONS = ['restock', 'damaged', 'gift', 'returned', 'other'];

export default function Stock() {
	const stock = useLoad<Row[]>('/api/stock');
	const [message, setMessage] = useState<string | null>(null);
	const [error, setError] = useState<string | null>(null);

	const [adjProduct, setAdjProduct] = useState('');
	const [change, setChange] = useState('');
	const [reason, setReason] = useState('restock');
	const [note, setNote] = useState('');

	const [countProduct, setCountProduct] = useState('');
	const [counted, setCounted] = useState('');

	async function run(action: () => Promise<unknown>, done: string) {
		setError(null);
		setMessage(null);
		try {
			await action();
			setMessage(done);
			stock.reload();
		} catch (e) {
			setError(messageOf(e));
		}
	}

	function adjust(e: FormEvent) {
		e.preventDefault();
		void run(
			() =>
				api('/api/stock/adjustments', {
					body: { productId: Number(adjProduct), quantityChange: Number(change), reason, ...(note ? { note } : {}) },
				}),
			'Stock adjusted',
		);
	}

	function recount(e: FormEvent) {
		e.preventDefault();
		void run(
			() => api('/api/stock/recount', { body: { productId: Number(countProduct), counted: Number(counted) } }),
			'Stock recounted',
		);
	}

	const options = (stock.data ?? []).map((r) => (
		<option key={r.productId} value={r.productId}>{r.name}</option>
	));

	return (
		<>
			<h1>Stock</h1>

			<div className="grid">
				<Card title="Adjust stock">
					<form onSubmit={adjust}>
						<label>
							Product
							<select value={adjProduct} onChange={(e) => setAdjProduct(e.target.value)} required>
								<option value="">Choose…</option>
								{options}
							</select>
						</label>
						<label>
							Change (+ or −)
							<input type="number" step="1" value={change} onChange={(e) => setChange(e.target.value)} required />
						</label>
						<label>
							Reason
							<select value={reason} onChange={(e) => setReason(e.target.value)}>
								{REASONS.map((r) => <option key={r}>{r}</option>)}
							</select>
						</label>
						<label>
							Note
							<input value={note} onChange={(e) => setNote(e.target.value)} />
						</label>
						<button>Save</button>
					</form>
				</Card>

				<Card title="Recount a product">
					<p className="muted small">Count what's on the shelf. The difference is recorded as an adjustment.</p>
					<form onSubmit={recount}>
						<label>
							Product
							<select value={countProduct} onChange={(e) => setCountProduct(e.target.value)} required>
								<option value="">Choose…</option>
								{options}
							</select>
						</label>
						<label>
							Counted
							<input type="number" step="1" min="0" value={counted} onChange={(e) => setCounted(e.target.value)} required />
						</label>
						<button>Save count</button>
					</form>
				</Card>
			</div>

			{message && <div className="success">{message}</div>}
			<ErrorBox message={error} />

			<Card title="Finished goods on hand">
				<Async state={stock}>
					{(rows) =>
						rows.length === 0 ? (
							<Empty>No products yet.</Empty>
						) : (
							<table>
								<thead>
									<tr><th>Product</th><th>SKU</th><th>Made</th><th>Sold</th><th>Adjusted</th><th>On hand</th><th>Alert at</th><th>Status</th></tr>
								</thead>
								<tbody>
									{rows.map((r) => (
										<tr key={r.productId}>
											<td>{r.name}</td>
											<td>{r.sku ?? '—'}</td>
											<td>{r.made}</td>
											<td>{r.sold}</td>
											<td>{r.adjusted}</td>
											<td><strong>{r.onHand}</strong></td>
											<td>{r.lowStockAt || '—'}</td>
											<td><Badge status={r.status} /></td>
										</tr>
									))}
								</tbody>
							</table>
						)
					}
				</Async>
			</Card>
		</>
	);
}