import { WeightSimulation } from './WeightSimulation';
import { useState } from 'react';
import { useQuery } from '../../core/useQuery';
import { useVersionedMutation } from '../../core/useVersionedMutation';
import { postJSON } from '../../core/transport';
import { Button, Panel } from '../../ui/primitives';
import { Odometer } from '../../ui/Odometer';
type Criteria = { days: number; energyPerKG: number; maxMissingPercent: number; slope: 'median' | 'regression' };
type Estimate = {
	tdee: number;
	averageIntake: number;
	calibrationIntake: number;
	firstDate: string;
	lastDate: string;
	startWeight: number;
	days: number;
	weighIns: number;
	loggedDays: number;
	imputedDays: number;
	missingDaySensitivity: number;
	weightChange: number;
};
type Model = {
	criteria: Criteria;
	configured: boolean;
	token: string;
	clientScope: string;
	estimate: Estimate | null;
	nativeCriteriaSynced: false;
};
const rec = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v),
	finite = (x: unknown) => typeof x === 'number' && Number.isFinite(x);
const decode = (v: unknown): v is Model =>
	rec(v) &&
	typeof v.token === 'string' &&
	typeof v.clientScope === 'string' &&
	typeof v.configured === 'boolean' &&
	v.nativeCriteriaSynced === false &&
	rec(v.criteria) &&
	['days', 'energyPerKG', 'maxMissingPercent'].every((k) => finite((v.criteria as Record<string, unknown>)[k])) &&
	['median', 'regression'].includes(String(v.criteria.slope)) &&
	(v.estimate === null ||
		(rec(v.estimate) &&
			[
				'tdee',
				'averageIntake',
				'calibrationIntake',
				'startWeight',
				'days',
				'weighIns',
				'loggedDays',
				'imputedDays',
				'missingDaySensitivity',
				'weightChange',
			].every((k) => finite((v.estimate as Record<string, unknown>)[k])) &&
			typeof v.estimate.firstDate === 'string' &&
			typeof v.estimate.lastDate === 'string'));
const receipt = (v: unknown): v is { status: string } => rec(v) && ['applied', 'stale'].includes(String(v.status));
const mutate = (token: string, criteria: Criteria, scope: string) =>
	postJSON('/api/v2/health/tdee', { expectedToken: token, criteria }, receipt, scope);
export function TdeePanel({ day }: { day: string }) {
	const [open, setOpen] = useState(false),
		[draft, setDraft] = useState<{ criteria: Criteria; token: string } | null>(null);
	const q = useQuery('/api/v2/health/tdee?' + new URLSearchParams({ day }), decode);
	const m = useVersionedMutation(mutate, q.refresh, q.data?.clientScope ?? null),
		form = draft ?? (q.data ? { criteria: q.data.criteria, token: q.data.token } : null),
		stale = !!draft && !!q.data && draft.token !== q.data.token,
		blocked = q.loading || !!q.error || m.saving || m.uncertain || !form;
	const update = (patch: Partial<Criteria>) => {
		if (form) setDraft({ ...form, criteria: { ...form.criteria, ...patch } });
	};
	const c = form?.criteria,
		r = q.data?.estimate;
	return (
		<Panel title="TDEE">
			<p className="muted">
				Stima dal bilancio energetico dei campioni Apple Salute sincronizzati. Non è una misura del metabolismo. I criteri dell'IPA112 sono
				ancora locali: la parità sul telefono non è verificata.
			</p>
			{q.loading && <p role="status">Calcolo TDEE.</p>}
			{q.error && (
				<>
					<p role="alert">{q.error}</p>
					<Button onClick={q.refresh}>Riprova TDEE</Button>
				</>
			)}
			{q.data &&
				(r ? (
					<>
						<div className="metric-grid">
							<div>
								<small>Spesa storica stimata</small>
								<strong data-testid="tdee-value" className="number">
									<Odometer text={`${Math.round(r.tdee)} kcal`} />
								</strong>
							</div>
							<div>
								<small>Intake medio calibrazione</small>
								<strong>{Math.round(r.calibrationIntake)} kcal</strong>
							</div>
						</div>
						<p>
							{r.firstDate} → {r.lastDate} · {r.days} giorni, {r.weighIns} pesate, {r.loggedDays} giorni registrati.
						</p>
						{r.imputedDays > 0 && (
							<p>
								Giorni stimati: {r.imputedDays}. Sensibilità ai giorni mancanti ±{Math.round(r.missingDaySensitivity)} kcal (non intervallo
								di confidenza).
							</p>
						)}
					</>
				) : (
					<p>Stima non disponibile: pesate o copertura calorica insufficienti.</p>
				))}
			<Button aria-expanded={open} disabled={m.saving || m.uncertain} onClick={() => setOpen(!open)}>
				Criteri TDEE
			</Button>
			{open && c && (
				<div className="nutrition-stack">
					<label>
						Giorni di calibrazione
						<select
							aria-label="Giorni di calibrazione"
							value={c.days}
							onChange={(e) => update({ days: Number(e.target.value) })}
							disabled={blocked || stale}
						>
							{[...new Set([7, 14, 21, 28, c.days])]
								.sort((a, b) => a - b)
								.map((n) => (
									<option key={n}>{n}</option>
								))}
						</select>
					</label>
					<label>
						Energia per kg (kcal)
						<input
							type="number"
							min="7000"
							max="8500"
							step="100"
							value={c.energyPerKG}
							disabled={blocked || stale}
							onChange={(e) => update({ energyPerKG: Number(e.target.value) })}
						/>
					</label>
					<label>
						Massimo giorni mancanti (%)
						<input
							type="number"
							min="0"
							max="30"
							step="5"
							value={c.maxMissingPercent}
							disabled={blocked || stale}
							onChange={(e) => update({ maxMissingPercent: Number(e.target.value) })}
						/>
					</label>
					<label>
						Metodo TDEE
						<select
							aria-label="Metodo TDEE"
							value={c.slope}
							disabled={blocked || stale}
							onChange={(e) => update({ slope: e.target.value as Criteria['slope'] })}
						>
							<option value="median">Mediana</option>
							<option value="regression">Regressione</option>
						</select>
					</label>
					{stale && <p role="alert">Criteri cambiati. Scarta la bozza.</p>}
					{m.notice && <p role="status">{m.notice}</p>}
					{m.uncertain ? (
						<Button
							disabled={m.saving}
							onClick={() =>
								void m.run().then((ok) => {
									if (ok) setDraft(null);
								})
							}
						>
							Riprova criteri
						</Button>
					) : (
						<div className="actions">
							<Button disabled={blocked || !draft} onClick={() => setDraft(null)}>
								Annulla
							</Button>
							<Button
								variant="primary"
								disabled={blocked || stale || !draft}
								onClick={async () => {
									if (form && (await m.run(form.token, form.criteria))) setDraft(null);
								}}
							>
								Salva criteri TDEE
							</Button>
						</div>
					)}
				</div>
			)}
			{r && q.data && <WeightSimulation key={q.data.token + day} day={day} intake={r.averageIntake} />}
			<a href="#nutrition">Apri diario e micronutrienti</a>
		</Panel>
	);
}
