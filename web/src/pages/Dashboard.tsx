import { useState } from 'react';
import { Bar, CartesianGrid, Cell, ComposedChart, Legend, Line, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { money, percent } from '../format';
import { useLoad } from '../hooks';
import type { Totals } from '../types';
import { Async, Card, Empty, Stat } from '../ui';

const COLORS = { revenue: '#2563eb', profit: '#16a34a' };

const RANGES = [
	['7d', 'Last 7 days'],
	['14d', 'Last 14 days'],
	['weekly', '12 weeks'],
	['6months', '6 months'],
	['monthly', '12 months'],
	['yearly', 'Years'],
];

type Summary = {
	totals: Totals;
	unmatched: Totals;
	byChannel: (Totals & { salesChannelId: number; name: string | null })[];
};
type Bucket = Totals & { start: string; partial: boolean };
type Sales = { interval: 'day' | 'week' | 'month' | 'year'; buckets: Bucket[] };
type Compare = {
	current: Totals;
	previous: Totals;
	change: { revenue: number | null; profit: number | null; orders: number | null; units: number | null };
};
type Ranked = { products: { productId: number | null; name: string; revenue: number; units: number }[] };

function label(start: string, interval: Sales['interval']) {
	const d = new Date(`${start}T12:00:00`);
	if (interval === 'year') return start.slice(0, 4);
	if (interval === 'month') return d.toLocaleDateString('en-US', { month: 'short', year: '2-digit' });
	return d.toLocaleDateString('en-US', { month: 'numeric', day: 'numeric' });
}

function RankTable({ rows }: { rows: Ranked['products'] }) {
	if (rows.length === 0) return <Empty>Nothing to show yet.</Empty>;
	return (
		<table>
			<thead>
				<tr><th>Product</th><th>Units</th><th>Revenue</th></tr>
			</thead>
			<tbody>
				{rows.map((p) => (
					<tr key={`${p.productId}-${p.name}`}>
						<td>{p.name}</td><td>{p.units}</td><td>{money(p.revenue)}</td>
					</tr>
				))}
			</tbody>
		</table>
	);
}

export default function Dashboard() {
	const [range, setRange] = useState('monthly');
	const summary = useLoad<Summary>('/api/analytics/summary');
	const sales = useLoad<Sales>(`/api/analytics/sales?range=${range}`);
	const compare = useLoad<Compare>('/api/analytics/compare?period=month');
	const best = useLoad<Ranked>('/api/analytics/best-sellers?by=revenue&limit=5');
	const least = useLoad<Ranked>('/api/analytics/least-sellers?by=units&limit=5');

	const interval = sales.data?.interval ?? 'month';
	const chartData = (sales.data?.buckets ?? []).map((b) => ({
		name: label(b.start, interval),
		revenue: b.revenue,
		profit: b.profit,
		partial: b.partial,
	}));

	return (
		<>
			<h1>Dashboard</h1>

			<Async state={summary}>
				{({ totals: t }) => (
					<div className="stats">
						<Stat label="Revenue (last 30 days)" value={money(t.revenue)} />
						<Stat
							label="Profit"
							value={money(t.profit)}
							note={t.costCoverage < 1 ? `Based on ${Math.round(t.costCoverage * 100)}% of sales with a known cost` : undefined}
						/>
						<Stat label="Orders" value={String(t.orders)} />
						<Stat label="Average order" value={money(t.averageOrderValue)} />
					</div>
				)}
			</Async>

			<Card title="Sales over time">
				<div className="row">
					{RANGES.map(([value, text]) => (
						<button key={value} className={value === range ? 'tab active' : 'tab'} onClick={() => setRange(value)}>
							{text}
						</button>
					))}
				</div>
				<Async state={sales}>
					{() => (
						<ResponsiveContainer width="100%" height={300}>
							console.log('salesData', salesData);
							<ComposedChart data={chartData}>
								<CartesianGrid strokeDasharray="3 3" />
								<XAxis dataKey="name" />
								<YAxis tickFormatter={(v: number) => `$${v}`} />
								<Tooltip formatter={(v) => money(Number(v))} />
								<Legend />
								<Bar dataKey="revenue" name="Revenue" fill={COLORS.revenue}>
									{chartData.map((d, i) => (
										<Cell key={i} fillOpacity={d.partial ? 0.4 : 1} />
									))}
								</Bar>
								<Line dataKey="profit" name="Profit" stroke={COLORS.profit} strokeWidth={2} dot={false} />
							</ComposedChart>
						</ResponsiveContainer>
					)}
				</Async>
				<p className="muted small">Faded bars are periods still in progress.</p>
			</Card>

			<div className="grid">
				<Card title="This month vs. the same days last month">
					<Async state={compare}>
						{(c) => (
							<table>
								<thead>
									<tr><th></th><th>This month</th><th>Last month</th><th>Change</th></tr>
								</thead>
								<tbody>
									<tr><td>Revenue</td><td>{money(c.current.revenue)}</td><td>{money(c.previous.revenue)}</td><td>{percent(c.change.revenue)}</td></tr>
									<tr><td>Profit</td><td>{money(c.current.profit)}</td><td>{money(c.previous.profit)}</td><td>{percent(c.change.profit)}</td></tr>
									<tr><td>Orders</td><td>{c.current.orders}</td><td>{c.previous.orders}</td><td>{percent(c.change.orders)}</td></tr>
								</tbody>
							</table>
						)}
					</Async>
				</Card>

				<Card title="Sales by channel (last 30 days)">
					<Async state={summary}>
						{(s) =>
							s.byChannel.length === 0 ? (
								<Empty>No sales in this period.</Empty>
							) : (
								<>
									<table>
										<thead>
											<tr><th>Channel</th><th>Orders</th><th>Revenue</th><th>Profit</th></tr>
										</thead>
										<tbody>
											{s.byChannel.map((c) => (
												<tr key={c.salesChannelId}>
													<td>{c.name ?? 'Unknown'}</td><td>{c.orders}</td><td>{money(c.revenue)}</td><td>{money(c.profit)}</td>
												</tr>
											))}
										</tbody>
									</table>
									{s.unmatched.revenue > 0 && (
										<p className="muted small">{money(s.unmatched.revenue)} of this is from items not yet matched to a product.</p>
									)}
								</>
							)
						}
					</Async>
				</Card>

				<Card title="Best sellers (by revenue)">
					<Async state={best}>{(d) => <RankTable rows={d.products} />}</Async>
				</Card>

				<Card title="Slowest sellers (by units)">
					<Async state={least}>{(d) => <RankTable rows={d.products} />}</Async>
				</Card>
			</div>
		</>
	);
}