import { MonthFilter } from '../../ui/MonthFilter';
import { useRoutePeriod } from '../../core/routePeriod';
import { usePrivateMoney, useFinancePrivate } from '../../core/finance-privacy';
import { useWebLayout, LayoutSettings, LayoutSequence, LayoutGrid, layoutGridAttrs } from '../preferences/WebLayout';
import { BudgetSettings } from './BudgetSettings';
import { useQuery } from '../../core/useQuery';
import { isBudget, type BudgetRow } from './budget-types';
import { Button, Panel, Metric } from '../../ui/primitives';
import { ColdLoadingSkeleton, SkeletonMetric, SkeletonPanel, SkeletonRows } from '../../ui/ColdLoadingSkeleton';
import { Odometer } from '../../ui/Odometer';
import { signedValueTone } from '../../ui/value-tone';
export default function BudgetPage() {
	const money = usePrivateMoney();
	const hidden = useFinancePrivate();
	const view = useWebLayout('budget');
	const [month, setMonth] = useRoutePeriod('budget'),
		{ data, loading, error, refresh, denied } = useQuery('/api/v2/finance/budget?' + new URLSearchParams({ month }), isBudget);
	const rowName = (r: BudgetRow) =>
		r.name ??
		data?.catalog.categories.find((c) => c.id === r.categoryId)?.name ??
		{ extra: 'Accantonamenti e straordinarie', advance: 'Anticipo netto', recovery: 'Recupero' }[r.kind] ??
		'Voce';
	return (
		<main className="page" data-web-density={view.layout.density}>
			<header className="page-header">
				<div>
					<p className="eyebrow">Finanza</p>
					<h1>Budget</h1>
				</div>
				<div className="actions">
					<MonthFilter month={month} onMonthChange={setMonth} />
					<Button onClick={refresh} aria-busy={loading} disabled={loading}>
						Aggiorna
					</Button>
				</div>
			</header>
			{loading && <p role="status">Aggiornamento…</p>}
			{error && <p role="alert">{error}</p>}
			{loading && !data && !error && (
				<ColdLoadingSkeleton route="budget">
					<div className="cold-skeleton-grid" data-layout-profile="budget-detail">
						<SkeletonPanel>
							<SkeletonMetric />
						</SkeletonPanel>
						<SkeletonPanel>
							<LayoutGrid
								layout={view.layout}
								group="metrics"
								profile="budget-metric"
								className="cold-skeleton-grid"
								render={() => <SkeletonMetric />}
							/>
						</SkeletonPanel>
					</div>
					<LayoutGrid
						layout={view.layout}
						group="details"
						profile="budget-detail"
						className="cold-skeleton-grid"
						render={() => (
							<SkeletonPanel>
								<SkeletonRows />
							</SkeletonPanel>
						)}
					/>
				</ColdLoadingSkeleton>
			)}
			{data && (
				<>
					<section className="budget-hero" aria-labelledby="budget-residual">
						<div className="panel">
							<h2 id="budget-residual">Budget residuo</h2>
							<strong
								className="budget-number"
								data-budget-value="remaining"
								data-value-tone={signedValueTone(data.remainingCents, data.complete, hidden)}
							>
								{data.remainingCents === null ? '—' : <Odometer text={money(data.remainingCents)} />}
							</strong>
							{data.salaryCents === null ? (
								<p role="status">Reddito non disponibile</p>
							) : !data.complete ? (
								<p role="status" data-state-tone="attention">
									Budget incompleto: controlla le fonti e le categorie.
								</p>
							) : (
								<p className="muted">Dopo impegni e spese del mese.</p>
							)}
						</div>
						<div className="panel metric-grid" {...layoutGridAttrs(view.layout, 'metrics', 'budget-metric')}>
							<LayoutSequence
								layout={view.layout}
								group="metrics"
								render={(id) =>
									id === 'salary' ? (
										<Metric label="Reddito medio effettivo" valueProps={{ 'data-budget-value': 'salary' }}>
											{data.salaryCents === null ? '-' : <Odometer text={money(data.salaryCents)} />}
										</Metric>
									) : id === 'committed' ? (
										<Metric label="Impegnato" valueProps={{ 'data-budget-value': 'committed' }}>
											{data.committedCents === null ? '-' : <Odometer text={money(data.committedCents)} />}
										</Metric>
									) : (
										<Metric
											label="Speso"
											valueProps={{
												'data-budget-value': 'spent',
												'data-value-tone':
													!hidden && data.complete && data.spentCents !== null && data.spentCents > 0 ? 'expense' : 'neutral',
											}}
										>
											{data.spentCents === null ? '-' : <Odometer text={money(data.spentCents)} />}
										</Metric>
									)
								}
							/>
							<small>
								{data.salaryWindow.months}/{data.salaryWindow.requested} mesi osservati, tredicesima e quattordicesima comprese se
								registrate.
							</small>
						</div>
					</section>
					<LayoutGrid
						layout={view.layout}
						group="details"
						className="budget-detail-grid"
						profile="budget-detail"
						render={(id) =>
							id === 'commitments' ? (
								<Panel title="Impegni del mese">
									{data.unknownCount > 0 && (
										<p role="status" data-state-tone="attention">
											{data.unknownCount} movimenti da classificare.
										</p>
									)}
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
								</Panel>
							) : (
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
							)
						}
					/>
				</>
			)}
			<BudgetSettings onChanged={refresh} />
			{/* Keep original Budget card and header geometry; preferences are an additional trailing control. */}
			<LayoutSettings model={view} disabled={loading || !!error || denied || !data} />
		</main>
	);
}
