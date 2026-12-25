import { ReadFeedback } from '../../ui/ReadFeedback';
import { usePrivateMoney, useFinancePrivate } from '../../core/finance-privacy';
import { useState } from 'react';
import { useQuery } from '../../core/useQuery';
import { monthLabel } from '../../core/format';
import { Button, Panel } from '../../ui/primitives';
import { Odometer } from '../../ui/Odometer';
type HistMonth = {
	month: string;
	incomeCents: number | null;
	spentCents: number | null;
	reconciledIncomeCents: number | null;
	refundCents: number | null;
	tradeRepublicCents: number | null;
	measuredCents: number | null;
	measuredDate: string | null;
	liquidWealthCents: number | null;
};
type Hist = {
	year: number;
	months: HistMonth[];
	lifetime: {
		recordedIncomeCents: number;
		recordedSpentCents: number;
		reconciledIncomeCents: number;
		refundCents: number;
		historicalAdjustmentCents: number | null;
	};
	salary: { month: string; grossCents: number; partial: boolean }[];
	unresolvedTransfers: number;
	incomeSources: { name: string; cents: number }[];
	expenseCategories: { name: string; cents: number; categoryId: string | null }[];
};
const rec = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v),
	int = (v: unknown): v is number => typeof v === 'number' && Number.isSafeInteger(v),
	nullable = (v: unknown) => v === null || int(v);
const fields = [
	'incomeCents',
	'spentCents',
	'reconciledIncomeCents',
	'refundCents',
	'tradeRepublicCents',
	'measuredCents',
	'liquidWealthCents',
] as const;
const decode = (v: unknown): v is Hist =>
	rec(v) &&
	int(v.year) &&
	v.coverage === 'recorded-observations-not-complete-history' &&
	Array.isArray(v.months) &&
	v.months.length === 12 &&
	v.months.every(
		(m) => rec(m) && typeof m.month === 'string' && /^20\d\d-(0[1-9]|1[0-2])$/.test(m.month) && fields.every((f) => nullable(m[f])),
	) &&
	rec(v.lifetime) &&
	['recordedIncomeCents', 'recordedSpentCents', 'reconciledIncomeCents', 'refundCents'].every((k) =>
		int((v.lifetime as Record<string, unknown>)[k]),
	) &&
	nullable(v.lifetime.historicalAdjustmentCents) &&
	Array.isArray(v.salary) &&
	v.salary.every((s) => rec(s) && typeof s.month === 'string' && int(s.grossCents) && typeof s.partial === 'boolean') &&
	int(v.unresolvedTransfers) &&
	['incomeSources', 'expenseCategories'].every(
		(k) => Array.isArray(v[k]) && (v[k] as unknown[]).every((x) => rec(x) && typeof x.name === 'string' && int(x.cents)),
	);
