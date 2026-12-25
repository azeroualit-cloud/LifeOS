import { usePrivateMoney } from '../../core/finance-privacy';
import { useWebLayout, LayoutSettings, layoutGridAttrs } from '../preferences/WebLayout';
import { LegacyExtras } from './LegacyExtras';
import { useEffect, useState } from 'react';
import { currentMonth } from '../../core/format';
import { useQuery } from '../../core/useQuery';
import { useCommandMutation } from '../../core/useCommandMutation';
import { isPlanView, mutatePlan, type PlanCommand } from './plans-api';
import { PlanEditor, type PlanEditing, kinds } from './PlanEditor';
import { Button, Panel, Metric } from '../../ui/primitives';
export default function PlansPage() {
	const money = usePrivateMoney();
	const layout = useWebLayout('plans');
	const [month, setMonth] = useState(currentMonth),
		[editor, setEditor] = useState<PlanEditing | null>(null),
		[scope, setScope] = useState<string | null>(null);
	const { data, loading, error, refresh } = useQuery('/api/v2/finance/plans?' + new URLSearchParams({ month }), isPlanView);
	useEffect(() => {
		if (data) setScope(data.clientScope);
	}, [data]);
	const { ready, saving, pending, notice, run } = useCommandMutation(mutatePlan, refresh, scope, 'plans');
	const blocked = !ready || loading || saving || !!pending || !!error;
	async function save(command?: PlanCommand) {
		if (!data) return;
		if (
			await run(
				command
					? { requestId: crypto.randomUUID(), expectedRevision: data.revision, catalogRevision: data.catalogRevision, command }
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
					<Button onClick={refresh} disabled={loading || saving}>
						Aggiorna
					</Button>
					<Button variant="primary" onClick={() => setEditor({ mode: 'create' })} disabled={blocked || !data}>
						Nuovo piano
					</Button>
				</div>
			</header>
			{loading && <p role="status">Aggiornamento…</p>}
			{error && <p role="alert">{error}</p>}
			{notice && <p role="status">{notice}</p>}
			{pending && (
				<Button disabled={loading || saving} onClick={() => void save()}>
					Riprova
				</Button>
			)}
			{editor && data && (
				<PlanEditor
					key={`${editor.mode}:${editor.mode === 'create' ? 'new' : editor.plan.id}`}
					editor={editor}
					view={data}
					disabled={blocked}
					onSave={(command) => void save(command)}
					onCancel={() => setEditor(null)}
				/>
			)}
			{data && (
				<div className="catalog-grid" {...layoutGridAttrs(layout.layout, 'cards')}>
					{data.plans.map((p) => (
						<Panel key={p.id} title={p.name}>
							<p className="muted">
								{kinds[p.kind]} · {p.categoryName} ·{' '}
								{p.status === 'active'
									? 'Attivo'
									: p.status === 'closed'
										? 'Chiuso'
										: p.status === 'stopped'
											? 'Interrotto'
											: p.status === 'cancelled'
												? 'Annullato'
												: p.status}
							</p>
							<div className="metric-grid">
								<Metric label="Quota">{money(p.contributionCents)}</Metric>
								<Metric label="Disponibile">{money(p.fundCents)}</Metric>
							</div>
							<div className="actions">
								<Button onClick={() => setEditor({ mode: 'rename', plan: p })} disabled={blocked}>
									Rinomina piano
								</Button>
								<Button
									onClick={() => setEditor({ mode: 'edit', plan: p })}
									disabled={blocked || p.status !== 'active' || ['advance', 'recovery'].includes(p.kind)}
								>
									Modifica quota
								</Button>
								<Button
									onClick={() => setEditor({ mode: 'pay', plan: p })}
									disabled={blocked || p.status !== 'active' || ['advance', 'recovery'].includes(p.kind)}
								>
									Registra pagamento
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
							{data.payments
								.filter((payment) => payment.planId === p.id)
								.map((payment) => (
									<div key={payment.id} className="category-row">
										<div>
											<strong>{payment.status === 'posted' ? 'Pagamento registrato' : 'Pagamento da verificare'}</strong>
											<p className="muted">
												{payment.date} · {money(payment.amountCents)}
											</p>
										</div>
										{['pending', 'deleting'].includes(payment.status) && (
											<Button
												variant="primary"
												disabled={blocked}
												onClick={() => void save({ type: 'resume_payment', planId: p.id, paymentId: payment.id })}
											>
												{payment.status === 'deleting' ? 'Completa eliminazione' : 'Completa registrazione'}
											</Button>
										)}
										<Button
											disabled={blocked || payment.status !== 'posted'}
											onClick={() => setEditor({ mode: 'delete_payment', plan: p, payment })}
										>
											Elimina pagamento
										</Button>
									</div>
								))}
						</Panel>
					))}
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
