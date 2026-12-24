import { useCallback, useEffect, useRef, useState } from 'react';
import { fetchCatalog, mutateCatalog, RejectedMutation } from './catalog-api';
import type { Catalog, Command, Mutation } from './catalog-types';
export function useCatalog() {
	const [catalog, setCatalog] = useState<Catalog | null>(null),
		[error, setError] = useState(''),
		[loading, setLoading] = useState(true),
		[saving, setSaving] = useState(false),
		[notice, setNotice] = useState(''),
		[pending, setPending] = useState<Mutation | null>(null);
	const reader = useRef<AbortController | null>(null),
		inFlight = useRef(false),
		pendingRef = useRef<Mutation | null>(null);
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
	function hold(req: Mutation | null) {
		pendingRef.current = req;
		setPending(req);
	}
	async function save(command?: Command): Promise<boolean> {
		if (!catalog || inFlight.current || loading || error) return false;
		const request =
			pendingRef.current ?? (command ? { requestId: crypto.randomUUID(), expectedRevision: catalog.revision, command } : null);
		if (!request) return false;
		inFlight.current = true;
		hold(request);
		setSaving(true);
		setNotice('');
		try {
			const reply = await mutateCatalog(request);
			if (reply.status === 'applied') {
				hold(null);
				setNotice('Modifica salvata.');
				await refresh();
				return true;
			}
			hold(null);
			if (reply.status === 'stale') {
				setNotice('Catalogo aggiornato altrove. Bozza conservata: verifica prima di salvare nuovamente.');
				await refresh();
			} else setNotice('Modifica non accettata. Nessun aggiornamento confermato.');
		} catch (e) {
			if (e instanceof RejectedMutation) {
				hold(null);
				setNotice('Modifica non valida o non autorizzata. Correggi la bozza.');
			} else setNotice('Risposta non ricevuta. Riprova lo stesso salvataggio senza duplicarlo.');
		} finally {
			inFlight.current = false;
			setSaving(false);
		}
		return false;
	}
	return { catalog, error, loading, saving, notice, pending, refresh, save };
}
