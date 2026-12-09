import { Fragment, useState } from 'react';
import type { FormEvent } from 'react';
import { api, messageOf } from '../api';
import { money } from '../format';
import { useLoad } from '../hooks';
import { Async, Card, Empty, ErrorBox } from '../ui';

type CostLine = {
	supplyId: number;
	supply: string;
	qtyRequired: number;
	unit: string;
	unitCost: number | null;
	lineCost: number | null;
};

type ProductCost = {
	productId: number;
	name: string;
	price: number;
	cost: number | null;
	margin: number | null;
	marginPercent: number | null;
	source: 'manual' | 'recipe';
	missingSupplies: number[];
	lines: CostLine[];
};

type Supply = { id: number; name: string };

function Recipe({ product, onChanged }: { product: ProductCost; onChanged: () => void }) {
	const supplies = useLoad<Supply[]>('/api/supplies');
	const [supplyId, setSupplyId] = useState('');
	const [qty, setQty] = useState('');
	const [unit, setUnit] = useState('');
	const [error, setError] = useState<string | null>(null);

	async function add(e: FormEvent) {
		e.preventDefault();
		setError(null);
		try {
			await api(`/api/products/${product.productId}/bom`, {
				body: { supplyId: Number(supplyId), qtyRequired: Number(qty), unit },
			});
			setQty('');
			setUnit('');
			onChanged();
		} catch (err) {
			setError(messageOf(err));
		}
	}

	async function removeLine(id: number) {
		setError(null);
		try {
			await api(`/api/products/${product.productId}/bom/${id}`, { method: 'DELETE' });
			onChanged();
		} catch (err) {
			setError(messageOf(err));
		}
	}

	return (
		<div>
			{product.lines.length === 0 ? (
				<Empty>
					{product.source === 'manual' ? 'No recipe. The cost shown is the manual cost on the product.' : 'No ingredients yet.'}
				</Empty>
			) : (
				<table className="inner">
					<thead>
						<tr><th>Ingredient</th><th>Amount</th><th>Cost per unit</th><th>Line cost</th><th></th></tr>
					</thead>
					<tbody>
						{product.lines.map((l) => (
							<tr key={l.supplyId}>
								<td>{l.supply}</td>
								<td>{l.qtyRequired} {l.unit}</td>
								<td>{l.unitCost === null ? 'never purchased' : money(l.unitCost)}</td>
								<td>{money(l.lineCost)}</td>
								<td><button className="link" onClick={() => removeLine(l.supplyId)}>Remove</button></td>
							</tr>
						))}
					</tbody>
				</table>
			)}
			<ErrorBox message={error} />
			<form onSubmit={add} style={{ marginTop: 12 }}>
				<label>
					Ingredient
					<select value={supplyId} onChange={(e) => setSupplyId(e.target.value)} required>
						<option value="">Choose…</option>
						{(supplies.data ?? []).map((s) => (
							<option key={s.id} value={s.id}>{s.name}</option>
						))}
					</select>
				</label>
				<label>
					Amount
					<input type="number" step="any" min="0" value={qty} onChange={(e) => setQty(e.target.value)} required />
				</label>
				<label>
					Unit
					<input value={unit} onChange={(e) => setUnit(e.target.value)} placeholder="oz" required />
				</label>
				<button>Add ingredient</button>
			</form>
		</div>
	);
}

export default function Products() {
	const products = useLoad<ProductCost[]>('/api/analytics/product-costs');
	const [openId, setOpenId] = useState<number | null>(null);
	const [error, setError] = useState<string | null>(null);
	const [name, setName] = useState('');
	const [price, setPrice] = useState('');
	const [sku, setSku] = useState('');

	async function create(e: FormEvent) {
		e.preventDefault();
		setError(null);
		try {
			await api('/api/products', { body: { name, price: Number(price), ...(sku ? { sku } : {}) } });
			setName('');
			setPrice('');
			setSku('');
			products.reload();
		} catch (err) {
			setError(messageOf(err));
		}
	}

	async function remove(id: number, productName: string) {
		if (!window.confirm(`Delete "${productName}"?`)) return;
		setError(null);
		try {
			await api(`/api/products/${id}`, { method: 'DELETE' });
			products.reload();
		} catch (err) {
			setError(messageOf(err));
		}
	}

	return (
		<>
			<h1>Products</h1>

			<Card title="Add a product">
				<form onSubmit={create}>
					<label>
						Name
						<input value={name} onChange={(e) => setName(e.target.value)} required />
					</label>
					<label>
						Price
						<input type="number" step="0.01" min="0" value={price} onChange={(e) => setPrice(e.target.value)} required />
					</label>
					<label>
						SKU (optional)
						<input value={sku} onChange={(e) => setSku(e.target.value)} />
					</label>
					<button>Add product</button>
				</form>
				<ErrorBox message={error} />
			</Card>

			<Card>
				<Async state={products}>
					{(rows) =>
						rows.length === 0 ? (
							<Empty>No products yet. Add your first one above.</Empty>
						) : (
							<table>
								<thead>
									<tr><th>Product</th><th>Price</th><th>Cost to make</th><th>Margin</th><th></th></tr>
								</thead>
								<tbody>
									{rows.map((p) => (
										<Fragment key={p.productId}>
											<tr>
												<td>{p.name}</td>
												<td>{money(p.price)}</td>
												<td>
													{p.cost === null ? (
														<span className="muted" title="An ingredient has no purchase price yet">unknown</span>
													) : (
														money(p.cost)
													)}
												</td>
												<td>{p.marginPercent === null ? '—' : `${p.marginPercent}%`}</td>
												<td>
													<button className="link" onClick={() => setOpenId(openId === p.productId ? null : p.productId)}>
														Recipe
													</button>{' '}
													<button className="link" onClick={() => remove(p.productId, p.name)}>Delete</button>
												</td>
											</tr>
											{openId === p.productId && (
												<tr>
													<td colSpan={5}>
														<Recipe product={p} onChanged={products.reload} />
													</td>
												</tr>
											)}
										</Fragment>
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