import { useRef, useState } from 'react';
import { useQuery } from '../../core/useQuery';
import { RejectedMutation } from '../../core/transport';
import { Button, Panel } from '../../ui/primitives';
import { AlertRuleEditor } from './AlertRuleEditor';
import { endpoint, isSettings, mutateAlerts, defaultParams, known, ruleName, types, type Rule, type Command } from './alert-settings-api';

export function AlertRules({ onChanged }: { onChanged: () => void }) {
	const q = useQuery(endpoint, isSettings);
	const [editor, setEditor] = useState<{ rule: Rule; token: string } | null>(null),
		[deleting, setDeleting] = useState<{ rule: Rule; token: string } | null>(null),
		[notice, setNotice] = useState(''),
		[saving, setSaving] = useState(false),
		[uncertain, setUncertain] = useState(false);
	const pending = useRef<{ token: string; command: Command; scope: string } | null>(null),
		busy = useRef(false);
	const stale = !!editor && !!q.data && editor.token !== q.data.token,
		blocked = q.loading || !!q.error || saving || uncertain || !q.data;
	async function save(command?: Command, token?: string) {
		if (busy.current || !q.data) return;
		if (!pending.current && command) pending.current = { token: token ?? q.data.token, command, scope: q.data.clientScope };
		const p = pending.current;
		if (!p) return;
		if (p.scope !== q.data.clientScope) {
			setNotice('Sessione cambiata. Nessun invio.');
			return;
		}
		busy.current = true;
		setSaving(true);
		setNotice('');
		try {
			const r = await mutateAlerts(p.token, p.command, p.scope);
			pending.current = null;
			setUncertain(false);
			if (r.status === 'applied') {
				setNotice('Configurazione salvata.');
				setEditor(null);
				setDeleting(null);
				q.refresh();
				onChanged();
			} else {
				setNotice('Configurazione modificata altrove. Bozza conservata.');
				q.refresh();
			}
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
	}
	function edit(rule?: Rule) {
		if (!q.data) return;
		const type = 'categoryOver';
		setEditor({
			token: q.data.token,
			rule: rule ?? {
				id: crypto.randomUUID(),
				name: '',
				type,
				enabled: false,
				time: '19:00',
				delivery: 'sound',
				params: defaultParams(type),
			},
		});
	}
	return (
		<Panel title="Regole esistenti">
			<p className="muted">Configurazione condivisa. Questa anteprima non invia notifiche.</p>
			{q.loading && <p role="status">Aggiornamento regole.</p>}
			{q.error && (
				<>
					<p role="alert">{q.error}</p>
					<Button onClick={q.refresh}>Riprova regole</Button>
				</>
			)}
			{notice && <p role="status">{notice}</p>}
			{uncertain && (
				<Button disabled={saving} onClick={() => void save()}>
					Riprova salvataggio regola
				</Button>
			)}
			{q.data && !editor && !deleting && (
				<>
					<div className="actions">
						<Button variant="primary" disabled={blocked} onClick={() => edit()}>
							Nuova regola
						</Button>
						<Button disabled={blocked} onClick={() => void save({ type: 'weekly', enabled: q.data!.weekly.enabled !== true })}>
							{q.data.weekly.enabled === true ? 'Disattiva riepilogo settimanale' : 'Attiva riepilogo settimanale'}
						</Button>
					</div>
					{q.data.rules.length === 0 && <p>Nessuna regola registrata.</p>}
					{q.data.rules.map((r) => (
						<div className="category-row" key={r.id}>
							<div>
								<strong>{ruleName(r)}</strong>
								<p className="muted">
									{known(r) ? types[r.type!]?.label : 'Tipo non gestito'} ·{' '}
									{r.enabled === true ? 'Attiva' : r.enabled === false ? 'Disattiva' : 'Stato non disponibile'}
								</p>
								{r.type === 'categoryOver' && (
									<small>
										{String(r.params?.category ?? 'Categoria non associata')} · {String(r.params?.amount ?? '—')} €
									</small>
								)}
							</div>
							<div className="actions">
								{known(r) && (
									<>
										<Button disabled={blocked} aria-label={'Modifica ' + ruleName(r)} onClick={() => edit(r)}>
											Modifica
										</Button>
										<Button
											disabled={blocked}
											aria-label={(r.enabled ? 'Disattiva ' : 'Attiva ') + ruleName(r)}
											onClick={() => void save({ type: 'toggle', id: r.id, enabled: !r.enabled })}
										>
											{r.enabled ? 'Disattiva' : 'Attiva'}
										</Button>
									</>
								)}
								<Button
									disabled={blocked}
									aria-label={'Elimina ' + ruleName(r)}
									onClick={() => setDeleting({ rule: r, token: q.data!.token })}
								>
									Elimina
								</Button>
							</div>
						</div>
					))}
				</>
			)}
			{editor && stale && <p role="alert">La configurazione è cambiata. Annulla e riapri la regola per evitare sovrascritture.</p>}
			{editor && q.data && (
				<AlertRuleEditor
					key={editor.rule.id}
					initial={editor.rule}
					categories={q.data.catalog.categories}
					disabled={blocked || stale}
					cancelDisabled={saving || uncertain}
					onCancel={() => setEditor(null)}
					onSave={(rule) => void save({ type: 'upsert', rule }, editor.token)}
				/>
			)}
			{deleting && (
				<div className="actions">
					<p>Eliminare {ruleName(deleting.rule)}? Il registro storico rimane.</p>
					{deleting.token !== q.data?.token && <p role="alert">Configurazione cambiata. Annulla e riprova dopo la rilettura.</p>}
					<Button disabled={saving || uncertain} onClick={() => setDeleting(null)}>
						Annulla
					</Button>
					<Button
						disabled={blocked || deleting.token !== q.data?.token}
						onClick={() => void save({ type: 'delete', id: deleting.rule.id }, deleting.token)}
					>
						Conferma eliminazione
					</Button>
				</div>
			)}
		</Panel>
	);
}
