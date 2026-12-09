import type { ReactNode } from 'react';

export function Card({ title, children }: { title?: string; children: ReactNode }) {
  return (
	<section className="card">
		{title && <h2>{title}</h2>}
		{children}
	</section>
  );
}

export const ErrorBox = ({ message }: { message: string | null }) =>
	message ? <div className="error">{message}</div> : null;

export const Loading = () => <p className="muted">Loading…</p>;
export const Empty = ({ children }: { children: ReactNode }) => <p className="muted">{children}</p>;

const tone: Record<string, string> = {
	ok: 'ok', processed: 'ok', sent: 'ok',
	low: 'warn', received: 'warn', processing: 'warn', waiting_reauth: 'warn',
	out: 'bad', oversold: 'bad', failed: 'bad',
};
export const Badge = ({ status }: { status: string }) => (
	<span className={`badge ${tone[status] ?? ''}`}>{status.replace('_', ' ')}</span>
);

export const Stat = ({ label, value, note }: { label: string; value: string; note?: string }) => (
	<div className="stat">
		<div className="stat-label">{label}</div>
		<div className="stat-value">{value}</div>
		{note && <div className="stat-note">{note}</div>}
	</div>
);

// Shows "Loading" or the error until data arrives, then calls your function with the data.
export function Async<T>({
	state,
	children,
}: {
	state: { data: T | null; error: string | null };
	children: (data: T) => ReactNode;
}) {
	if (!state.data && state.error) return <ErrorBox message={state.error} />;
	if (!state.data) return <Loading />;
	return <>{children(state.data)}</>;
}

export const Notice = ({ message, error }: { message: string | null; error: string | null }) => (
    <>
		{message && <div className="success">{message}</div>}
		<ErrorBox message={error} />
    </>
);