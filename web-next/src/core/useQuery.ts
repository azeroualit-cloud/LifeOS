import { useEffect, useRef, useState } from 'react';
export type ReadFailure =
	{ kind: 'timeout' | 'network' | 'invalid' } | { kind: 'unauthorized' | 'forbidden' | 'rate-limited' | 'server' | 'http'; status: number };
type State<T> = { key: string; data: T | null; error: string; loading: boolean; failure: ReadFailure | null; denied: boolean };
// Provisional interactive read budget: four times the 2.5s page target (not a measured production percentile).
export const READ_DEADLINE_MS = 10_000;
const empty = <T>(key: string, loading: boolean): State<T> => ({ key, data: null, error: '', loading, failure: null, denied: false });
function statusFailure(status: number): ReadFailure {
	return {
		kind:
			status === 401
				? 'unauthorized'
				: status === 403
					? 'forbidden'
					: status === 429
						? 'rate-limited'
						: status >= 500 && status <= 599
							? 'server'
							: 'http',
		status,
	};
}
const isDenied = (failure: ReadFailure) => failure.kind === 'unauthorized' || failure.kind === 'forbidden';
function message(failure: ReadFailure): string {
	switch (failure.kind) {
		case 'timeout':
			return 'Tempo di attesa esaurito. Riprova.';
		case 'unauthorized':
			return 'Autenticazione richiesta. Accesso ai dati non disponibile.';
		case 'forbidden':
			return 'Accesso ai dati non autorizzato.';
		case 'rate-limited':
			return 'Troppe richieste. Attendi prima di riprovare.';
		default:
			return 'Dati non disponibili. Riprova.';
	}
}
function start<T>(previous: State<T>, key: string): State<T> {
	if (previous.key !== key) return empty(key, true);
	return {
		...previous,
		data: previous.denied ? null : previous.data,
		error: previous.denied ? previous.error : '',
		failure: previous.denied ? previous.failure : null,
		loading: true,
	};
}
function disabled<T>(previous: State<T>, key: string): State<T> {
	return previous.key === key && previous.denied ? { ...empty<T>(key, false), denied: true, failure: previous.failure } : empty(key, false);
}
// Resource keyed by the exact request. Never show a response from another selected period.
export function useQuery<T>(key: string, decode: (value: unknown) => value is T, enabled = true) {
	const [state, setState] = useState<State<T>>(() => empty('', true)),
		[retry, setRetry] = useState(0);
	const generation = useRef(0);
	useEffect(() => {
		const attempt = ++generation.current;
		if (!enabled) {
			setState((previous) => disabled(previous, key));
			return;
		}
		const controller = new AbortController();
		const active = () => attempt === generation.current && !controller.signal.aborted;
		setState((previous) => start(previous, key));
		function fail(failure: ReadFailure) {
			if (!active()) return;
			setState((previous) => ({
				key,
				data: null,
				error: message(failure),
				loading: false,
				failure,
				denied: isDenied(failure) || (previous.key === key && previous.denied),
			}));
		}
		const timeout = setTimeout(() => {
			if (!active()) return;
			fail({ kind: 'timeout' });
			controller.abort();
		}, READ_DEADLINE_MS);
		async function read() {
			try {
				const response = await fetch(key, { cache: 'no-store', signal: controller.signal });
				if (!active()) return;
				if (!response.ok) {
					fail(statusFailure(response.status));
					controller.abort(); // Do not continue consuming the rejected response body.
					return;
				}
				let value: unknown;
				try {
					value = await response.json();
				} catch (e) {
					fail({ kind: e instanceof SyntaxError ? 'invalid' : 'network' });
					return;
				}
				if (!active()) return;
				try {
					if (!decode(value)) {
						fail({ kind: 'invalid' });
						return;
					}
				} catch {
					fail({ kind: 'invalid' });
					return;
				}
				if (active()) setState({ key, data: value, error: '', loading: false, failure: null, denied: false });
			} catch {
				fail({ kind: 'network' });
			} finally {
				clearTimeout(timeout);
			}
		}
		void read();
		return () => {
			clearTimeout(timeout);
			controller.abort();
		};
	}, [key, decode, retry, enabled]);
	return {
		...(!enabled ? disabled(state, key) : state.key === key ? state : empty<T>(key, true)),
		refresh: () => {
			// Invalidate the previous attempt immediately, before the next effect.
			if (enabled) {
				generation.current++;
				setState((previous) => start(previous, key));
			}
			setRetry((n) => n + 1);
		},
	};
}
