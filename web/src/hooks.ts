import { useCallback, useEffect, useState } from 'react';
import { api, messageOf } from './api';

type State<T> = { data: T | null; error: string | null; loading: boolean };

export function useLoad<T>(path: string) {
	const [state, setState] = useState<State<T>>({ data: null, error: null, loading: true });
	const [tick, setTick] = useState(0);

	useEffect(() => {
		let cancelled = false;
		setState((s) => ({ ...s, loading: true }));

		api<T>(path)
			.then((data) => {
				if (!cancelled) setState({ data, error: null, loading: false });
			})
			.catch((e: unknown) => {
				if (!cancelled) setState((s) => ({ data: s.data, error: messageOf(e), loading: false }));
			});

		return () => {
			cancelled = true;
		};
	}, [path, tick]);

	const reload = useCallback(() => setTick((t) => t + 1), []);
	return { ...state, reload };
}

export function useAction(onDone?: () => void) {
	const [message, setMessage] = useState<string | null>(null);
	const [error, setError] = useState<string | null>(null);
	const [busy, setBusy] = useState(false);

	const run = useCallback(
		async (action: () => Promise<unknown>, success: string): Promise<boolean> => {
			setMessage(null);
			setError(null);
			setBusy(true);
			try {
				await action();
				setMessage(success);
				onDone?.();
				return true;
			} catch (e) {
				setError(messageOf(e));
				return false;
			} finally {
				setBusy(false);
			}
		},
		[onDone],
	);

	return { message, error, busy, run };
}