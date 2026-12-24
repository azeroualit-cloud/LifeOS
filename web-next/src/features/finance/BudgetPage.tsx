import { BudgetSettings } from './BudgetSettings';
import { useState } from 'react';
import { currentMonth, money } from '../../core/format';
import { useQuery } from '../../core/useQuery';
import { isBudget, type BudgetRow } from './budget-types';
import { Button, Panel } from '../../ui/primitives';
import { Odometer } from '../../ui/Odometer';
function Metric({ id, title, cents }: { id: string; title: string; cents: number | null }) {
	return (
		<div className="metric">
			<span className="muted">{title}</span>
			<strong className="metric-value" data-budget-value={id}>
				{cents === null ? '—' : <Odometer text={money(cents)} />}
			</strong>
		</div>
	);
}
export default function BudgetPage() {
	const [month, setMonth] = useState(currentMonth),
		{ data, loading, error, refresh } = useQuery('/api/v2/finance/budget?' + new URLSearchParams({ month }), isBudget);
	const rowName = (r: BudgetRow) =>
		r.name ??
		data?.catalog.categories.find((c) => c.id === r.categoryId)?.name ??
		{ extra: 'Accantonamenti e straordinarie', advance: 'Anticipo netto', recovery: 'Recupero' }[r.kind] ??
		'Voce';
	return (
		<main className="page">
			<header className="page-header">
				<div>
					<p className="eyebrow">Finanza</p>
					<h1>Budget</h1>
				</div>
				<div className="actions">
					<label>
						Mese
						<input
							type="month"
							value={month}
							onChange={(e) => {
								if (e.target.value) setMonth(e.target.value);
							}}
						/>
					</label>
					<Button onClick={refresh} disabled={loading}>
						Aggiorna
					</Button>
				</div>
			</header>
			{loading && <p role="status">Aggiornamento…</p>}
			{error && <p role="alert">{error}</p>}
			{data && (
				<>
					<section className="budget-hero" aria-labelledby="budget-residual">
						<div className="panel">
							<h2 id="budget-residual">Budget residuo</h2>
							<strong className="budget-number" data-budget-value="remaining">
								{data.remainingCents === null ? '—' : <Odometer text={money(data.remainingCents)} />}
							</strong>
							{data.salaryCents === null ? (
								<p role="status">Reddito non disponibile</p>
							) : !data.complete ? (
								<p role="status">Budget incompleto: controlla le fonti e le categorie.</p>
							) : (
								<p className="muted">Dopo impegni e spese del mese.</p>
							)}
						</div>
						<div className="panel metric-grid">
							<Metric id="salary" title="Reddito medio effettivo" cents={data.salaryCents} />
							<Metric id="committed" title="Impegnato" cents={data.committedCents} />
							<Metric id="spent" title="Speso" cents={data.spentCents} />
							<small>
								{data.salaryWindow.months}/{data.salaryWindow.requested} mesi osservati, tredicesima e quattordicesima comprese se
								registrate.
							</small>
						</div>
					</section>
					<div className="budget-detail-grid">
						<Panel title="Impegni del mese">
							<ul className="movement-list">
								{data.breakdown
									.filter((r) => r.cents !== 0)
									.map((r, i) => (
										<li key={`${r.kind}:${r.categoryId ?? r.planId ?? r.row ?? i}`}>
											<span>{rowName(r)}</span>
											<strong className="number">{money(r.cents)}</strong>
										</li>
									))}
							</ul>
							{data.unknownCount > 0 && <p role="status">{data.unknownCount} movimenti da classificare.</p>}
						</Panel>
						<Panel title="Piani">
							<ul className="movement-list">
								{data.planView.plans.map((p) => (
									<li key={p.id}>
										<div>
											<strong>{p.name}</strong>
											<p className="muted">
												Quota {money(p.contributionCents)}
												{p.utilityCostFund ? ' · Costo utenza separato' : ''}
											</p>
										</div>
										<strong className="number">{money(p.fundCents)}</strong>
									</li>
								))}
							</ul>
							{!data.planView.plans.length && <p className="muted">Nessun piano registrato.</p>}
						</Panel>
					</div>
				</>
			)}
			<BudgetSettings onChanged={refresh} />
		</main>
	);
}
