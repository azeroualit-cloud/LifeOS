import { useCallback, useEffect, useRef, useState } from 'react';
import { useAppAccessLease } from '../../core/appAccessLease';
import { foodCatalogAccess, foodCatalogReadRoute, readScoped, scopedReady } from '../../core/scopedTransport';
import { isFoods, type Foods } from './api';

export const foodCatalogAllowed = (scope: string) => scopedReady(foodCatalogAccess, scope);
export function useFoodCatalogRead(search: string) {
	const { gate, snapshot } = useAppAccessLease();
	const [stored, setStored] = useState<{ search: string; epoch: number; data: Foods } | null>(null);
	const [loading, setLoading] = useState(true),
		[error, setError] = useState(''),
		[invalidProof, setInvalidProof] = useState(false);
	const reader = useRef<AbortController | null>(null);
	const read = useCallback(
		async (recovery = false) => {
			reader.current?.abort();
			const abort = new AbortController();
			reader.current = abort;
			setLoading(true);
			setError('');
			try {
				const result = await readScoped(foodCatalogReadRoute(new URLSearchParams({ q: search })), isFoods, recovery, abort.signal);
				if (abort.signal.aborted) return;
				if (result.kind === 'authorized') {
					setStored({ search, epoch: gate.snapshot().epoch, data: result.value });
					setInvalidProof(false);
				} else if (result.kind === 'denied' || result.invalidProof) {
					setStored(null);
					setInvalidProof(true);
					setError(result.kind === 'denied' ? 'Catalogo alimenti non autorizzato.' : 'Impossibile verificare il catalogo alimenti.');
				} else if (result.kind !== 'stale')
					setError(result.timedOut ? 'Tempo di attesa esaurito. Riprova.' : 'Dati non disponibili. Riprova.');
			} finally {
				if (!abort.signal.aborted) setLoading(false);
			}
		},
		[search, gate],
	);
	useEffect(() => {
		void read();
		return () => reader.current?.abort();
	}, [read]);
	const denied = gate.resourceStatus(foodCatalogAccess.family) === 'denied';
	const data =
		!denied && stored?.search === search && stored.epoch === snapshot.epoch && stored.data.clientScope === snapshot.scope
			? stored.data
			: null;
	const scope = data?.clientScope ?? null;
	return {
		data,
		scope,
		denied,
		invalidProof,
		loading,
		error: denied ? 'Catalogo alimenti non autorizzato.' : error,
		verified: !!scope && foodCatalogAllowed(scope) && !loading && !error,
		refresh: () => read(true),
		refreshAfterSave: () => read(false),
	};
}
