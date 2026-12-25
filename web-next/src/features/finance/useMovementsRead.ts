import { useCallback, useEffect, useRef, useState } from 'react';
import { useAppAccessLease } from '../../core/appAccessLease';
import { movementListRoute, movementsAccess, readScoped, scopedReady } from '../../core/scopedTransport';
import { isMovementPage, type MovementPage } from './report-types';

export const movementAllowed = (scope: string) => scopedReady(movementsAccess, scope);

export function useMovementsRead(parameters: URLSearchParams) {
	const { gate, snapshot } = useAppAccessLease();
	const key = parameters.toString();
	const [stored, setStored] = useState<{ key: string; data: MovementPage; epoch: number } | null>(null);
	const [error, setError] = useState('');
	const [loading, setLoading] = useState(true);
	const reader = useRef<AbortController | null>(null);
	const read = useCallback(
		async (recovery = false) => {
			reader.current?.abort();
			const abort = new AbortController();
			reader.current = abort;
			setLoading(true);
			setError('');
			try {
				const result = await readScoped(movementListRoute(new URLSearchParams(key)), isMovementPage, recovery, abort.signal);
				if (abort.signal.aborted) return;
				if (result.kind === 'authorized') setStored({ key, data: result.value, epoch: gate.snapshot().epoch });
				else if (result.kind === 'denied' || result.invalidProof) {
					setStored(null);
					setError(result.kind === 'denied' ? 'Movimenti non autorizzati.' : 'Impossibile verificare i movimenti.');
				} else if (result.kind !== 'stale')
					setError(result.timedOut ? 'Tempo di attesa esaurito. Riprova.' : 'Dati non disponibili. Riprova.');
			} finally {
				if (!abort.signal.aborted) setLoading(false);
			}
		},
		[key, gate],
	);
	useEffect(() => {
		void read();
		return () => reader.current?.abort();
	}, [read]);
	const denied = gate.resourceStatus(movementsAccess.family) === 'denied';
	const data =
		!denied && stored?.epoch === snapshot.epoch && stored.data.clientScope === snapshot.scope && stored.key === key ? stored.data : null;
	const summary = !denied && stored?.epoch === snapshot.epoch && stored.data.clientScope === snapshot.scope ? stored.data.catalog : null;
	const scope = data?.clientScope ?? null;
	return {
		data,
		summary,
		scope,
		loading,
		error: denied ? 'Movimenti non autorizzati.' : error,
		denied,
		verified: !!scope && movementAllowed(scope) && !loading && !error,
		refresh: () => read(true),
		refreshAfterSave: () => read(false),
	};
}
