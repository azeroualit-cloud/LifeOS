import { usePrivateMoney } from '../../core/finance-privacy';
import { useQuery } from '../../core/useQuery';
import { monthLabel } from '../../core/format';
import { Button } from '../../ui/primitives';
type Point = { month: string; balanceCents: number; savingCents: number; bonusCents: number; paymentCents: number };
type Scenario = {
	status: 'available' | 'unavailable';
	settingsToken: string;
	basis: 'manual' | 'observed-median';
	sampleCount: number;
	startingCents: number | null;
	savingCents: number | null;
	reasons: string[];
	points: Point[];
};
const rec = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v);
const cents = (v: unknown): v is number => typeof v === 'number' && Number.isSafeInteger(v);
const isPoint = (v: unknown): v is Point =>
	rec(v) &&
	typeof v.month === 'string' &&
	/^20\d\d-(0[1-9]|1[0-2])$/.test(v.month) &&
	['balanceCents', 'savingCents', 'bonusCents', 'paymentCents'].every((k) => cents(v[k]));
const decode = (v: unknown): v is Scenario =>
	rec(v) &&
	['available', 'unavailable'].includes(String(v.status)) &&
	typeof v.settingsToken === 'string' &&
	['manual', 'observed-median'].includes(String(v.basis)) &&
	cents(v.sampleCount) &&
	(v.startingCents === null || cents(v.startingCents)) &&
	(v.savingCents === null || cents(v.savingCents)) &&
	Array.isArray(v.reasons) &&
	v.reasons.every((x) => typeof x === 'string') &&
	Array.isArray(v.points) &&
	v.points.every(isPoint) &&
	(v.status === 'available'
		? [6, 12, 24].includes(v.points.length) && cents(v.startingCents) && cents(v.savingCents)
		: v.points.length === 0);
const reasons: Record<string, string> = {
	balance: 'Saldo Trade Republic non disponibile.',
	schedule: 'Scadenze o pagamenti del piano da verificare.',
	bonus13: 'Inserisci un importo per la tredicesima o disattivala.',
	bonus14: 'Inserisci un importo per la quattordicesima o disattivala.',
	history: 'Servono almeno due mesi ordinari osservati, oppure un risparmio manuale.',
};
export function ForecastResult({ token }: { token: string | null }) {
	const money = usePrivateMoney();
	const q = useQuery('/api/v2/finance/forecast?settings=' + encodeURIComponent(token ?? ''), decode, token !== null);
	if (q.loading) return <p role="status">Calcolo scenario.</p>;
	if (q.error || (q.data && q.data.settingsToken !== token))
		return (
			<>
				<p role="alert">Scenario non disponibile o modificato.</p>
				<Button onClick={q.refresh}>Riprova scenario</Button>
			</>
		);
	const result = q.data;
	if (!result) return null;
	if (result.status === 'unavailable')
		return (
			<div>
				<p>
					<strong>Scenario non disponibile</strong>
				</p>
				<ul>
					{result.reasons.map((reason) => (
						<li key={reason}>{reasons[reason] ?? 'Dati da verificare.'}</li>
					))}
				</ul>
			</div>
		);
	const end = result.points.at(-1)!;
	return (
		<div className="nutrition-stack">
			<div>
				<p className="muted">Scenario a {result.points.length} mesi</p>
				<strong className="number" data-testid="forecast-total">
					{money(end.balanceCents)}
				</strong>
			</div>
			<p className="muted">
				Saldo di partenza {money(result.startingCents!)}.{' '}
				{result.basis === 'manual' ? 'Risparmio mensile dichiarato' : `Mediana di ${result.sampleCount} mesi ordinari osservati`}:{' '}
				{money(result.savingCents!)}. Scenario condizionale, non una garanzia.
			</p>
			<details>
				<summary>Dettaglio mensile</summary>
				<ul className="trend-list">
					{result.points.map((p) => (
						<li key={p.month}>
							<span>{monthLabel(p.month)}</span>
							<strong className="number">{money(p.balanceCents)}</strong>
							{p.paymentCents > 0 && <small>Scadenze: {money(p.paymentCents)}</small>}
							{p.bonusCents > 0 && <small>Extra: {money(p.bonusCents)}</small>}
						</li>
					))}
				</ul>
			</details>
			<Button onClick={q.refresh}>Aggiorna scenario</Button>
		</div>
	);
}
