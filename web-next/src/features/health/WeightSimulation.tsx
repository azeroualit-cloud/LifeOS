import { useState } from 'react';
import { useQuery } from '../../core/useQuery';
import { Button } from '../../ui/primitives';
type Result = { baseline: string | null; points: { day: string; value: number }[]; kind: string };
const rec = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v);
const decode = (v: unknown): v is Result =>
	rec(v) &&
	v.kind === 'conditional-model-not-recommendation' &&
	(v.baseline === null || typeof v.baseline === 'string') &&
	Array.isArray(v.points) &&
	v.points.length <= 183 &&
	v.points.every((p) => rec(p) && typeof p.day === 'string' && typeof p.value === 'number' && Number.isFinite(p.value));
export function WeightSimulation({ day, intake }: { day: string; intake: number }) {
	const [open, setOpen] = useState(false),
		[amount, setAmount] = useState(String(Math.round(intake))),
		[weeks, setWeeks] = useState('8'),
		[requested, setRequested] = useState<string | null>(null);
	const valid =
		Number.isFinite(Number(amount)) &&
		Number(amount) >= 800 &&
		Number(amount) <= 6000 &&
		Number.isInteger(Number(weeks)) &&
		Number(weeks) >= 1 &&
		Number(weeks) <= 26;
	const key = '/api/v2/health/simulation?' + new URLSearchParams({ day, intake: amount, weeks }),
		q = useQuery(requested ?? key, decode, open && requested === key && valid);
	const points = q.data?.points ?? [],
		first = points[0],
		last = points.at(-1),
		values = points.map((p) => p.value),
		min = Math.min(...values),
		max = Math.max(...values),
		range = Math.max(max - min, 0.1),
		line = points.map((p, i) => `${12 + (i * 276) / Math.max(1, points.length - 1)},${110 - ((p.value - min) / range) * 100}`).join(' ');
	return (
		<div className="nutrition-stack">
			<Button aria-expanded={open} onClick={() => setOpen(!open)}>
				Simula peso
			</Button>
			{open && (
				<>
					<p className="muted">
						Scenario matematico, non un consiglio sull'introito né una previsione garantita. Parte dall'ultima pesata disponibile.
					</p>
					<div className="filter-grid">
						<label>
							Introito ipotetico (kcal)
							<input type="number" min="800" max="6000" step="50" value={amount} onChange={(e) => setAmount(e.target.value)} />
						</label>
						<label>
							Settimane
							<select aria-label="Settimane" value={weeks} onChange={(e) => setWeeks(e.target.value)}>
								{[4, 6, 8, 12, 16, 24, 26].map((n) => (
									<option key={n}>{n}</option>
								))}
							</select>
						</label>
					</div>
					<Button
						disabled={!valid || q.loading}
						onClick={() => {
							if (requested === key) q.refresh();
							else setRequested(key);
						}}
					>
						Calcola scenario peso
					</Button>
					{q.loading && <p role="status">Calcolo scenario.</p>}
					{q.error && <p role="alert">{q.error}</p>}
					{q.data &&
						(first && last ? (
							<>
								<strong data-testid="weight-scenario">{last.value.toFixed(1)} kg</strong>
								<p className="muted">
									Dal {first.day}: {first.value.toFixed(1)} kg, al {last.day}.
								</p>
								<svg viewBox="0 0 300 130" aria-label="Scenario condizionale del peso" role="img" style={{ width: '100%', maxHeight: 180 }}>
									<polyline points={line} fill="none" stroke="var(--accent)" strokeWidth="2" strokeDasharray="5 3" />
									<circle cx="12" cy={110 - ((first.value - min) / range) * 100} r="3" fill="var(--accent)" />
									<circle cx="288" cy={110 - ((last.value - min) / range) * 100} r="3" fill="var(--accent)" />
								</svg>
							</>
						) : (
							<p>Scenario non disponibile.</p>
						))}
				</>
			)}
		</div>
	);
}
