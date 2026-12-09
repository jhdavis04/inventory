import { useState } from 'react';
import type { FormEvent } from 'react';
import { api, messageOf, setToken } from '../api';
import { Card, ErrorBox } from '../ui';

export default function Login({ onLogin }: { onLogin: () => void }) {
	const [mode, setMode] = useState<'login' | 'signup'>('login');
	const [email, setEmail] = useState('demo@example.com'); // the demo account
	const [password, setPassword] = useState('demo-password-123'); // demo account
	const [businessName, setBusinessName] = useState('');
	const [error, setError] = useState<string | null>(null);
	const [busy, setBusy] = useState(false);

	async function submit(e: FormEvent) {
		e.preventDefault();
		console.log('submit start');

		setError(null);
		setBusy(true);
		try {
			console.log('before api');
			const body = mode === 'login' ? { email, password } : { email, password, businessName };
			const res = await api<{ token: string }>(`/api/auth/${mode}`, { body });
			console.log('after api', res);
			setToken(res.token);
			console.log('before onLogin');
			onLogin();
			console.log('after onLogin');
		} catch (err) {
			setError(messageOf(err));
		} finally {
			console.log('finally');
			setBusy(false);
		}
	}

	return (
		<div className="login">
			<Card title={mode === 'login' ? 'Log in' : 'Create an account'}>
				<form onSubmit={submit}>
					{mode === 'signup' && (
						<label>
							Business name
							<input value={businessName} onChange={(e) => setBusinessName(e.target.value)} required />
						</label>
					)}
					<label>
						Email
						<input type="email" value={email} onChange={(e) => setEmail(e.target.value)} required />
					</label>
					<label>
						Password
						<input type="password" value={password} onChange={(e) => setPassword(e.target.value)} required minLength={8} />
					</label>
					<ErrorBox message={error} />
					<button disabled={busy}>{busy ? 'Please wait…' : mode === 'login' ? 'Log in' : 'Sign up'}</button>
				</form>
				<p className="muted small">
					{mode === 'login' ? 'New here? ' : 'Already have an account? '}
					<button className="link" onClick={() => setMode(mode === 'login' ? 'signup' : 'login')}>
						{mode === 'login' ? 'Create an account' : 'Log in'}
					</button>
				</p>
			</Card>
		</div>
	);
}