const metrics = {
	incomeCents: 'Entrate registrate',
	spentCents: 'Spese registrate',
	refundCents: 'Rimborsi',
	tradeRepublicCents: 'Patrimonio Trade Republic (ricostruito)',
	measuredCents: 'Saldo misurato Trade Republic',
	liquidWealthCents: 'Patrimonio liquido totale',
	salary: 'Cedolini per competenza',
} as const;
type Metric = keyof typeof metrics;
function Chart({ points, label }: { points: { month: string; value: number | null }[]; label: string }) {
	const money = usePrivateMoney();
	const hidden = useFinancePrivate();
	if (hidden) return <p>Grafico nascosto per privacy.</p>;
	const known = points.flatMap((p) => (p.value === null ? [] : [p.value]));
	if (!known.length) return <p>Nessun valore osservato.</p>;
	const min = Math.min(0, ...known),
		max = Math.max(1, ...known),
		x = (i: number) => 12 + i * (276 / 11),
		y = (v: number) => 110 - ((v - min) / (max - min)) * 100;
	const segments = points.flatMap((p, i) =>
		i > 0 && p.value !== null && points[i - 1]?.value !== null ? [{ i, a: points[i - 1]!.value!, b: p.value }] : [],
	);
	return (
		<svg viewBox="0 0 300 130" role="img" aria-label={`${label}, ${known.length} mesi osservati`} style={{ width: '100%', maxHeight: 180 }}>
			<title>{label}</title>
			<line x1="12" x2="288" y1={y(0)} y2={y(0)} stroke="var(--line)" />
			{segments.map((s) => (
				<line key={s.i} x1={x(s.i - 1)} y1={y(s.a)} x2={x(s.i)} y2={y(s.b)} stroke="var(--accent)" strokeWidth="2" />
			))}
			{points.map((p, i) =>
				p.value === null ? null : (
					<circle key={p.month} cx={x(i)} cy={y(p.value)} r="3" fill="var(--accent)">
						<title>
							{monthLabel(p.month)} {money(p.value)}
						</title>
					</circle>
				),
			)}
			<text x="12" y="126" fill="currentColor" fontSize="10">
				Gen
			</text>
			<text x="288" y="126" textAnchor="end" fill="currentColor" fontSize="10">
				Dic
			</text>
		</svg>
	);
}
export function FinancialHistory({ year }: { year: number }) {
	const money = usePrivateMoney();
	const [open, setOpen] = useState(false),
		[metric, setMetric] = useState<Metric>('spentCents'),
		q = useQuery('/api/v2/finance/history?year=' + year, decode, open);
	const points =
			q.data?.months.map((m) => ({
				month: m.month,
				value: metric === 'salary' ? (q.data!.salary.find((s) => s.month === m.month && !s.partial)?.grossCents ?? null) : m[metric],
			})) ?? [],
		last = points.filter((p) => p.value !== null).at(-1);
	return (
		<Panel title="Storico e patrimonio">
			<Button aria-expanded={open} onClick={() => setOpen(!open)}>
				Esplora storico finanziario
			</Button>
			{open && (
				<div className="nutrition-stack">
					<ReadFeedback
						loadingText={q.loading ? 'Caricamento storico.' : undefined}
						errorText={q.error}
						retryLabel="Riprova storico"
						onRetry={q.refresh}
					/>
					{q.data && (
						<>
							<label>
								Metrica storico
								<select aria-label="Metrica storico" value={metric} onChange={(e) => setMetric(e.target.value as Metric)}>
									{Object.entries(metrics).map(([k, v]) => (
										<option key={k} value={k}>
											{v}
										</option>
									))}
								</select>
							</label>
							{last && (
								<div>
									<p className="muted">{monthLabel(last.month)}</p>
									<strong className="number">
										<Odometer text={money(last.value!)} />
									</strong>
								</div>
							)}
							<Chart points={points} label={metrics[metric]} />
							<p className="muted">Dati registrati, non una serie completa. I mesi senza osservazioni non sono zero.</p>
							<details>
								<summary>Valori mensili</summary>
								<ul className="trend-list">
									{points.map((p) => (
										<li key={p.month}>
											<span>{monthLabel(p.month)}</span>
											<strong className="number">{p.value === null ? 'Non osservato' : money(p.value)}</strong>
										</li>
									))}
								</ul>
							</details>
							<details>
								<summary>Composizione storica registrata</summary>
								<ul className="trend-list">
									<li>
										<span>Entrate</span>
										<strong>{money(q.data.lifetime.recordedIncomeCents)}</strong>
									</li>
									<li>
										<span>Spese</span>
										<strong>{money(q.data.lifetime.recordedSpentCents)}</strong>
									</li>
									<li>
										<span>Entrate riconciliate</span>
										<strong>{money(q.data.lifetime.reconciledIncomeCents)}</strong>
									</li>
									{q.data.lifetime.historicalAdjustmentCents !== null && (
										<li>
											<span>Stima storica separata</span>
											<strong>{money(q.data.lifetime.historicalAdjustmentCents)}</strong>
										</li>
									)}
								</ul>
								{q.data.unresolvedTransfers > 0 && <p>{q.data.unresolvedTransfers} trasferimenti da verificare.</p>}
								<h3>Fonti entrate (incluse riconciliazioni)</h3>
								<ul className="trend-list">
									{q.data.incomeSources.map((i) => (
										<li key={i.name}>
											<span>{i.name}</span>
											<strong>{money(i.cents)}</strong>
										</li>
									))}
								</ul>
								<h3>Categorie spese registrate</h3>
								<ul className="trend-list">
									{q.data.expenseCategories.map((i) => (
										<li key={i.categoryId ?? 'unknown'}>
											<span>{i.name}</span>
											<strong>{money(i.cents)}</strong>
										</li>
									))}
								</ul>
							</details>
						</>
					)}
				</div>
			)}
		</Panel>
	);
}
