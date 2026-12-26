import './plan-actions.css';
import { browserOffline, offlineDraftMessage, useBrowserOffline } from '../../core/browserOffline';
import { usePrivateMoney } from '../../core/finance-privacy';
import { useWebLayout, LayoutSettings, layoutGridAttrs } from '../preferences/WebLayout';
import { LegacyExtras } from './LegacyExtras';
import { useEffect, useState } from 'react';
import { currentMonth } from '../../core/format';
import { useQuery } from '../../core/useQuery';
import { useCommandMutation } from '../../core/useCommandMutation';
import { isPlanView, mutatePlan, type PlanCommand } from './plans-api';
import { PlanEditor, type PlanEditing, type PlanEditorView, availablePlanCategories, kinds } from './PlanEditor';
import { PlanPayments, paymentNeedsAction } from './PlanPayments';
import { Button, Panel, Metric } from '../../ui/primitives';
type EditorSession = {
	value: PlanEditing;
	month: string;
	scope: string;
	revision: number;
	catalogRevision: number;
	draftView: PlanEditorView | null;
};
export default function PlansPage() {
	const offline = useBrowserOffline();
	const money = usePrivateMoney();
	const layout = useWebLayout('plans');
	const [month, setMonth] = useState(currentMonth),
		[editorSession, setEditorSession] = useState<EditorSession | null>(null),
		[scope, setScope] = useState<string | null>(null);
	const { data, loading, error, refresh, denied, failure } = useQuery(
		'/api/v2/finance/plans?' + new URLSearchParams({ month }),
		isPlanView,
	);
	useEffect(() => {
		if (data) setScope(data.clientScope);
	}, [data]);
	// Retain mounted input-bearing drafts on ordinary same-month reads.
	// A payment quote is separate from the retained form and always requires fresh data.
	const transient = failure && ['network', 'timeout', 'server', 'rate-limited'].includes(failure.kind);
	const editor =
		editorSession &&
		!denied &&
		editorSession.month === month &&
		(data
			? data.month === month && data.clientScope === editorSession.scope
			: (loading || transient) && ['create', 'edit', 'rename', 'fund_end', 'pay'].includes(editorSession.value.mode))
			? editorSession.value
			: null;
	const editorView = editorSession && editor ? (data ?? editorSession.draftView) : null;
	const planChanged = !!editorSession && !!data && editorSession.revision !== data.revision;
	const catalogChanged = !!editorSession && !!data && editorSession.catalogRevision !== data.catalogRevision;
	useEffect(() => {
		if (
			editorSession &&
			(denied || editorSession.month !== month || (data && editorSession.scope !== data.clientScope) || (!data && !loading && !transient))
		)
			setEditorSession(null);
	}, [editorSession, denied, month, data, loading, transient]);
	function setEditor(value: PlanEditing | null) {
		if (!value) setEditorSession(null);
		else if (data?.month === month && !denied)
			setEditorSession({
				value,
				month,
				scope: data.clientScope,
				revision: data.revision,
				catalogRevision: data.catalogRevision,
				draftView:
					value.mode === 'create'
						? { month, catalog: data.catalog }
						: ['edit', 'rename', 'fund_end', 'pay'].includes(value.mode)
							? { month, catalog: { groups: [], categories: [] } }
							: null,
			});
	}
	const { ready, saving, pending, notice, noticeTone, run } = useCommandMutation(mutatePlan, refresh, scope, 'plans');
	const blocked = !ready || loading || saving || !!pending || !!error;
	const livePayPlan =
		editor?.mode === 'pay' && data && !loading && !denied && !planChanged && !catalogChanged
			? data.plans.find((p) => p.id === editor.plan.id && p.status === 'active' && !['advance', 'recovery'].includes(p.kind))
			: undefined;
	const availableCents =
		livePayPlan && data
			? Math.max(
					0,
					livePayPlan.fundCents -
						data.payments
							.filter((p) => p.planId === livePayPlan.id && p.status === 'pending' && p.date.slice(0, 7) <= month)
							.reduce((n, p) => n + p.amountCents, 0),
				)
			: null;
	function confirmCatalog(categoryId: string) {
		if (
			blocked ||
			!data ||
			!editorSession ||
			editor?.mode !== 'create' ||
			planChanged ||
			!catalogChanged ||
			!availablePlanCategories(data).some((c) => c.id === categoryId)
		)
			return;
		// Explicit confirmation reviews only the latest catalog. The original
		// plan revision is never silently advanced to authorize a stale write.
		setEditorSession({
			...editorSession,
			catalogRevision: data.catalogRevision,
			draftView: { month, catalog: data.catalog },
		});
	}
	async function save(command?: PlanCommand, fromEditor = false) {
		if (command && browserOffline()) return;
		if (!data) return;
		if (
			fromEditor &&
			(blocked ||
				!editor ||
				!editorSession ||
				planChanged ||
				catalogChanged ||
				data.month !== month ||
				data.clientScope !== editorSession.scope ||
				(command?.type === 'create' && !availablePlanCategories(data).some((c) => c.id === command.categoryId)) ||
				(command?.type === 'pay' && (availableCents === null || command.expectedAvailableCents !== availableCents)))
		)
			return;
		if (
			await run(
				command
					? {
							requestId: crypto.randomUUID(),
							expectedRevision: fromEditor ? editorSession!.revision : data.revision,
							catalogRevision: fromEditor ? editorSession!.catalogRevision : data.catalogRevision,
							command,
						}
					: undefined,
			)
		)
			setEditor(null);
	}
	return (
		<main className="page">
			<header className="page-header">
				<div>
					<p className="eyebrow">Finanza</p>
					<h1>Piani</h1>
				</div>
				<div className="actions">
					<label>
						Mese
						<input
							type="month"
							value={month}
							disabled={saving || !!pending}
							onChange={(e) => {
								if (e.target.value) {
									setMonth(e.target.value);
									setEditor(null);
								}
							}}
						/>
					</label>
					<Button onClick={refresh} aria-busy={loading} disabled={loading || saving}>
						Aggiorna
					</Button>
					<Button variant="primary" onClick={() => setEditor({ mode: 'create' })} disabled={blocked || !data}>
						Nuovo piano
					</Button>
				</div>
			</header>
			{loading && <p role="status">Aggiornamento…</p>}
			{error && <p role="alert">{error}</p>}
			{editor && transient && !data && (
				<p role="status">Bozza conservata. Riprova per verificare i piani e le categorie prima di salvare.</p>
			)}
			{editor && (planChanged || (catalogChanged && editor.mode !== 'create')) && (
				<p role="alert">Dati modificati altrove. Annulla e riapri il piano prima di salvare.</p>
			)}
			{notice && (
				<p role="status" data-state-tone={noticeTone}>
					{notice}
				</p>
			)}
			{offline && !pending && !saving && <p role="status">{offlineDraftMessage}</p>}
			{pending && (
				<>
					{!data && !loading && <p role="status">Aggiorna i piani per verificare la configurazione prima di riprovare il salvataggio.</p>}
					<Button disabled={loading || saving || !data} onClick={() => void save()}>
						Riprova
					</Button>
				</>
			)}
			{editor && editorView && (
				<PlanEditor
					key={`${editor.mode}:${editor.mode === 'create' ? 'new' : editor.plan.id}`}
					editor={editor}
					view={editorView}
					availableCents={availableCents}
					disabled={blocked || !data}
					submitDisabled={planChanged || (catalogChanged && editor.mode !== 'create')}
					freshSaveDisabled={offline}
					catalogChanged={catalogChanged && editor.mode === 'create' && !planChanged}
					onConfirmCatalog={confirmCatalog}
					onSave={(command) => void save(command, true)}
					onCancel={() => setEditor(null)}
				/>
			)}
			{data && (
				<div className="catalog-grid" {...layoutGridAttrs(layout.layout, 'cards')}>
					{data.plans.map((p) => {
						const payments = data.payments.filter((payment) => payment.planId === p.id);
						const paymentActions = {
							blocked: blocked || offline,
							onResume: (payment: (typeof payments)[number]) => void save({ type: 'resume_payment', planId: p.id, paymentId: payment.id }),
							onDelete: (payment: (typeof payments)[number]) => setEditor({ mode: 'delete_payment', plan: p, payment }),
						};
						return (
							<Panel key={p.id} title={p.name}>
								<p className="muted">
									{kinds[p.kind]} · {p.categoryName} ·{' '}
									<span className="plan-state" data-state={p.status}>
										{p.status === 'active'
											? 'Attivo'
											: p.status === 'closed'
												? 'Chiuso'
												: p.status === 'stopped'
													? 'Interrotto'
													: p.status === 'cancelled'
														? 'Annullato'
														: p.status}
									</span>
								</p>
								<div className="metric-grid">
									<Metric label="Quota">{money(p.contributionCents)}</Metric>
									<Metric label="Disponibile">{money(p.fundCents)}</Metric>
								</div>
								<PlanPayments payments={payments.filter(paymentNeedsAction)} {...paymentActions} attention />
								<div className="plan-actions">
									<Button
										variant="primary"
										onClick={() => setEditor({ mode: 'pay', plan: p })}
										disabled={blocked || p.status !== 'active' || ['advance', 'recovery'].includes(p.kind)}
									>
										Registra pagamento
									</Button>
									<Button onClick={() => setEditor({ mode: 'rename', plan: p })} disabled={blocked}>
										Rinomina piano
									</Button>
									<Button
										onClick={() => setEditor({ mode: 'edit', plan: p })}
										disabled={blocked || p.status !== 'active' || ['advance', 'recovery'].includes(p.kind)}
									>
										Modifica quota
									</Button>
									{p.kind === 'fund' && (
										<Button onClick={() => setEditor({ mode: 'fund_end', plan: p })} disabled={blocked || p.status !== 'active'}>
											Fine del fondo
										</Button>
									)}
									<Button onClick={() => setEditor({ mode: 'stop', plan: p })} disabled={blocked || p.status !== 'active'}>
										Interrompi
									</Button>
								</div>
								<PlanPayments payments={payments.filter((payment) => !paymentNeedsAction(payment))} {...paymentActions} />
							</Panel>
						);
					})}
				</div>
			)}
			{data && !data.plans.length && <p className="muted">Nessun piano registrato.</p>}
			<LegacyExtras />
			<LayoutSettings
				model={layout}
				disabled={blocked || !data}
				description="Scegli densità e numero massimo di colonne. Tutti i piani e i relativi pagamenti restano visibili. Il salvataggio vale per questa pagina su tutti i browser."
			/>
		</main>
	);
}
