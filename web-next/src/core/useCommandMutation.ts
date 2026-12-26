import { useEffect, useRef, useState } from 'react';
import { RejectedMutation } from './transport';
import { commandJournal } from './commandJournal';
export const journalKey = (scope: string, kind: string) => `lifeos:v2:${scope}:${kind}`;
type RequestBase = { requestId: string };
export type CommandNoticeTone = 'neutral' | 'positive' | 'negative' | 'attention';
function restore<Request extends RequestBase>(raw: string | null, scope: string): Request | null {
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
	allowScope?: (scope: string) => boolean,
) {
	const key = scope ? journalKey(scope, kind) : null;
	const [saving, setSaving] = useState(false),
		[feedback, setFeedback] = useState<{ notice: string; noticeTone: CommandNoticeTone }>({ notice: '', noticeTone: 'neutral' }),
		[pending, setPending] = useState<Request | null>(null),
		[loadedKey, setLoadedKey] = useState<string | null>(null);
	const setNotice = (notice: string, noticeTone: CommandNoticeTone) => setFeedback({ notice, noticeTone });
	const inFlight = useRef(false),
		pendingRef = useRef<Request | null>(null),
		activeKey = useRef<string | null>(null);
	useEffect(() => {
		activeKey.current = key;
		pendingRef.current = null;
		setPending(null);
		setLoadedKey(null);
		setSaving(false);
		if (!key || !scope || (allowScope && !allowScope(scope))) return;
		try {
			const saved = restore<Request>(commandJournal(scope, kind, key).read(), scope);
			pendingRef.current = saved;
			setPending(saved);
			if (saved) setNotice('Salvataggio da verificare. Riprova lo stesso comando.', 'attention');
			setLoadedKey(key);
		} catch {
			setNotice('Registro locale dei salvataggi non disponibile. Nessun nuovo invio.', 'negative');
		}
		return () => {
			activeKey.current = null;
		};
	}, [key, scope, kind, allowScope]);
	const ready = !!key && loadedKey === key;
	async function run(next?: Request) {
		if (!ready || !key || !scope || inFlight.current || (allowScope && !allowScope(scope))) return false;
		inFlight.current = true;
		setSaving(true);
		try {
			const journal = commandJournal(scope, kind, key);
			return await journal.exclusive(async () => {
				if (activeKey.current !== key || (allowScope && !allowScope(scope))) return false;
				const displayed = pendingRef.current;
				let saved: Request | null, raw: string;
				try {
					saved = restore<Request>(journal.read(), scope);
					if (saved && (!displayed || JSON.stringify(saved) !== JSON.stringify(displayed))) {
						pendingRef.current = saved;
						setPending(saved);
						setNotice('Salvataggio aperto in un’altra scheda. Verifica e riprova lo stesso comando.', 'attention');
						return false;
					}
					const request = saved ?? displayed ?? next;
					if (!request || (allowScope && !allowScope(scope))) return false;
					raw = journal.save(request);
					pendingRef.current = request;
					setPending(request);
					setNotice('', 'neutral');
					function clear() {
						try {
							journal.clear(raw);
						} catch {
							/* same exact receipt remains safe to retry */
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
								setNotice('Modifica salvata.', 'positive');
								await refresh();
							}
							return true;
						}
						clear();
						if (activeKey.current !== key) return false;
						if (reply.status === 'stale') {
							setNotice('Dati aggiornati altrove. Bozza conservata: verifica prima di salvare nuovamente.', 'attention');
							await refresh();
						} else setNotice('Modifica non accettata. Nessun aggiornamento confermato.', 'negative');
					} catch (e) {
						if (e instanceof RejectedMutation && !(kind === 'create' && (e.status === 401 || e.status === 403))) {
							clear();
							if (activeKey.current === key) setNotice('Modifica non valida o non autorizzata. Correggi la bozza.', 'negative');
						} else if (activeKey.current === key)
							setNotice('Risposta non ricevuta. Riprova lo stesso salvataggio senza duplicarlo.', 'attention');
					}
				} catch {
					if (activeKey.current === key) setNotice('Impossibile conservare il salvataggio. Nessun invio eseguito.', 'negative');
				}
				return false;
			});
		} catch {
			if (activeKey.current === key) setNotice('Registro locale non disponibile. Nessun invio eseguito.', 'negative');
			return false;
		} finally {
			inFlight.current = false;
			if (activeKey.current === key) setSaving(false);
		}
	}
	return { ready, saving, ...feedback, pending: ready ? pending : null, run };
}
