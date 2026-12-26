import { useWebLayout, LayoutSettings, LayoutSequence, LayoutGrid } from '../preferences/WebLayout';
import { TdeePanel } from './TdeePanel';
import { useState, type CSSProperties } from 'react';
import { useQuery } from '../../core/useQuery';
import { Button, Panel, Metric } from '../../ui/primitives';
import { Odometer } from '../../ui/Odometer';
import { todayRome, formatAmount } from '../../core/format';
const metrics = {
	weight: ['Peso', 'kg'],
	calories: ['Calorie', 'kcal'],
	protein: ['Proteine', 'g'],
	carbohydrate: ['Carboidrati', 'g'],
	fat: ['Grassi', 'g'],
	fibre: ['Fibre', 'g'],
	steps: ['Passi', ''],
};
type Key = keyof typeof metrics;
interface HealthPeriod {
	from: string;
	to: string;
	received: number | null;
	days: ({ day: string } & Record<Key, number | null>)[];
}
function isHealth(v: unknown): v is HealthPeriod {
	if (!v || typeof v !== 'object') return false;
	const r = v as Record<string, unknown>;
	return (
		typeof r.from === 'string' &&
		typeof r.to === 'string' &&
		Array.isArray(r.days) &&
		r.days.every((d) => d && typeof d.day === 'string' && Object.keys(metrics).every((k) => d[k] === null || typeof d[k] === 'number'))
	);
}
const start = (day: string, n: number) => new Date(Date.parse(day + 'T12:00:00Z') - (n - 1) * 86400000).toISOString().slice(0, 10);
export default function HealthPage() {
	const view = useWebLayout('stats');
	const [day, setDay] = useState(todayRome),
		[span, setSpan] = useState(30),
		[key, setKey] = useState<Key>('weight');
	const { data, loading, error, refresh } = useQuery(
			'/api/v2/health?' + new URLSearchParams({ from: start(day, span), to: day }),
			isHealth,
		),
		points = data?.days.map((d) => ({ day: d.day, v: d[key] })) ?? [],
		known = points.filter((p) => p.v !== null),
		values = known.map((p) => p.v!),
		avg = values.length ? values.reduce((n, x) => n + x, 0) / values.length : null,
		unit = metrics[key][1],
		max = Math.max(1, ...values);
	const observedValue = (value: number | null) =>
		value === null ? (
			<>{formatAmount(null)} {unit}</>
		) : (
			<Odometer key={key} text={`${formatAmount(value)}${unit ? ' ' + unit : ''}`} />
		);
	return (
		<main className="page" data-web-density={view.layout.density}>
			<header className="page-header">
				<div>
					<p className="eyebrow">Salute</p>
					<h1>Salute e statistiche</h1>
				</div>
				<div className="actions date-header-actions">
					<label>
						Giorno
						<input
							type="date"
							value={day}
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
			<Panel title="Apple Salute · osservazioni sincronizzate">
				<p className="muted">Campioni ricevuti dal telefono, non necessariamente completi in tempo reale. Valori assenti non sono zero.</p>
				<div className="period-filter">
					<div role="group" aria-label="Periodo salute">
						{[7, 30, 180, 365].map((n) => (
							<Button variant={n === span ? 'primary' : 'secondary'} key={n} onClick={() => setSpan(n)}>
								{n} g
							</Button>
						))}
					</div>
					<div>
						<label htmlFor="health-indicator">Indicatore</label>
						<select id="health-indicator" value={key} onChange={(e) => setKey(e.target.value as Key)}>
							{Object.entries(metrics).map(([k, [name]]) => (
								<option key={k} value={k}>
									{name}
								</option>
							))}
						</select>
					</div>
				</div>
				{loading && <p role="status">Aggiornamento.</p>}
				{error && <p role="alert">{error}</p>}
				{data && (
					<>
						<LayoutGrid
							layout={view.layout}
							group="metrics"
							className="metric-grid"
							profile="metric"
							render={(id) =>
								id === 'last' ? (
									<Metric label="Ultimo osservato">
										{observedValue(known.at(-1)?.v ?? null)}
									</Metric>
								) : id === 'average' ? (
									<Metric label="Media osservata">
										{observedValue(avg)}
									</Metric>
								) : (
									<small>{known.length} giorni con dati</small>
								)
							}
						/>
						<LayoutSequence
							layout={view.layout}
							group="observations"
							render={(id) =>
								id === 'chart' ? (
									known.length === 0 ? (
										<p className="muted" role="status">
											Nessuna osservazione per {metrics[key][0]} nel periodo selezionato.
										</p>
									) : (
										<>
											{known.length === 1 && (
												<p className="muted" id="health-sparse-chart">
													Una sola osservazione: andamento non valutabile.
												</p>
											)}
											<div
												className="nutrition-chart"
												role="img"
												aria-label={`Andamento ${metrics[key][0]}`}
												aria-describedby={known.length === 1 ? 'health-sparse-chart' : undefined}
												data-chart-density={known.length === 1 ? 'sparse' : undefined}
												style={{ '--chart-count': points.length } as CSSProperties}
											>
												{points.map((p) => (
													<span
														className="nutrition-chart-column"
														data-chart-point={p.v === null ? 'unknown' : 'known'}
														key={p.day}
														title={`${p.day}: ${formatAmount(p.v)} ${unit}`}
													>
														<i style={{ height: p.v === null ? '0%' : `${Math.max(1, (p.v / max) * 100)}%` }} />
													</span>
												))}
											</div>
										</>
									)
								) : (
									<details>
										<summary>Dati giornalieri</summary>
										{points.map((p) => (
											<div className="category-row" key={p.day}>
												<span>{p.day}</span>
												<strong>
													{formatAmount(p.v)} {p.v === null ? '' : unit}
												</strong>
											</div>
										))}
									</details>
								)
							}
						/>
					</>
				)}
			</Panel>
			<TdeePanel day={day} />
			<LayoutSettings model={view} />
		</main>
	);
}
