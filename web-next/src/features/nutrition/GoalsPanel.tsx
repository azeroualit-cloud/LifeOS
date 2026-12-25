import { useState, useRef } from 'react';
import { useQuery } from '../../core/useQuery';
import { postJSON, RejectedMutation } from '../../core/transport';
import { Button, Panel } from '../../ui/primitives';
import { NativeValidatedInput } from '../../ui/NativeValidatedInput';
import type { Nutrient } from './api';
const path = '/api/v2/nutrition/goals';
const record = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v);
interface GoalData {
	goals: Record<string, unknown>;
	targets: Record<string, unknown>;
	modified: number;
	token: string;
	clientScope: string;
}
const decode = (v: unknown): v is GoalData =>
	record(v) &&
	record(v.goals) &&
	record(v.targets) &&
	typeof v.token === 'string' &&
	typeof v.clientScope === 'string' &&
	typeof v.modified === 'number';
const response = (v: unknown): v is { status: 'applied' | 'stale' } => record(v) && (v.status === 'applied' || v.status === 'stale');
const numeric = (v: unknown, fallback: number) => (typeof v === 'number' ? String(v) : String(fallback));
function GoalsForm({
	data,
	nutrients,
	onSaved,
	onCancel,
	onReload,
}: {
	data: GoalData;
	nutrients: Nutrient[];
	onSaved: () => void;
	onCancel: () => void;
	onReload: () => void;
}) {
	const doc = data.goals;
	const [mode, setMode] = useState(doc.calorieMode === 'fixed' ? 'fixed' : 'tdee'),
		[fixed, setFixed] = useState(numeric(doc.fixedCalories, 2450)),
		[adjust, setAdjust] = useState(numeric(doc.adjustment, -300)),
		[proteinUnit, setProteinUnit] = useState(doc.proteinUnit === 'grams' ? 'grams' : 'perKG'),
		[protein, setProtein] = useState(numeric(doc.protein, 2)),
		[fatUnit, setFatUnit] = useState(doc.fatUnit === 'grams' ? 'grams' : 'perKG'),
		[fat, setFat] = useState(numeric(doc.fat, 0.9)),
		[fibre, setFibre] = useState(numeric(doc.fibre, 30));
	const [micro, setMicro] = useState<Record<string, string>>(() =>
		record(doc.micro)
			? Object.fromEntries(
					Object.entries(doc.micro)
						.filter(([, v]) => typeof v === 'number')
						.map(([k, v]) => [k, String(v)]),
				)
			: {},
	);
	const [saving, setSaving] = useState(false),
		[notice, setNotice] = useState(''),
		[stale, setStale] = useState(false),
		[uncertain, setUncertain] = useState(false);
	const busy = useRef(false),
		pending = useRef<{ expectedToken: string; goals: Record<string, unknown> } | null>(null);
	const disabled = saving || stale || uncertain;
	async function save() {
		if (busy.current || stale) return;
		if (!pending.current) {
			pending.current = {
				expectedToken: data.token,
				goals: {
					calorieMode: mode,
					fixedCalories: Number(fixed),
					adjustment: Number(adjust),
					proteinUnit,
					protein: Number(protein),
					fatUnit,
					fat: Number(fat),
					fibre: Number(fibre),
					micro: Object.fromEntries(
						Object.entries(micro)
							.filter(([, v]) => v.trim())
							.map(([k, v]) => [k, Number(v)]),
					),
				},
			};
		}
		busy.current = true;
		setSaving(true);
		setNotice('');
		try {
			const r = await postJSON(path, pending.current, response, data.clientScope);
			pending.current = null;
			setUncertain(false);
			if (r.status === 'applied') onSaved();
			else {
				setStale(true);
				setNotice('Gli obiettivi sono cambiati su un altro client. La bozza resta visibile; rileggi prima di salvare.');
			}
		} catch (e) {
			if (e instanceof RejectedMutation) {
				pending.current = null;
				setUncertain(false);
				setNotice('Valori rifiutati. Controlla i campi.');
			} else {
				setUncertain(true);
				setNotice('Salvataggio non confermato. Riprova lo stesso invio.');
			}
		} finally {
			busy.current = false;
			setSaving(false);
		}
	}
	return (
		<form
			onSubmit={(e) => {
				e.preventDefault();
				void save();
			}}
		>
			<p className="muted">
				{data.modified === 0
					? 'Nessun obiettivo condiviso salvato. Questi sono i valori iniziali dell’app: modifica e conferma.'
					: 'Obiettivi condivisi con iPhone. I valori per kg o TDEE richiedono dati sincronizzati compatibili.'}
			</p>
			<div className="nutrition-goal-grid">
				<label>
					Metodo calorie
					<select value={mode} onChange={(e) => setMode(e.target.value === 'fixed' ? 'fixed' : 'tdee')} disabled={disabled}>
						<option value="tdee">TDEE + variazione</option>
						<option value="fixed">Calorie fisse</option>
					</select>
				</label>
				{mode === 'fixed' ? (
					<label>
						Calorie fisse
						<NativeValidatedInput
							key="fixed"
							aria-label="Calorie fisse"
							inputMode="numeric"
							type="number"
							min="800"
							max="6000"
							step="1"
							required
							value={fixed}
							onChange={(e) => setFixed(e.target.value)}
							disabled={disabled}
						/>
					</label>
				) : (
					<label>
						Variazione TDEE (kcal)
						<NativeValidatedInput
							key="tdee"
							aria-label="Variazione TDEE (kcal)"
							inputMode="text"
							type="number"
							min="-1500"
							max="1500"
							step="1"
							required
							value={adjust}
							onChange={(e) => setAdjust(e.target.value)}
							disabled={disabled}
						/>
					</label>
				)}
				<label>
					Unità proteine
					<select value={proteinUnit} onChange={(e) => setProteinUnit(e.target.value === 'grams' ? 'grams' : 'perKG')} disabled={disabled}>
						<option value="grams">g</option>
						<option value="perKG">g/kg</option>
					</select>
				</label>
				<label>
					Proteine obiettivo
					<NativeValidatedInput
						aria-label="Proteine obiettivo"
						inputMode="decimal"
						type="number"
						min="0"
						max="2000"
						step="any"
						required
						value={protein}
						onChange={(e) => setProtein(e.target.value)}
						disabled={disabled}
					/>
				</label>
				<label>
					Unità grassi
					<select value={fatUnit} onChange={(e) => setFatUnit(e.target.value === 'grams' ? 'grams' : 'perKG')} disabled={disabled}>
						<option value="grams">g</option>
						<option value="perKG">g/kg</option>
					</select>
				</label>
				<label>
					Grassi obiettivo
					<NativeValidatedInput
						aria-label="Grassi obiettivo"
						inputMode="decimal"
						type="number"
						min="0"
						max="2000"
						step="any"
						required
						value={fat}
						onChange={(e) => setFat(e.target.value)}
						disabled={disabled}
					/>
				</label>
				<label>
					Fibre obiettivo (g)
					<NativeValidatedInput
						aria-label="Fibre obiettivo (g)"
						inputMode="decimal"
						type="number"
						min="0.001"
						max="1000"
						step="any"
						required
						value={fibre}
						onChange={(e) => setFibre(e.target.value)}
						disabled={disabled}
					/>
				</label>
			</div>
			<p className="muted">Carboidrati: calorie rimanenti dopo proteine e grassi.</p>
			<details>
				<summary>Obiettivi micronutrienti</summary>
				<p className="muted">Un campo vuoto usa il riferimento condiviso. I valori sono obiettivi personali, non indicazioni cliniche.</p>
				<div className="nutrition-goal-grid">
					{nutrients.map((n) => (
						<label key={n.key}>
							{n.name} ({n.unit})
							<NativeValidatedInput
								inputMode="decimal"
								aria-label={n.name + ' obiettivo'}
								type="number"
								min="0.000001"
								step="any"
								placeholder={String(n.goal ?? '')}
								value={micro[n.key] ?? ''}
								onChange={(e) => setMicro((old) => ({ ...old, [n.key]: e.target.value }))}
								disabled={disabled}
							/>
						</label>
					))}
				</div>
			</details>
			{notice && <p role="alert">{notice}</p>}
			<div className="actions">
				<Button type="submit" variant="primary" disabled={disabled}>
					Salva obiettivi
				</Button>
				{uncertain && (
					<Button type="button" disabled={saving} onClick={() => void save()}>
						Riprova invio
					</Button>
				)}
				{stale && (
					<Button type="button" onClick={onReload}>
						Rileggi obiettivi
					</Button>
				)}
				<Button type="button" disabled={saving || uncertain} onClick={onCancel}>
					Annulla
				</Button>
			</div>
		</form>
	);
}
export function GoalsPanel({ nutrients, onSaved, onCancel }: { nutrients: Nutrient[]; onSaved: () => void; onCancel: () => void }) {
	const q = useQuery(path, decode);
	return (
		<Panel title="Obiettivi nutrizionali">
			{q.error ? (
				<>
					<p role="alert">{q.error}</p>
					<Button onClick={q.refresh}>Riprova lettura</Button>
					<Button onClick={onCancel}>Annulla</Button>
				</>
			) : q.loading || !q.data ? (
				<p role="status">Caricamento obiettivi...</p>
			) : (
				<GoalsForm key={q.data.token} data={q.data} nutrients={nutrients} onSaved={onSaved} onCancel={onCancel} onReload={q.refresh} />
			)}
		</Panel>
	);
}
