import { useRef, useState } from 'react';
import { RejectedMutation } from './transport';
type Pending<C> = { token: string; command: C; scope: string };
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
		[notice, setNotice] = useState('');
	async function run(token?: string, command?: C) {
		if (busy.current || !scope) return false;
		if (!pending.current && token && command) pending.current = { token, command, scope };
		const p = pending.current;
		if (!p) return false;
		if (p.scope !== scope) {
			setNotice('Sessione cambiata. Nessun invio.');
			return false;
		}
		busy.current = true;
		setSaving(true);
		setNotice('');
		try {
			const r = await mutate(p.token, p.command, p.scope);
			pending.current = null;
			setUncertain(false);
			if (r.status === 'applied') {
				setNotice('Configurazione salvata.');
				refresh();
				return true;
			}
			setNotice('Configurazione modificata altrove. Bozza conservata.');
			refresh();
		} catch (e) {
			if (e instanceof RejectedMutation) {
				pending.current = null;
				setUncertain(false);
				setNotice('Regola non valida. Controlla i campi.');
			} else {
				setUncertain(true);
				setNotice('Risposta non confermata. Riprova lo stesso salvataggio.');
			}
		} finally {
			busy.current = false;
			setSaving(false);
		}
		return false;
	}
	return { run, saving, uncertain, notice };
}
