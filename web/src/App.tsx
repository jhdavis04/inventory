import { useEffect, useState } from 'react';
import type { ReactNode } from 'react';
import { BrowserRouter, NavLink, Navigate, Route, Routes } from 'react-router-dom';
import { getToken, setToken } from './api';
import { useLoad } from './hooks';
import Activity from './pages/Activity';
import Dashboard from './pages/Dashboard';
import Login from './pages/Login';
import Orders from './pages/Orders';
import Products from './pages/Products';
import Stock from './pages/Stock';
import Batches from './pages/Batches';
import Expenses from './pages/Expenses';
import Supplies from './pages/Supplies';

const PAGES: { path: string; label: string; element: ReactNode }[] = [
	{ path: '/', label: 'Dashboard', element: <Dashboard /> },
	{ path: '/products', label: 'Products', element: <Products /> },
	{ path: '/supplies', label: 'Supplies', element: <Supplies /> },
	{ path: '/batches', label: 'Batches', element: <Batches /> },
	{ path: '/stock', label: 'Stock', element: <Stock /> },
	{ path: '/orders', label: 'Orders', element: <Orders /> },
	{ path: '/expenses', label: 'Expenses & budget', element: <Expenses /> },
	{ path: '/activity', label: 'Channels & activity', element: <Activity /> },
];

function Layout({ onLogout }: { onLogout: () => void }) {
	const me = useLoad<{ business: { name: string } }>('/api/auth/me');
	const config = useLoad<{ etsyMode: 'mock' | 'live' }>('/api/config');

	return (
		<>
			<header className="topbar">
				<strong className="brand">{me.data?.business.name ?? 'Inventory'}</strong>
				{config.data?.etsyMode === 'mock' && <span className="badge warn">Demo mode</span>}
				<nav>
					{PAGES.map((p) => (
						<NavLink key={p.path} to={p.path} end={p.path === '/'}>
							{p.label}
						</NavLink>
					))}
				</nav>
				<button className="link" onClick={onLogout}>
					Log out
				</button>
			</header>
			<main>
				<Routes>
					{PAGES.map((p) => (
						<Route key={p.path} path={p.path} element={p.element} />
					))}
					<Route path="*" element={<Navigate to="/" replace />} />
				</Routes>
			</main>
		</>
	);
}

export default function App() {
	const [loggedIn, setLoggedIn] = useState(() => getToken() !== null);

	useEffect(() => {
		const expired = () => setLoggedIn(false);
		window.addEventListener('auth-expired', expired);
		return () => window.removeEventListener('auth-expired', expired);
	}, []);

	if (!loggedIn) return <Login onLogin={() => setLoggedIn(true)} />;

	return (
		<BrowserRouter>
			<Layout
				onLogout={() => {
					setToken(null);
					setLoggedIn(false);
				}}
			/>
		</BrowserRouter>
	);
}