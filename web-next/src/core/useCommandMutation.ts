import { useEffect, useRef, useState } from 'react';
import { RejectedMutation } from './transport';
export const journalKey = (scope: string, kind: string) => `lifeos:v2:${scope}:${kind}`;
type RequestBase = { requestId: string };
function restore<Request extends RequestBase>(key: string, scope: string): Request | null {
	const raw = sessionStorage.getItem(key);
	if (!raw) return null;
	const item: unknown = JSON.parse(raw);
	if (!item || typeof item !== 'object') throw Error('Invalid command journal');
	const v = item as Record<string, unknown>;
	if (
		v.version !== 1 ||
		v.scope !== scope ||
		!v.request ||
		typeof v.request !== 'object' ||
		typeof (v.request as Record<string, unknown>).requestId !== 'string'
	)
		throw Error('Invalid command journal');
	return v.request as Request;
}
// Journal is scoped to the verified authenticated principal and origin. Nothing
// auto-replays: a user retries an exact saved command, including after reload.
export function useCommandMutation<Request extends RequestBase, Reply extends { status: string }>(
	mutate: (request: Request, scope: string) => Promise<Reply>,
	refresh: () => void | Promise<void>,
	scope: string | null,
	kind: string,
) {
	const key = scope ? journalKey(scope, kind) : null;
	const [saving, setSaving] = useState(false),
		[notice, setNotice] = useState(''),
		[pending, setPending] = useState<Request | null>(null),
		[loadedKey, setLoadedKey] = useState<string | null>(null);
	const inFlight = useRef(false),
		pendingRef = useRef<Request | null>(null),
		activeKey = useRef<string | null>(null);
	useEffect(() => {
		activeKey.current = key;
		pendingRef.current = null;
		setPending(null);
		setLoadedKey(null);
		setSaving(false);
		if (!key || !scope) return;
		try {
			const saved = restore<Request>(key, scope);
			pendingRef.current = saved;
			setPending(saved);
			if (saved) setNotice('Salvataggio da verificare. Riprova lo stesso comando.');
			setLoadedKey(key);
		} catch {
			setNotice('Registro locale dei salvataggi non disponibile. Nessun nuovo invio.');
		}
		return () => {
			activeKey.current = null;
		};
	}, [key, scope]);
	const ready = !!key && loadedKey === key;
	async function run(next?: Request) {
		if (!ready || !key || !scope || inFlight.current) return false;
		const attemptKey = key;
		const request = pendingRef.current ?? next;
		if (!request) return false;
		try {
			sessionStorage.setItem(key, JSON.stringify({ version: 1, scope, request }));
		} catch {
			setNotice('Impossibile conservare il salvataggio. Nessun invio eseguito.');
			return false;
		}
		inFlight.current = true;
		pendingRef.current = request;
		setPending(request);
		setSaving(true);
		setNotice('');
		function clear() {
			try {
				sessionStorage.removeItem(attemptKey);
			} catch {
				/* prior receipt is safe to retry */
			}
			if (activeKey.current === key) {
				pendingRef.current = null;
				setPending(null);
			}
		}
		try {
			const reply = await mutate(request, scope);
			if (reply.status === 'applied') {
				clear();
				if (activeKey.current === key) {
					setNotice('Modifica salvata.');
					await refresh();
				}
				return true;
			}
			clear();
			if (activeKey.current !== key) return false;
			if (reply.status === 'stale') {
				setNotice('Dati aggiornati altrove. Bozza conservata: verifica prima di salvare nuovamente.');
				await refresh();
			} else setNotice('Modifica non accettata. Nessun aggiornamento confermato.');
		} catch (e) {
			if (e instanceof RejectedMutation) {
				clear();
				if (activeKey.current === key) setNotice('Modifica non valida o non autorizzata. Correggi la bozza.');
			} else if (activeKey.current === key) setNotice('Risposta non ricevuta. Riprova lo stesso salvataggio senza duplicarlo.');
		} finally {
			inFlight.current = false;
			if (activeKey.current === key) setSaving(false);
		}
		return false;
	}
	return { ready, saving, notice, pending: ready ? pending : null, run };
}
