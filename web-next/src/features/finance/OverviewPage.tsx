import './finance-summary.css';
import { useWebLayout, LayoutSettings, LayoutGrid } from '../preferences/WebLayout';
import { useFinancePrivate, usePrivateMoney } from '../../core/finance-privacy';
import { PlanningSettings } from './PlanningSettings';
import { useEffect, useState } from 'react';
import { civilDay, record, cents, nullableCents, nonnegativeInt } from '../../core/dto';
import { useQuery } from '../../core/useQuery';

import { Button, Panel, Metric } from '../../ui/primitives';
import { ColdLoadingSkeleton, SkeletonMetric, SkeletonPanel, SkeletonRows } from '../../ui/ColdLoadingSkeleton';
import { Odometer } from '../../ui/Odometer';
import { signedValueTone } from '../../ui/value-tone';
import { todayRome } from '../../core/format';
interface Overview {
	day: string;
	balances: { account: string; cents: number | null; anchorDay: string | null }[];
	totalCents: number | null;
	position?: { tradeRepublicCents: number | null; committedCents: number | null; freeCents: number | null } | null;
	budget: { remainingCents: number | null; complete: boolean } | null;
	cashflow: { incomeCents: number; expenseCents: number; refundCents: number; netCents: number; count: number } | null;
}
function isOverview(v: unknown): v is Overview {
	if (!record(v) || !civilDay(v.day) || !Array.isArray(v.balances) || !nullableCents(v.totalCents)) return false;
	const seen = new Set<string>();
	if (
		!v.balances.every(
			(b) =>
				record(b) &&
				typeof b.account === 'string' &&
				!seen.has(b.account) &&
				!!seen.add(b.account) &&
				nullableCents(b.cents) &&
				(b.anchorDay === null || civilDay(b.anchorDay)),
		)
	)
		return false;
	if (v.balances.length === 0) return false;
	const known = v.balances.every((b) => b.cents !== null);
	if (known ? v.totalCents !== v.balances.reduce((sum, b) => sum + b.cents, 0) : v.totalCents !== null) return false;
	if (
		v.position !== null &&
		v.position !== undefined &&
		(!record(v.position) ||
			!nullableCents(v.position.tradeRepublicCents) ||
			!nullableCents(v.position.committedCents) ||
			!nullableCents(v.position.freeCents))
	)
		return false;
	if (v.budget !== null && (!record(v.budget) || !nullableCents(v.budget.remainingCents) || typeof v.budget.complete !== 'boolean'))
		return false;
	const flow = v.cashflow;
	return (
		flow === null ||
		(record(flow) &&
			nonnegativeInt(flow.incomeCents) &&
			nonnegativeInt(flow.expenseCents) &&
			nonnegativeInt(flow.refundCents) &&
			cents(flow.netCents) &&
			nonnegativeInt(flow.count) &&
			flow.netCents === flow.incomeCents - flow.expenseCents + flow.refundCents)
	);
}
function Amount({ value }: { value: number | null }) {
	const money = usePrivateMoney();
	return <strong className="number">{value === null ? '—' : <Odometer text={money(value)} />}</strong>;
}
export default function OverviewPage() {
	const view = useWebLayout('overview');
	const money = usePrivateMoney();
	const hidden = useFinancePrivate();
	const [day, setDay] = useState(todayRome),
		{ data, loading, error, refresh } = useQuery('/api/v2/finance/overview?' + new URLSearchParams({ day }), isOverview);
	const [planningReady, setPlanningReady] = useState(false);
	useEffect(() => {
		if (data || error) setPlanningReady(true);
	}, [data, error]);
	return (
		<main className="page finance-summary" data-web-density={view.layout.density}>
			<header className="page-header">
				<div>
					<p className="eyebrow">Finanza</p>
					<h1>Patrimonio e flussi</h1>
				</div>
				<div className="actions">
					<label>
						Giorno
						<input
							type="date"
							value={day}
							max={todayRome()}
							onChange={(e) => {
								if (e.target.value) setDay(e.target.value);
							}}
						/>
					</label>
					<Button onClick={refresh} aria-busy={loading} disabled={loading}>
						Aggiorna
					</Button>
				</div>
			</header>
			{loading && <p role="status">Aggiornamento.</p>}
			{error && <p role="alert">{error}</p>}
			{loading && !data && !error && (
				<ColdLoadingSkeleton route="overview">
					<SkeletonPanel>
						<LayoutGrid
							layout={view.layout}
							group="cashflow"
							className="cold-skeleton-grid"
							profile="metric"
							render={() => <SkeletonMetric />}
						/>
					</SkeletonPanel>
					<LayoutGrid
						layout={view.layout}
						group="balances"
						className="cold-skeleton-grid"
						render={(id) => (
							<SkeletonPanel>
								<SkeletonMetric />
								{id === 'wealth' && <SkeletonRows />}
							</SkeletonPanel>
						)}
					/>
				</ColdLoadingSkeleton>
			)}
			{data && (
				<>
					<Panel title="Flussi di cassa del mese">
						{data.cashflow ? (
							<LayoutGrid
								layout={view.layout}
								group="cashflow"
								className="metric-grid finance-flows"
								profile="metric"
								render={(id) => {
									const flow = data.cashflow!;
									const entries: Record<string, [string, number, string]> = {
										income: ['Entrate', flow.incomeCents, 'income'],
										expenses: ['Spese', flow.expenseCents, 'expense'],
										refunds: ['Rimborsi', flow.refundCents, 'positive'],
										net: ['Saldo netto', flow.netCents, flow.netCents < 0 ? 'negative' : 'positive'],
									};
									const entry = entries[id];
									return (
										entry && (
											<Metric
												label={entry[0]}
												valueProps={{ 'data-finance-flow': id, 'data-value-tone': hidden || entry[1] === 0 ? 'neutral' : entry[2] }}
											>
												<Odometer text={money(entry[1])} />
											</Metric>
										)
									);
								}}
							/>
						) : (
							<p>Flussi non disponibili.</p>
						)}
						<div className="actions finance-links">
							<a href="#movements">Movimenti</a>
							<a href="#analysis">Analisi</a>
							<a href="#plans">Piani</a>
						</div>
					</Panel>
					<LayoutGrid
						layout={view.layout}
						group="balances"
						className="catalog-grid"
						render={(id) =>
							id === 'wealth' ? (
								<Panel title="Patrimonio dei conti">
									<div data-overview-total data-missing={data.totalCents === null} className="overview-primary">
										<Amount value={data.totalCents} />
									</div>
									{data.totalCents === null && <p role="status">Patrimonio non disponibile</p>}
									{data.balances.map((b) => (
										<div className="category-row" key={b.account}>
											<div>
												<strong>{b.account}</strong>
												<p className="muted">{b.anchorDay ? 'Saldo di riferimento ' + b.anchorDay : 'Saldo di riferimento mancante'}</p>
											</div>
											<Amount value={b.cents} />
										</div>
									))}
								</Panel>
							) : (
								<Panel title="Budget residuo">
									<div
										data-missing={data.budget?.remainingCents == null}
										className="overview-primary"
										data-value-tone={signedValueTone(data.budget?.remainingCents ?? null, data.budget?.complete === true, hidden)}
									>
										<Amount value={data.budget?.remainingCents ?? null} />
									</div>
									{data.budget?.remainingCents == null ? (
										<p role="status">Budget non disponibile</p>
									) : !data.budget.complete ? (
										<p role="status" data-state-tone="attention">
											Budget non completo
										</p>
									) : null}
									<p className="muted">Dopo spese e impegni del mese.</p>
									<a href="#budget">Apri Budget</a>
								</Panel>
							)
						}
					/>
					{data.position && (
						<Panel title="Disponibilita Trade Republic">
							<LayoutGrid
								layout={view.layout}
								group="position"
								className="metric-grid"
								profile="metric"
								render={(id) =>
									id === 'balance' ? (
										<Metric label="Saldo">
											{data.position!.tradeRepublicCents === null ? '-' : <Odometer text={money(data.position!.tradeRepublicCents)} />}
										</Metric>
									) : id === 'committed' ? (
										<Metric label="Impegni">
											{data.position!.committedCents === null ? '-' : <Odometer text={money(data.position!.committedCents)} />}
										</Metric>
									) : (
										<Metric label="Disponibile">
											{data.position!.freeCents === null ? '-' : <Odometer text={money(data.position!.freeCents)} />}
										</Metric>
									)
								}
							/>
							<p className="muted">Saldo e impegni calcolati dal servizio condiviso.</p>
						</Panel>
					)}
				</>
			)}
			{(planningReady || data || error) && <PlanningSettings />}
			<LayoutSettings model={view} />
		</main>
	);
}
