import { ReadFeedback } from '../../ui/ReadFeedback';
import { useState, type CSSProperties } from 'react';
import { useQuery } from '../../core/useQuery';
import { Button, Panel, Metric } from '../../ui/primitives';
import { formatAmount, macroKeys, macroLabels, type MacroKey, type Metric as NutritionMetric, type Nutrient } from './api';
interface Period {
	from: string;
	to: string;
	daysWithEntries: number;
	days: { day: string; entries: number; macros: Record<MacroKey, NutritionMetric>; nutrients: Record<string, number | null> }[];
	nutrients: (Nutrient & { daysWithEntries: number; daysWithValues: number })[];
}
function isPeriod(v: unknown): v is Period {
	if (!v || typeof v !== 'object') return false;
	const r = v as Record<string, unknown>;
	return (
		typeof r.from === 'string' &&
		typeof r.to === 'string' &&
		typeof r.daysWithEntries === 'number' &&
		Array.isArray(r.days) &&
		r.days.every((d) => d && typeof d.day === 'string' && typeof d.macros === 'object' && typeof d.nutrients === 'object') &&
		Array.isArray(r.nutrients) &&
		r.nutrients.length === 30 &&
		r.nutrients.every((n) => n && typeof n.key === 'string' && typeof n.name === 'string')
	);
}
const shortDate = new Intl.DateTimeFormat('it-IT', { day: 'numeric', month: 'short', timeZone: 'UTC' });
function dateBack(day: string, n: number) {
	return new Date(Date.parse(day + 'T12:00:00Z') - (n - 1) * 86400000).toISOString().slice(0, 10);
}
export function NutritionStatistics({ day }: { day: string }) {
	const [span, setSpan] = useState(7),
		[metric, setMetric] = useState('calories');
	const { data, loading, error, refresh } = useQuery(
		'/api/v2/nutrition/period?' + new URLSearchParams({ from: dateBack(day, span), to: day }),
		isPeriod,
	);
	const macro = macroKeys.includes(metric as MacroKey),
		selected = data?.nutrients.find((n) => n.key === metric),
		unit = macro ? (metric === 'calories' ? 'kcal' : 'g') : (selected?.unit ?? ''),
		points =
			data?.days.map((d) => ({ day: d.day, value: macro ? d.macros[metric as MacroKey].amount : (d.nutrients[metric] ?? null) })) ?? [],
		known = points.filter((p) => p.value !== null),
		values = known.map((p) => p.value!),
		avg = values.length ? values.reduce((a, b) => a + b, 0) / values.length : null,
		goal = macro ? data?.days[0]?.macros[metric as MacroKey].goal : selected?.goal,
		high = Math.max(1, ...values, goal ?? 0);
	return (
		<Panel title="Statistiche del diario">
			<div className="period-filter">
				<div role="group" aria-label="Periodo">
					{[7, 30, 180, 365].map((n) => (
						<Button key={n} aria-pressed={span === n} variant={span === n ? 'primary' : 'secondary'} onClick={() => setSpan(n)}>
							{n} g
						</Button>
					))}
				</div>
				<div>
					<label htmlFor="nutrition-indicator">Indicatore</label>
					<select id="nutrition-indicator" value={metric} onChange={(e) => setMetric(e.target.value)}>
						{macroKeys.map((k) => (
							<option key={k} value={k}>
								{macroLabels[k]}
							</option>
						))}
						{data?.nutrients.map((n) => (
							<option key={n.key} value={n.key}>
								{n.name}
							</option>
						))}
					</select>
				</div>
			</div>
			<ReadFeedback loadingText={loading ? 'Aggiornamento.' : undefined} errorText={error} retryLabel="Riprova" onRetry={refresh} />
			{data && (
				<>
					<p className="muted">
						{shortDate.format(new Date(data.from + 'T12:00:00Z'))} – {shortDate.format(new Date(data.to + 'T12:00:00Z'))} · valori
						registrati del diario
					</p>
					<div className="metric-grid">
						<Metric label="Media osservata">
							{formatAmount(avg)} {unit}
						</Metric>
						<Metric label="Minimo / massimo">
							{values.length ? `${formatAmount(Math.min(...values))} / ${formatAmount(Math.max(...values))} ${unit}` : '—'}
						</Metric>
						<small>{known.length} giorni con dati</small>
					</div>
					{known.length === 0 ? (
						<>
							<p className="muted" role="status">
								Nessuna osservazione per {macro ? macroLabels[metric as MacroKey] : (selected?.name ?? metric)} nel periodo selezionato.
							</p>
							<p className="muted">Gli obiettivi sono quelli attuali.</p>
						</>
					) : (
						<>
							<div
								className="nutrition-chart"
								role="img"
								aria-label={`Andamento di ${macro ? macroLabels[metric as MacroKey] : (selected?.name ?? metric)}, ${known.length} giorni osservati su ${points.length}`}
								style={{ '--chart-count': points.length } as CSSProperties}
							>
								{points.map((p) => (
									<span
										className="nutrition-chart-column"
										key={p.day}
										data-chart-point={p.value === null ? 'unknown' : 'known'}
										title={`${p.day}: ${formatAmount(p.value)} ${unit}`}
									>
										<i style={{ height: p.value === null ? '0%' : `${Math.max(1, (p.value / high) * 100)}%` }} />
									</span>
								))}
							</div>
							<p className="muted">Spazi vuoti: dato non disponibile. Gli obiettivi sono quelli attuali.</p>
						</>
					)}
					<details>
						<summary>Dati giornalieri</summary>
						{points.map((p) => (
							<div className="nutrient-row" key={p.day}>
								<span>{p.day}</span>
								<strong>
									{formatAmount(p.value)} {p.value === null ? '' : unit}
								</strong>
							</div>
						))}
					</details>
				</>
			)}
		</Panel>
	);
}
