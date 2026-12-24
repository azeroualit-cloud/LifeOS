import { PlanningSettings } from './PlanningSettings';
import { useState } from 'react';
import { useQuery } from '../../core/useQuery';
import { money } from '../../core/format';
import { Button, Panel } from '../../ui/primitives';
import { Odometer } from '../../ui/Odometer';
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
	if (!v || typeof v !== 'object') return false;
	const r = v as Record<string, unknown>;
	return (
		typeof r.day === 'string' &&
		Array.isArray(r.balances) &&
		(r.totalCents === null || typeof r.totalCents === 'number') &&
		r.balances.every((b) => b && typeof b.account === 'string' && (b.cents === null || typeof b.cents === 'number'))
	);
}
function Amount({ value }: { value: number | null }) {
	return <strong className="number">{value === null ? '—' : <Odometer text={money(value)} />}</strong>;
}
export default function OverviewPage() {
	const [day, setDay] = useState(todayRome),
		{ data, loading, error, refresh } = useQuery('/api/v2/finance/overview?' + new URLSearchParams({ day }), isOverview);
	return (
		<main className="page">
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
					<Button onClick={refresh} disabled={loading}>
						Aggiorna
					</Button>
				</div>
			</header>
			{loading && <p role="status">Aggiornamento.</p>}
			{error && <p role="alert">{error}</p>}
			{data && (
				<>
					<div className="catalog-grid">
						<Panel title="Patrimonio dei conti">
							<div data-overview-total>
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
						<Panel title="Budget residuo">
							<Amount value={data.budget?.remainingCents ?? null} />
							<p className="muted">Dopo spese e impegni del mese.</p>
							<a href="#budget">Apri Budget</a>
						</Panel>
					</div>
					{data.position && (
						<Panel title="Disponibilita Trade Republic">
							<div className="metric-grid">
								<div>
									<small>Saldo</small>
									<Amount value={data.position.tradeRepublicCents} />
								</div>
								<div>
									<small>Impegni</small>
									<Amount value={data.position.committedCents} />
								</div>
								<div>
									<small>Disponibile</small>
									<Amount value={data.position.freeCents} />
								</div>
							</div>
							<p className="muted">Saldo e impegni calcolati dal servizio condiviso.</p>
						</Panel>
					)}
					<Panel title="Flussi di cassa del mese">
						{data.cashflow ? (
							<div className="metric-grid">
								{[
									['Entrate', data.cashflow.incomeCents],
									['Spese', data.cashflow.expenseCents],
									['Rimborsi', data.cashflow.refundCents],
									['Saldo netto', data.cashflow.netCents],
								].map(([label, v]) => (
									<div key={label}>
										<small>{label}</small>
										<Amount value={v as number} />
									</div>
								))}
							</div>
						) : (
							<p>Flussi non disponibili.</p>
						)}
						<div className="actions">
							<a href="#movements">Movimenti</a>
							<a href="#analysis">Analisi</a>
							<a href="#plans">Piani</a>
						</div>
					</Panel>
				</>
			)}
			<PlanningSettings />
		</main>
	);
}
