import { useRef, useState } from 'react';
import { RejectedMutation } from './transport';
// One in-flight command per form. Retry after an ambiguous response reuses the
// exact request object; definitive rejection allows the draft to be corrected.
export function useCommandMutation<Request, Reply extends { status: string }>(
	mutate: (request: Request) => Promise<Reply>,
	refresh: () => void | Promise<void>,
) {
	const [saving, setSaving] = useState(false),
		[notice, setNotice] = useState(''),
		[pending, setPending] = useState<Request | null>(null);
	const inFlight = useRef(false),
		pendingRef = useRef<Request | null>(null);
	function hold(req: Request | null) {
		pendingRef.current = req;
		setPending(req);
	}
	async function run(next?: Request) {
		if (inFlight.current) return false;
		const request = pendingRef.current ?? next;
		if (!request) return false;
		inFlight.current = true;
		hold(request);
		setSaving(true);
		setNotice('');
		try {
			const reply = await mutate(request);
			if (reply.status === 'applied') {
				hold(null);
				setNotice('Modifica salvata.');
				await refresh();
				return true;
			}
			hold(null);
			if (reply.status === 'stale') {
				setNotice('Dati aggiornati altrove. Bozza conservata: verifica prima di salvare nuovamente.');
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
	return { saving, notice, pending, run };
}
