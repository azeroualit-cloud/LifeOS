import './finance-summary.css';
import { MonthFilter } from '../../ui/MonthFilter';
import { useWebLayout, LayoutSettings, LayoutSequence } from '../preferences/WebLayout';
import { defaultWebLayout } from '../preferences/web-layout-spec.mjs';
import { usePrivateMoney, useFinancePrivate } from '../../core/finance-privacy';
import { FinancialHistory } from './FinancialHistory';
import { ForecastSettings } from './ForecastSettings';
import { useState } from 'react';
import { useQuery } from '../../core/useQuery';
import { currentMonth, monthLabel } from '../../core/format';
import { isPeriodReport } from './report-types';
import { CategorySelect } from './CategorySelect';
import { Button, Panel } from '../../ui/primitives';
const defaultSectionOrder = defaultWebLayout('analysis').groups.sections?.order.join('|');
export default function AnalysisPage() {
	const view = useWebLayout('analysis');
	const sections = view.layout.groups.sections;
	const defaultFlow = sections?.columns === 'auto' && sections.order.join('|') === defaultSectionOrder;
	const money = usePrivateMoney();
	const hidden = useFinancePrivate();
	const [month, setMonth] = useState(currentMonth),
		[count, setCount] = useState(6),
		[selected, setSelected] = useState('');
	const { data, loading, error, refresh } = useQuery(
		`/api/v2/finance/period?${new URLSearchParams({ last: month, count: String(count) })}`,
		isPeriodReport,
	);
	const defaultId =
		data?.attention.focused[0]?.id ??
		data?.months.at(-1)?.categories[0]?.id ??
		data?.catalog.categories.find((c) => c.kind === 'expense' && !c.archived)?.id ??
		'';
	const id = data?.catalog.categories.some((c) => c.id === selected) ? selected : defaultId;
	const category = data?.catalog.categories.find((c) => c.id === id);
	const average = data?.summary?.rows.find((c) => c.id === id);
	const values = (data?.months ?? []).map((m) => ({
		month: m.month,
		value: m.complete ? (m.categories.find((c) => c.id === id)?.cents ?? null) : null,
		complete: m.complete,
	}));
	const max = Math.max(1, ...values.map((v) => v.value ?? 0));
	return (
		<main className="page finance-summary" data-web-density={view.layout.density}>
			<header className="page-header">
				<div>
					<p className="eyebrow">Finanza</p>
					<h1>Analisi</h1>
				</div>
				<Button onClick={refresh} aria-busy={loading} disabled={loading}>
					Aggiorna
				</Button>
			</header>
			<Panel title="Periodo">
				<div className="filter-grid filter-grid--period finance-period">
					<MonthFilter month={month} onMonthChange={setMonth} />
					<div>
						<label htmlFor="period-count">Periodo</label>
						<select id="period-count" value={count} onChange={(e) => setCount(Number(e.target.value))}>
							<option value={3}>3 mesi</option>
							<option value={6}>6 mesi</option>
							<option value={12}>12 mesi</option>
						</select>
					</div>
					{data && (
						<div>
							<CategorySelect catalog={data.catalog} value={id} onChange={setSelected} all={false} />
						</div>
					)}
				</div>
			</Panel>
			{loading && <p role="status">Caricamento…</p>}
			{error && <p role="alert">{error}</p>}
			{data && (
				<>
					{!data.complete && (
						<Panel title="Registro da verificare">
							<p>Alcune spese non sono classificate. I totali per categoria non sono completi.</p>
						</Panel>
					)}
					<div className="analysis-sections" data-default-order={defaultFlow}>
						<LayoutSequence
							layout={view.layout}
							group="sections"
							render={(section) => (
								<div data-analysis-section={section}>
									{section === 'focus' ? (
										data.attention.focused.length > 0 ? (
											<Panel title="Da tenere d'occhio">
												<div className="catalog-grid">
													{data.attention.focused.map((f) => (
														<Button key={f.id} onClick={() => setSelected(f.id)}>
															{f.name} · {money(f.deltaCents)} rispetto alla media
														</Button>
													))}
												</div>
											</Panel>
										) : (
											<p className="muted" role="status">
												{data.attention.reference === null
													? 'Confronto non disponibile: mancano dati osservati e completi per il mese di riferimento.'
													: 'Nessun segnale disponibile: potrebbero mancare osservazioni consecutive o variazioni rilevanti.'}
											</p>
										)
									) : section === 'trend' ? (
										category && (
											<Panel title={category.name}>
												<p className="muted">
													{data.attention.focused[0]?.id === id ? 'Trend da osservare' : 'Andamento delle spese registrate'}
												</p>
												{data.summary && (
													<p className="muted">
														{average ? (
															<>
																Media <strong className="finance-average">{money(average.averageCents)}</strong> su{' '}
																{average.observations === 1 ? '1 mese chiuso osservato' : `${average.observations} mesi chiusi osservati`}.
															</>
														) : (
															'Media non disponibile nei mesi chiusi osservati.'
														)}
													</p>
												)}
												{values.every((v) => v.value === null) && (
													<p className="muted" role="status">
														Nessun importo osservato per questa categoria nei mesi completi del periodo.
													</p>
												)}
												<ul className="trend-list">
													{values.map((v) => (
														<li key={v.month} data-unobserved={v.value === null}>
															<span>{monthLabel(v.month)}</span>
															<div className="trend-track">
																{!hidden && (
																	<div className="trend-bar" style={{ width: `${v.value === null ? 0 : (v.value / max) * 100}%` }} />
																)}
															</div>
															<span className="number">
																{v.complete ? (v.value === null ? 'Non osservato' : money(v.value)) : 'Non completo'}
															</span>
														</li>
													))}
												</ul>
												<p className="muted">L'assenza di movimenti non equivale a zero. Il mese corrente non genera segnalazioni.</p>
											</Panel>
										)
									) : (
										<Panel title="Riepilogo del periodo">
											<ul className="trend-list">
												{data.months.map((m) => (
													<li key={m.month}>
														<span>{monthLabel(m.month)}</span>
														<span className="number">{m.observed ? money(m.totalCents) : '—'}</span>
														{!m.complete && <small>Non classificato: {money(m.unresolvedCents)}</small>}
													</li>
												))}
											</ul>
										</Panel>
									)}
								</div>
							)}
						/>
					</div>
				</>
			)}
			<ForecastSettings />
			<FinancialHistory year={Math.min(Number(month.slice(0, 4)), Number(currentMonth().slice(0, 4)))} />
			<LayoutSettings model={view} />
		</main>
	);
}
