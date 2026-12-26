import { useFinancePrivate, maskedMoney } from '../../core/finance-privacy';
import { useEffect, useRef, useState } from 'react';
import { useQuery } from '../../core/useQuery';
import { useVersionedMutation } from '../../core/useVersionedMutation';
import { Button, Panel } from '../../ui/primitives';
import { AlertRuleEditor } from './AlertRuleEditor';
import { endpoint, isSettings, mutateAlerts, defaultParams, known, ruleName, types, type Rule, type Command } from './alert-settings-api';

export function AlertRules({
	scope,
	reportBlocked,
	reportMonth,
	onChanged,
}: {
	scope: string;
	reportBlocked: boolean;
	reportMonth: string | null;
	onChanged: () => void;
}) {
	const hidden = useFinancePrivate();
	const latestReportRefresh = useRef(onChanged);
	latestReportRefresh.current = onChanged;
	const q = useQuery(endpoint, isSettings);
	const settings = q.data?.clientScope === scope ? q.data : null;
	const [editor, setEditor] = useState<{ rule: Rule; token: string } | null>(null),
		[deleting, setDeleting] = useState<{ rule: Rule; token: string } | null>(null);
	const { run, saving, uncertain, notice, noticeTone } = useVersionedMutation(mutateAlerts, q.refresh, settings?.clientScope ?? null);
	const stale = !!editor && !!settings && editor.token !== settings.token,
		retryBlocked = reportBlocked || q.loading || !!q.error || saving || !settings,
		blocked = retryBlocked || uncertain;
	// Preserve ordinary month-navigation revalidation when no rule draft or
	// unresolved receipt owns the current settings read. Never remount an
	// active form or replace its exact token because the report month changes.
	const previousMonth = useRef(reportMonth);
	useEffect(() => {
		if (!reportMonth || previousMonth.current === reportMonth) return;
		previousMonth.current = reportMonth;
		if (!editor && !deleting && !saving && !uncertain) q.refresh();
	}, [reportMonth, editor, deleting, saving, uncertain, q]);
	async function save(command?: Command, token?: string) {
		if (!settings || retryBlocked || (command && blocked)) return;
		if (await run(token ?? settings.token, command)) {
			setEditor(null);
			setDeleting(null);
			latestReportRefresh.current();
		}
	}

	function edit(rule?: Rule) {
		if (!settings) return;
		const type = 'categoryOver';
		setEditor({
			token: settings.token,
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
			{reportBlocked && <p role="status">Riepilogo non disponibile o in aggiornamento. Le regole restano in attesa di verifica.</p>}
			{q.loading && <p role="status">Aggiornamento regole.</p>}
			{q.error && (
				<>
					<p role="alert">{q.error}</p>
					<Button onClick={q.refresh}>Riprova regole</Button>
				</>
			)}
			{notice && <p role="status" data-state-tone={noticeTone}>{notice}</p>}
			{uncertain && (
				<Button disabled={retryBlocked} onClick={() => void save()}>
					Riprova salvataggio regola
				</Button>
			)}
			{settings && !editor && !deleting && (
				<>
					<div className="alert-rule-actions">
						<Button variant="primary" disabled={blocked} onClick={() => edit()}>
							Nuova regola
						</Button>
						<Button disabled={blocked} onClick={() => void save({ type: 'weekly', enabled: settings!.weekly.enabled !== true })}>
							{settings.weekly.enabled === true ? 'Disattiva riepilogo settimanale' : 'Attiva riepilogo settimanale'}
						</Button>
					</div>
					{settings.rules.length === 0 && <p>Nessuna regola registrata.</p>}
					<div className="operational-list operational-list--alerts">
						<div className="operational-list__rows">
							{settings.rules.map((r) => (
								<div className="category-row operational-row" key={r.id}>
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
											onClick={() => setDeleting({ rule: r, token: settings!.token })}
										>
											Elimina
										</Button>
									</div>
								</div>
							))}
						</div>
					</div>
				</>
			)}
			{editor && stale && <p role="alert">La configurazione è cambiata. Annulla e riapri la regola per evitare sovrascritture.</p>}
			{editor && settings && (
				<AlertRuleEditor
					key={editor.rule.id}
					initial={editor.rule}
					categories={settings.catalog.categories}
					disabled={blocked || stale}
					cancelDisabled={saving || uncertain}
					onCancel={() => setEditor(null)}
					onSave={(rule) => void save({ type: 'upsert', rule }, editor.token)}
				/>
			)}
			{deleting && (
				<div className="actions">
					<p>Eliminare {ruleName(deleting.rule)}? Il registro storico rimane.</p>
					{deleting.token !== settings?.token && <p role="alert">Configurazione cambiata. Annulla e riprova dopo la rilettura.</p>}
					<Button disabled={saving || uncertain} onClick={() => setDeleting(null)}>
						Annulla
					</Button>
					<Button
						disabled={blocked || deleting.token !== settings?.token}
						onClick={() => void save({ type: 'delete', id: deleting.rule.id }, deleting.token)}
					>
						Conferma eliminazione
					</Button>
				</div>
			)}
		</Panel>
	);
}
