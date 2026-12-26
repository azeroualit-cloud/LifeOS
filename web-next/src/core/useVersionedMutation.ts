import { useRef, useState } from 'react';
import { RejectedMutation } from './transport';
type Pending<C> = { token: string; command: C; scope: string };
type MutationFeedback = { notice: string; noticeTone: 'positive' | 'attention' | 'negative' | undefined };
// Configuration commands may contain private reminder text. Keep unresolved
// payloads only in memory. A reload requires a fresh authoritative read.
export function useVersionedMutation<C>(
	mutate: (token: string, command: C, scope: string) => Promise<{ status: string }>,
	refresh: () => void,
	scope: string | null,
) {
	const pending = useRef<Pending<C> | null>(null),
		busy = useRef(false);
	const [saving, setSaving] = useState(false),
		[uncertain, setUncertain] = useState(false),
		[feedback, setFeedback] = useState<MutationFeedback>({ notice: '', noticeTone: undefined });
	async function run(token?: string, command?: C) {
		if (busy.current || !scope) return false;
		if (!pending.current && token && command) pending.current = { token, command, scope };
		const p = pending.current;
		if (!p) return false;
		if (p.scope !== scope) {
			setFeedback({ notice: 'Sessione cambiata. Nessun invio.', noticeTone: 'attention' });
			return false;
		}
		busy.current = true;
		setSaving(true);
		setFeedback({ notice: '', noticeTone: undefined });
		try {
			const r = await mutate(p.token, p.command, p.scope);
			pending.current = null;
			setUncertain(false);
			if (r.status === 'applied') {
				setFeedback({ notice: 'Configurazione salvata.', noticeTone: 'positive' });
				refresh();
				return true;
			}
			setFeedback({ notice: 'Configurazione modificata altrove. Bozza conservata.', noticeTone: 'attention' });
			refresh();
		} catch (e) {
			if (e instanceof RejectedMutation) {
				pending.current = null;
				setUncertain(false);
				setFeedback({ notice: 'Regola non valida. Controlla i campi.', noticeTone: 'negative' });
			} else {
				setUncertain(true);
				setFeedback({ notice: 'Risposta non confermata. Riprova lo stesso salvataggio.', noticeTone: 'attention' });
			}
		} finally {
			busy.current = false;
			setSaving(false);
		}
		return false;
	}
	return { run, saving, uncertain, ...feedback };
}
