import { useEffect, useState } from 'react';
type State<T> = { key: string; data: T | null; error: string; loading: boolean };
// Resource keyed by the exact request. Never show a response from another selected period.
export function useQuery<T>(key: string, decode: (value: unknown) => value is T) {
	const [state, setState] = useState<State<T>>({ key: '', data: null, error: '', loading: true }),
		[retry, setRetry] = useState(0);
	useEffect(() => {
		const abort = new AbortController();
		setState((previous) => ({ key, data: previous.key === key ? previous.data : null, error: '', loading: true }));
		fetch(key, { cache: 'no-store', signal: abort.signal })
			.then(async (res) => {
				if (!res.ok) throw Error('Risposta non disponibile');
				const value: unknown = await res.json();
				if (!decode(value)) throw Error('Risposta non valida');
				if (!abort.signal.aborted) setState({ key, data: value, error: '', loading: false });
			})
			.catch(() => {
				if (!abort.signal.aborted) setState({ key, data: null, error: 'Dati non disponibili. Riprova.', loading: false });
			});
		return () => abort.abort();
	}, [key, decode, retry]);
	return { ...(state.key === key ? state : { key, data: null, error: '', loading: true }), refresh: () => setRetry((n) => n + 1) };
}
