import { useCallback, useEffect, useRef, useState } from 'react';
import { useAppAccessLease } from '../../core/appAccessLease';
import { catalogAccess, readScoped, scopedReady, writeScoped } from '../../core/scopedTransport';
import { useCommandMutation } from '../../core/useCommandMutation';
import { isCatalog, isReceipt, type Catalog, type Command, type Mutation } from './catalog-types';
const allowed = (scope: string) => scopedReady(catalogAccess, scope);
const mutate = (request: Mutation, scope: string) => writeScoped(catalogAccess, request, isReceipt, scope);

export function useCatalog() {
	const { gate, snapshot } = useAppAccessLease();
	const [stored, setCatalog] = useState<Catalog | null>(null),
		[error, setError] = useState(''),
		[loading, setLoading] = useState(true);
	const reader = useRef<AbortController | null>(null);
	const read = useCallback(async (recovery = false) => {
		reader.current?.abort();
		const abort = new AbortController();
		reader.current = abort;
		setLoading(true);
		setError('');
		try {
			const result = await readScoped(catalogAccess, isCatalog, recovery, abort.signal);
			if (abort.signal.aborted) return;
			if (result.kind === 'authorized') setCatalog(result.value);
			else if (result.kind === 'denied' || result.invalidProof) {
				setCatalog(null);
				setError(result.kind === 'denied' ? 'Catalogo non autorizzato.' : 'Impossibile verificare il catalogo.');
			} else if (result.kind !== 'stale')
				setError(result.timedOut ? 'Tempo di attesa esaurito. Riprova.' : 'Catalogo non disponibile. I dati precedenti sono conservati.');
		} finally {
			if (!abort.signal.aborted) setLoading(false);
		}
	}, []);
	const refresh = () => read(true);
	const refreshAfterSave = () => read(false);
	useEffect(() => {
		void read();
		return () => reader.current?.abort();
	}, [read]);
	const denied = gate.resourceStatus(catalogAccess.family) === 'denied';
	useEffect(() => {
		if (denied) setCatalog(null);
	}, [denied]);
	const catalog = !denied && snapshot.scope === stored?.clientScope ? stored : null;
	const scope = catalog && gate.resourceStatus(catalogAccess.family) === 'authorized' ? catalog.clientScope : null;
	const { ready, saving, notice, noticeTone, pending, run } = useCommandMutation(mutate, refreshAfterSave, scope, 'catalog', allowed);
	async function save(command?: Command): Promise<boolean> {
		if (!catalog || loading || error || !scope || !allowed(scope)) return false;
		const epoch = gate.snapshot().epoch;
		const applied = await run(command ? { requestId: crypto.randomUUID(), expectedRevision: catalog.revision, command } : undefined);
		return applied && gate.snapshot().epoch === epoch && gate.snapshot().scope === scope;
	}
	return {
		catalog,
		error: denied ? 'Catalogo non autorizzato.' : error,
		denied,
		loading,
		saving,
		notice: denied ? '' : notice,
		noticeTone: denied ? 'neutral' : noticeTone,
		pending: denied ? null : pending,
		refresh,
		save,
		ready,
	};
}
