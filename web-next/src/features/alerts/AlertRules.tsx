import { useFinancePrivate, maskedMoney } from '../../core/finance-privacy';
import { useState } from 'react';
import { useQuery } from '../../core/useQuery';
import { useVersionedMutation } from '../../core/useVersionedMutation';
import { Button, Panel } from '../../ui/primitives';
import { AlertRuleEditor } from './AlertRuleEditor';
import { endpoint, isSettings, mutateAlerts, defaultParams, known, ruleName, types, type Rule, type Command } from './alert-settings-api';

export function AlertRules({ onChanged }: { onChanged: () => void }) {
	const hidden = useFinancePrivate();
	const q = useQuery(endpoint, isSettings);
	const [editor, setEditor] = useState<{ rule: Rule; token: string } | null>(null),
		[deleting, setDeleting] = useState<{ rule: Rule; token: string } | null>(null);
	const { run, saving, uncertain, notice } = useVersionedMutation(mutateAlerts, q.refresh, q.data?.clientScope ?? null);
	const stale = !!editor && !!q.data && editor.token !== q.data.token,
		blocked = q.loading || !!q.error || saving || uncertain || !q.data;
	async function save(command?: Command, token?: string) {
		if (!q.data) return;
		if (await run(token ?? q.data.token, command)) {
			setEditor(null);
			setDeleting(null);
			onChanged();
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
										{String(r.params?.category ?? 'Categoria non associata')} ·{' '}
										{hidden ? maskedMoney : String(r.params?.amount ?? '\u2014') + ' \u20ac'}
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
