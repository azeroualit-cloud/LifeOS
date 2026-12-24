import { useState } from 'react';
import { useQuery } from '../../core/useQuery';
import { postJSON } from '../../core/transport';
import { Button, Panel } from '../../ui/primitives';
import { money, currentMonth } from '../../core/format';
interface AlertData {
	month: string;
	clientScope: string;
	rules: Record<string, unknown>[];
	log: { id: string; title: string; body: string; at: string }[];
	attention: {
		reference: string | null;
		focused: { id: string; name: string; actualCents: number; averageCents: number; deltaCents: number; observations: number }[];
	};
	catalog?: { categories: { id: string; name: string; kind: string; archived: boolean }[] };
	notificationWrites: false;
}
const record = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v);
function isAlertData(v: unknown): v is AlertData {
	return (
		record(v) &&
		typeof v.clientScope === 'string' &&
		Array.isArray(v.rules) &&
		Array.isArray(v.log) &&
		record(v.attention) &&
		Array.isArray(v.attention.focused) &&
		v.notificationWrites === false
	);
}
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
function RulePreview({ data }: { data: AlertData }) {
	const [operator, setOperator] = useState('all'),
		[conditions, setConditions] = useState<Condition[]>([defaultCondition()]),
		[result, setResult] = useState(''),
		[busy, setBusy] = useState(false);
	const categories = data.catalog?.categories?.filter((c) => c.kind === 'expense' && !c.archived) ?? [];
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
			<p className="muted">Prova IF con AND / OR. Non salva regole né invia avvisi.</p>
			<div>
				<label htmlFor="rule-operator">Combinazione</label>
				<select
					id="rule-operator"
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
			{conditions.map((c, i) => (
				<fieldset key={i}>
					<legend>Condizione {i + 1}</legend>
					<div className="filter-grid">
						<div>
							<label htmlFor={`variable-${i}`}>Variabile</label>
							<select
								id={`variable-${i}`}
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
							<select id={`period-${i}`} value={c.period} onChange={(e) => set(i, { period: e.target.value })}>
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
								<select id={`category-${i}`} value={c.category} onChange={(e) => set(i, { category: e.target.value })}>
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
							<select id={`comparison-${i}`} value={c.comparison} onChange={(e) => set(i, { comparison: e.target.value })}>
								<option value="gt">Maggiore di</option>
								<option value="lt">Minore di</option>
								<option value="gte">Maggiore o uguale</option>
								<option value="lte">Minore o uguale</option>
							</select>
						</div>
						<label>
							Soglia
							<input inputMode="decimal" value={c.threshold} onChange={(e) => set(i, { threshold: e.target.value })} />
						</label>
						<label>
							Valore di prova
							<input inputMode="decimal" value={c.sample} onChange={(e) => set(i, { sample: e.target.value })} />
						</label>
					</div>
					{conditions.length > 1 && (
						<Button onClick={() => setConditions((old) => old.filter((_, j) => j !== i))}>Rimuovi condizione</Button>
					)}
				</fieldset>
			))}
			<p className="muted">Ultime X ore non disponibili: il registro Finanza usa date civili, non orari.</p>
			<div className="actions">
				<Button disabled={conditions.length >= 3} onClick={() => setConditions((old) => [...old, defaultCondition()])}>
					Aggiungi condizione
				</Button>
				<Button variant="primary" disabled={busy} onClick={() => void evaluate()}>
					Verifica regola
				</Button>
			</div>
			{result && <p role="status">{result}</p>}
		</Panel>
	);
}
export default function AlertsPage() {
	const [month, setMonth] = useState(currentMonth),
		{ data, loading, error, refresh } = useQuery('/api/v2/alerts?' + new URLSearchParams({ month }), isAlertData);
	return (
		<main className="page">
			<header className="page-header">
				<div>
					<p className="eyebrow">Attenzione</p>
					<h1>Avvisi</h1>
				</div>
				<div className="actions">
					<label>
						Mese
						<input
							type="month"
							value={month}
							onChange={(e) => {
								if (e.target.value) setMonth(e.target.value);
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
					<Panel title="Spese da tenere d'occhio">
						{data.attention.reference ? (
							<p className="muted">Riferimento: {data.attention.reference}. Confronto solo su mesi osservati.</p>
						) : (
							<p className="muted">Dati insufficienti per il confronto.</p>
						)}
						{data.attention.focused.map((c) => (
							<div className="category-row" key={c.id}>
								<div>
									<strong>{c.name}</strong>
									<p className="muted">
										Media {money(c.averageCents)} · {c.observations} mesi
									</p>
								</div>
								<strong>{money(c.actualCents)}</strong>
							</div>
						))}
						{data.attention.reference && !data.attention.focused.length && <p>Nessun andamento da segnalare nei dati disponibili.</p>}
					</Panel>
					<div className="catalog-grid">
						<Panel title="Regole esistenti">
							{data.rules.length ? (
								data.rules.map((r, i) => (
									<div className="category-row" key={String(r.id ?? i)}>
										<strong>{String(r.title ?? r.name ?? r.type ?? 'Regola')}</strong>
										<small>{r.enabled === false ? 'Disattiva' : r.enabled === true ? 'Attiva' : 'Stato non disponibile'}</small>
									</div>
								))
							) : (
								<p>Nessuna regola registrata.</p>
							)}
							<p className="muted">Configurazione in sola lettura in questa anteprima.</p>
						</Panel>
						<Panel title="Registro avvisi">
							{data.log.length ? (
								data.log.map((r) => (
									<div className="category-row" key={r.id}>
										<div>
											<strong>{r.title}</strong>
											<p>{r.body}</p>
											<small>{r.at}</small>
										</div>
									</div>
								))
							) : (
								<p>Nessun avviso registrato.</p>
							)}
						</Panel>
					</div>
					<RulePreview data={data} />
				</>
			)}
		</main>
	);
}
