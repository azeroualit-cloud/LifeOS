import { useFinancePrivate, maskedMoney } from '../../core/finance-privacy';
import { PrivateMoneyInput } from '../../ui/FinancePrivacyToggle';
import { useState } from 'react';
import { useQuery } from '../../core/useQuery';
import { useVersionedMutation } from '../../core/useVersionedMutation';
import { postJSON } from '../../core/transport';
import { Button, Panel } from '../../ui/primitives';
import { todayRome } from '../../core/format';
import { endpoint, isDrafts, mutateDraft, evaluateSaved, type DraftRule, type DraftCommand, type Observation } from './custom-api';
import type { AlertData } from './AlertsPage';
const record = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v);
const vars = {
	expense: { name: 'Spesa per categoria', periods: ['day', 'month', 'closed-month'] },
	budget: { name: 'Budget residuo', periods: ['month'] },
	magnesium: { name: 'Magnesio (%)', periods: ['day'] },
	potassium: { name: 'Potassio (%)', periods: ['day'] },
	protein: { name: 'Proteine (%)', periods: ['day'] },
};
type Var = keyof typeof vars;
interface Condition {
	variable: Var;
	period: string;
	category: string;
	comparison: string;
	threshold: string;
	sample: string;
}
const defaultCondition = (): Condition => ({
	variable: 'expense',
	period: 'month',
	category: '',
	comparison: 'gt',
	threshold: '',
	sample: '',
});
function isPreview(v: unknown): v is { result: string; notificationWrites: false } {
	return record(v) && ['match', 'no-match', 'unknown', 'invalid'].includes(String(v.result)) && v.notificationWrites === false;
}
export function RulePreview({ data }: { data: Pick<AlertData, 'clientScope' | 'catalog'> }) {
	const hidden = useFinancePrivate();
	const q = useQuery(endpoint, isDrafts);
	const [name, setName] = useState(''),
		[editing, setEditing] = useState<{ id: string; token: string } | null>(null),
		[deleting, setDeleting] = useState<{ rule: DraftRule; token: string } | null>(null),
		[day, setDay] = useState(todayRome),
		[observations, setObservations] = useState<Observation | null>(null),
		[evaluatedName, setEvaluatedName] = useState(''),
		[financialObservations, setFinancialObservations] = useState<boolean[]>([]),
		[realNotice, setRealNotice] = useState(''),
		[evaluating, setEvaluating] = useState(false);
	const mutation = useVersionedMutation(mutateDraft, q.refresh, q.data?.clientScope ?? null);
	const block = mutation.saving || mutation.uncertain || q.loading || !!q.error || !q.data;
	const locked = mutation.saving || mutation.uncertain;
	const stale = !!editing && !!q.data && editing.token !== q.data.token;
	const [operator, setOperator] = useState('all'),
		[conditions, setConditions] = useState<Condition[]>([defaultCondition()]),
		[result, setResult] = useState(''),
		[busy, setBusy] = useState(false);
	const categories = (q.data?.catalog ?? data.catalog)?.categories?.filter((c) => c.kind === 'expense' && !c.archived) ?? [];
	function reset() {
		setName('');
		setEditing(null);
		setConditions([defaultCondition()]);
		setOperator('all');
		setResult('');
	}
	function edit(r: DraftRule) {
		if (!q.data) return;
		setName(r.name);
		setEditing({ id: r.id, token: q.data.token });
		setOperator(r.operator);
		setConditions(
			r.conditions.map((c) => ({
				variable: c.variable as Var,
				period: c.period,
				category: c.category ?? '',
				comparison: c.comparison,
				threshold: c.threshold,
				sample: '',
			})),
		);
		setResult('');
	}
	async function saveDraft(command?: DraftCommand, token?: string) {
		if (!q.data) return;
		if (await mutation.run(token ?? editing?.token ?? q.data.token, command)) {
			setDeleting(null);
			reset();
		}
	}
	async function saveForm() {
		if (!q.data || stale || block || deleting || !name.trim()) return;
		const rule: DraftRule = {
			id: editing?.id ?? crypto.randomUUID(),
			name: name.trim(),
			operator: operator === 'any' ? 'any' : 'all',
			conditions: conditions.map(({ sample, category, ...c }) => (c.variable === 'expense' ? { ...c, category } : c)),
		};
		await saveDraft({ type: 'upsert', rule });
	}
	async function actual(r: DraftRule) {
		if (!q.data || evaluating || !day) return;
		setEvaluating(true);
		setEvaluatedName(r.name);
		setFinancialObservations(r.conditions.map((c) => c.variable === 'expense' || c.variable === 'budget'));
		setObservations(null);
		setRealNotice('');
		try {
			const v = await evaluateSaved(q.data.token, r.id, day, q.data.clientScope);
			if (v.status === 'applied') setObservations(v);
			else {
				setRealNotice('Configurazione cambiata. Rileggi prima di verificare.');
				q.refresh();
			}
		} catch {
			setRealNotice('Osservazioni non disponibili.');
		} finally {
			setEvaluating(false);
		}
	}
	function set(i: number, patch: Partial<Condition>) {
		setResult('');
		setConditions((old) => old.map((c, j) => (j === i ? { ...c, ...patch } : c)));
	}
	async function evaluate() {
		setBusy(true);
		setResult('');
		try {
			const r = await postJSON('/api/v2/alerts/preview', { operator, conditions }, isPreview, data.clientScope);
			setResult(
				(
					{
						match: 'La condizione scatta',
						'no-match': 'La condizione non scatta',
						unknown: 'Dato insufficiente',
						invalid: 'Controlla i campi',
					} as Record<string, string>
				)[r.result] ?? 'Controlla i campi',
			);
		} catch {
			setResult('Anteprima non disponibile');
		} finally {
			setBusy(false);
		}
	}
	return (
		<Panel title="Regole personalizzate · simulazione">
			<p className="muted">
				Prova IF con AND / OR. La verifica manuale non salva regole. Le bozze salvate possono leggere dati registrati; nessuna notifica
				viene inviata.
			</p>
			<div className="alert-draft-header">
				<label>
					Nome bozza
					<input value={name} onChange={(e) => setName(e.target.value)} maxLength={160} disabled={mutation.saving || mutation.uncertain} />
				</label>
				<div>
					<label htmlFor="rule-operator">Combinazione</label>
					<select
						id="rule-operator"
						disabled={locked}
						value={operator}
						onChange={(e) => {
							setOperator(e.target.value);
							setResult('');
						}}
					>
						<option value="all">Tutte (AND)</option>
						<option value="any">Almeno una (OR)</option>
					</select>
				</div>
			</div>
			{conditions.map((c, i) => (
				<fieldset className="alert-condition" key={i}>
					<legend>Condizione {i + 1}</legend>
					<div className="filter-grid">
						<div>
							<label htmlFor={`variable-${i}`}>Variabile</label>
							<select
								id={`variable-${i}`}
								disabled={locked}
								value={c.variable}
								onChange={(e) => {
									const variable = e.target.value as Var;
									set(i, { variable, period: vars[variable].periods[0]! });
								}}
							>
								{Object.entries(vars).map(([k, v]) => (
									<option key={k} value={k}>
										{v.name}
									</option>
								))}
							</select>
						</div>
						<div>
							<label htmlFor={`period-${i}`}>Periodo</label>
							<select id={`period-${i}`} disabled={locked} value={c.period} onChange={(e) => set(i, { period: e.target.value })}>
								{vars[c.variable].periods.map((p) => (
									<option value={p} key={p}>
										{p === 'day' ? 'Giorno' : p === 'month' ? 'Mese corrente' : 'Ultimo mese concluso'}
									</option>
								))}
							</select>
						</div>
						{c.variable === 'expense' && (
							<div>
								<label htmlFor={`category-${i}`}>Categoria</label>
								<select id={`category-${i}`} disabled={locked} value={c.category} onChange={(e) => set(i, { category: e.target.value })}>
									<option value="">Seleziona</option>
									{categories.map((x) => (
										<option key={x.id} value={x.id}>
											{x.name}
										</option>
									))}
								</select>
							</div>
						)}
						<div>
							<label htmlFor={`comparison-${i}`}>Confronto</label>
							<select
								id={`comparison-${i}`}
								disabled={locked}
								value={c.comparison}
								onChange={(e) => set(i, { comparison: e.target.value })}
							>
								<option value="gt">Maggiore di</option>
								<option value="lt">Minore di</option>
								<option value="gte">Maggiore o uguale</option>
								<option value="lte">Minore o uguale</option>
							</select>
						</div>
						<div className="alert-condition-values">
							<label>
								Soglia
								<PrivateMoneyInput
									sensitive={c.variable === 'expense' || c.variable === 'budget'}
									disabled={locked}
									inputMode="decimal"
									value={c.threshold}
									onChange={(e) => set(i, { threshold: e.target.value })}
								/>
							</label>
							<label>
								Valore di prova
								<PrivateMoneyInput
									sensitive={c.variable === 'expense' || c.variable === 'budget'}
									disabled={locked}
									inputMode="decimal"
									value={c.sample}
									onChange={(e) => set(i, { sample: e.target.value })}
								/>
							</label>
						</div>
					</div>
					{conditions.length > 1 && (
						<Button disabled={locked} onClick={() => setConditions((old) => old.filter((_, j) => j !== i))}>
							Rimuovi condizione
						</Button>
					)}
				</fieldset>
			))}
			<p className="muted">Ultime X ore non disponibili: il registro Finanza usa date civili, non orari.</p>
			<div className="actions">
				<Button disabled={locked || conditions.length >= 3} onClick={() => setConditions((old) => [...old, defaultCondition()])}>
					Aggiungi condizione
				</Button>
				<Button variant="primary" disabled={busy || locked} onClick={() => void evaluate()}>
					Verifica regola
				</Button>
			</div>
			{result && <p role="status">{result}</p>}
			{q.loading && <p role="status">Caricamento bozze.</p>}
			{q.error && (
				<>
					<p role="alert">{q.error}</p>
					<Button onClick={q.refresh}>Riprova bozze</Button>
				</>
			)}
			{stale && <p role="alert">La configurazione è cambiata. Annulla e riapri la bozza.</p>}
			{mutation.notice && <p role="status" data-state-tone={mutation.noticeTone}>{mutation.notice}</p>}
			{mutation.uncertain && (
				<Button disabled={mutation.saving} onClick={() => void saveDraft()}>
					Riprova bozza
				</Button>
			)}
			<div className="actions">
				<Button
					disabled={
						block || stale || !name.trim() || conditions.some((c) => !c.threshold.trim() || (c.variable === 'expense' && !c.category))
					}
					variant="primary"
					onClick={() => void saveForm()}
				>
					Salva bozza
				</Button>
				{editing && (
					<Button disabled={mutation.saving || mutation.uncertain} onClick={reset}>
						Annulla modifica bozza
					</Button>
				)}
			</div>
			{!q.loading && q.data && (
				<div className="nutrition-stack">
					<h3>Bozze salvate</h3>
					<label>
						Giorno verifica
						<input
							type="date"
							value={day}
							max={todayRome()}
							disabled={evaluating}
							onChange={(e) => {
								setDay(e.target.value);
								setObservations(null);
								setRealNotice('');
							}}
						/>
					</label>
					{q.data.rules.length === 0 && <p className="muted">Nessuna bozza salvata.</p>}
					{q.data.rules.map((r) => (
						<div className="category-row" key={r.id}>
							<div>
								<strong>{r.name}</strong>
								<p className="muted">
									{r.conditions.length} condizioni · {r.operator === 'all' ? 'AND' : 'OR'} · Non attiva
								</p>
							</div>
							<div className="actions">
								<Button disabled={evaluating || block || !day} aria-label={'Valuta ' + r.name} onClick={() => void actual(r)}>
									Valuta
								</Button>
								<Button disabled={block} aria-label={'Modifica ' + r.name} onClick={() => edit(r)}>
									Modifica
								</Button>
								<Button disabled={block} aria-label={'Elimina ' + r.name} onClick={() => setDeleting({ rule: r, token: q.data!.token })}>
									Elimina
								</Button>
							</div>
						</div>
					))}
					{deleting && (
						<div className="actions">
							<p>Eliminare {deleting.rule.name}?</p>
							<Button disabled={mutation.saving || mutation.uncertain} onClick={() => setDeleting(null)}>
								Annulla
							</Button>
							<Button
								disabled={block || deleting.token !== q.data.token}
								onClick={() => void saveDraft({ type: 'delete', id: deleting.rule.id }, deleting.token)}
							>
								Conferma eliminazione bozza
							</Button>
						</div>
					)}
					{evaluating && <p role="status">Lettura osservazioni.</p>}
					{realNotice && <p role="alert">{realNotice}</p>}
					{observations && (
						<div aria-live="polite">
							<p role="status">
								{
									{
										match: 'La condizione scatta sui dati registrati.',
										'no-match': 'La condizione non scatta sui dati registrati.',
										unknown: 'Dati insufficienti.',
										invalid: 'Regola non valida.',
									}[observations.result]
								}
							</p>
							<p className="muted">
								{evaluatedName} · Dati registrati al {observations.day}, non una notifica.
							</p>
							{observations.observations.map((o, i) => (
								<p key={i}>
									{o.label} · {o.value === null ? 'Non disponibile' : hidden && financialObservations[i] !== false ? maskedMoney : o.value}
									{o.reason && <small> ({o.reason})</small>}
								</p>
							))}
						</div>
					)}
				</div>
			)}
		</Panel>
	);
}
