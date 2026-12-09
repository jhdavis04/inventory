import { Fragment, useState } from 'react';
import { dateTime, money } from '../format';
import { useLoad } from '../hooks';
import { Async, Badge, Card, Empty } from '../ui';

type OrderRow = {
	id: number;
	externalOrderId: string;
	orderedAt: string;
	salesChannel: { type: string; displayName: string } | null;
};
type OrderDetail = OrderRow & {
	items: {
		id: number;
		title: string | null;
		quantity: number;
		unitPrice: string;
		unitCost: string | null;
		product: { name: string } | null;
	}[];
};

function Detail({ id }: { id: number }) {
	const order = useLoad<OrderDetail>(`/api/orders/${id}`);
	return (
		<Async state={order}>
			{(o) => (
				<table className="inner">
					<thead>
						<tr><th>Item</th><th>Qty</th><th>Price each</th><th>Cost each</th><th>Product</th></tr>
					</thead>
					<tbody>
						{o.items.map((i) => (
							<tr key={i.id}>
								<td>{i.title ?? '—'}</td>
								<td>{i.quantity}</td>
								<td>{money(i.unitPrice)}</td>
								<td>{money(i.unitCost)}</td>
								<td>{i.product?.name ?? <Badge status="low" />}</td>
							</tr>
						))}
					</tbody>
				</table>
			)}
		</Async>
	);
}

export default function Orders() {
	const orders = useLoad<OrderRow[]>('/api/orders');
	const [openId, setOpenId] = useState<number | null>(null);

	return (
		<>
			<h1>Orders</h1>
			<Card>
				<Async state={orders}>
					{(rows) =>
						rows.length === 0 ? (
							<Empty>No orders yet.</Empty>
						) : (
							<table>
								<thead>
									<tr><th>Date</th><th>Channel</th><th>Order</th><th></th></tr>
								</thead>
								<tbody>
									{rows.map((o) => (
										<Fragment key={o.id}>
											<tr>
												<td>{dateTime(o.orderedAt)}</td>
												<td>{o.salesChannel?.displayName ?? '—'}</td>
												<td>{o.externalOrderId}</td>
												<td>
													<button className="link" onClick={() => setOpenId(openId === o.id ? null : o.id)}>
														{openId === o.id ? 'Hide' : 'Items'}
													</button>
												</td>
											</tr>
											{openId === o.id && (
												<tr><td colSpan={4}><Detail id={o.id} /></td></tr>
											)}
										</Fragment>
									))}
								</tbody>
							</table>
						)
					}
				</Async>
				<p className="muted small">Showing the 50 most recent orders. A "low" label means the item isn't matched to a product yet.</p>
			</Card>
		</>
	);
}