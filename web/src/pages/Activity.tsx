import { useEffect, useState } from 'react';
import { api, messageOf } from '../api';
import { dateTime } from '../format';
import { useLoad } from '../hooks';
import { Async, Badge, Card, Empty, ErrorBox } from '../ui';

type Channel = { id: number; type: string; displayName: string; needsReauth: boolean };
type Config = { etsyMode: 'mock' | 'live' };
type ActivityData = {
	events: { id: string; source: string; topic: string; status: string; attempts: number; lastError: string | null; at: string }[];
	syncs: { id: number; sku: string | null; quantity: number; status: string; detail: string | null; at: string }[];
};

export default function Activity() {
	const config = useLoad<Config>('/api/config');
	const channels = useLoad<Channel[]>('/api/sales-channels');
	const activity = useLoad<ActivityData>('/api/activity');
	const reloadChannels = channels.reload;
	const reloadActivity = activity.reload;

	const [message, setMessage] = useState<string | null>(null);
	const [error, setError] = useState<string | null>(null);
	const [busy, setBusy] = useState(false);

	useEffect(() => {
		const id = setInterval(() => {
			reloadActivity();
			reloadChannels();
		}, 3000);
		return () => clearInterval(id);
	}, [reloadActivity, reloadChannels]);

	async function connect() {
		setError(null);
		setMessage(null);
		setBusy(true);
		try {
			const res = await api<{ url?: string }>('/api/sales-channels/connect/etsy', { method: 'POST', body: {} });
			if (res.url) {
				window.location.href = res.url;
			} else {
				setMessage('Etsy connected (demo shop)');
				reloadChannels();
				reloadActivity();
			}
		} catch (e) {
			setError(messageOf(e));
		} finally {
			setBusy(false);
		}
	}

	async function simulate(scenario: 'ok' | 'flaky' | 'reauth') {
		setError(null);
		setMessage(null);
		setBusy(true);
		try {
			const res = await api<{ status: string | null; lastError: string | null }>('/api/etsy/mock/orders', {
				body: { scenario },
			});
			setMessage(`Simulated order: ${res.status ?? 'unknown'}${res.lastError ? ` (${res.lastError})` : ''}`);
			reloadChannels();
			reloadActivity();
		} catch (e) {
			setError(messageOf(e));
		} finally {
			setBusy(false);
		}
	}

	return (
		<>
			<h1>Channels & activity</h1>

			{message && <div className="success">{message}</div>}
			<ErrorBox message={error} />

			<div className="grid">
				<Card title="Connected channels">
					<Async state={channels}>
						{(rows) => (
							<>
								{rows.length === 0 && <Empty>No channels connected yet.</Empty>}
								<table>
									<tbody>
										{rows.map((c) => (
											<tr key={c.id}>
												<td>{c.displayName}</td>
												<td>{c.type}</td>
												<td>
													{c.needsReauth ? (
														<>
															<span className="badge bad">needs reconnect</span>{' '}
															{c.type === 'etsy' && <button className="link" onClick={connect}>Reconnect</button>}
														</>
													) : (
														<span className="badge ok">connected</span>
													)}
												</td>
											</tr>
										))}
									</tbody>
								</table>
								{!rows.some((c) => c.type === 'etsy') && (
									<button disabled={busy} onClick={connect} style={{ marginTop: 12 }}>Connect Etsy</button>
								)}
							</>
						)}
					</Async>
				</Card>

				{config.data?.etsyMode === 'mock' && (
					<Card title="Simulate Etsy orders (demo)">
						<p className="muted small">Each button sends a pretend Etsy order through the real webhook and processing pipeline.</p>
						<div className="row">
							<button disabled={busy} onClick={() => simulate('ok')}>New order</button>
							<button disabled={busy} className="tab" onClick={() => simulate('flaky')}>Etsy fails once (retry)</button>
							<button disabled={busy} className="tab" onClick={() => simulate('reauth')}>Etsy needs reconnect</button>
						</div>
					</Card>
				)}
			</div>

			<Card title="Webhook events">
				<Async state={activity}>
					{(a) =>
						a.events.length === 0 ? (
							<Empty>No events yet.</Empty>
						) : (
							<table>
								<thead>
									<tr><th>When</th><th>Source</th><th>Event</th><th>Status</th><th>Tries</th><th>Last error</th></tr>
								</thead>
								<tbody>
									{a.events.map((e) => (
										<tr key={e.id}>
											<td>{dateTime(e.at)}</td>
											<td>{e.source}</td>
											<td>{e.topic}</td>
											<td><Badge status={e.status} /></td>
											<td>{e.attempts}</td>
											<td className="muted">{e.lastError ?? ''}</td>
										</tr>
									))}
								</tbody>
							</table>
						)
					}
				</Async>
			</Card>

			<Card title="Stock sent to other channels (mocked)">
				<Async state={activity}>
					{(a) =>
						a.syncs.length === 0 ? (
							<Empty>Nothing sent yet. Simulate an order to see stock updates go out.</Empty>
						) : (
							<table>
								<thead>
									<tr><th>When</th><th>Message</th><th>Status</th></tr>
								</thead>
								<tbody>
									{a.syncs.map((s) => (
										<tr key={s.id}>
											<td>{dateTime(s.at)}</td>
											<td>{s.detail ?? `${s.sku}: ${s.quantity}`}</td>
											<td><Badge status={s.status} /></td>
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