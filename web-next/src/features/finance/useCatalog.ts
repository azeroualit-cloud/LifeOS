import { useCallback, useEffect, useRef, useState } from 'react';
import { fetchCatalog, mutateCatalog } from './catalog-api';
import { useCommandMutation } from '../../core/useCommandMutation';
import type { Catalog, Command } from './catalog-types';
export function useCatalog() {
	const [catalog, setCatalog] = useState<Catalog | null>(null),
		[error, setError] = useState(''),
		[loading, setLoading] = useState(true);
	const reader = useRef<AbortController | null>(null);
	const refresh = useCallback(async () => {
		reader.current?.abort();
		const abort = new AbortController();
		reader.current = abort;
		setLoading(true);
		setError('');
		try {
			const data = await fetchCatalog(abort.signal);
			if (!abort.signal.aborted) setCatalog(data);
		} catch {
			if (!abort.signal.aborted) setError('Catalogo non disponibile. I dati precedenti sono conservati.');
		} finally {
			if (!abort.signal.aborted) setLoading(false);
		}
	}, []);
	useEffect(() => {
		void refresh();
		return () => reader.current?.abort();
	}, [refresh]);
	const { ready, saving, notice, pending, run } = useCommandMutation(mutateCatalog, refresh, catalog?.clientScope ?? null, 'catalog');
	async function save(command?: Command): Promise<boolean> {
		if (!catalog || loading || error) return false;
		return run(command ? { requestId: crypto.randomUUID(), expectedRevision: catalog.revision, command } : undefined);
	}
	return { catalog, error, loading, saving, notice, pending, refresh, save, ready };
}
