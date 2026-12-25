import { useId, useState } from 'react';
import { Button, Panel } from '../../ui/primitives';
import type { DiaryCommand, DiaryEntry } from './api';
export type ManualEditing = { mode: 'manual-create' } | { mode: 'manual-edit'; entry: DiaryEntry };
const labels = {
	name: 'Nome voce',
	protein: 'Proteine (g)',
	carbohydrate: 'Carboidrati (g)',
	fat: 'Grassi (g)',
	fibre: 'Fibre (g)',
	calories: 'Calorie (kcal)',
} as const;
export function ManualDiaryEditor({
	editor,
	day,
	disabled,
	submitDisabled,
	onSave,
	onCancel,
}: {
	editor: ManualEditing;
	day: string;
	disabled: boolean;
	submitDisabled: boolean;
	onSave: (c: DiaryCommand) => void;
	onCancel: () => void;
}) {
	const messageId = useId();
	const entry = editor.mode === 'manual-edit' ? editor.entry : null,
		[name, setName] = useState(entry?.name ?? ''),
		[fields, setFields] = useState({
			protein: entry?.protein.toString() ?? '0',
			carbohydrate: entry?.carbohydrate.toString() ?? '0',
			fat: entry?.fat.toString() ?? '0',
			fibre: entry?.fibre?.toString() ?? '',
			calories: typeof entry?.app.labelCalories === 'number' ? String(entry.app.labelCalories) : '',
		}),
		[time, setTime] = useState('12:00');
	const num = (s: string) => (s.trim() === '' ? null : Number(s.replace(',', '.'))),
		p = num(fields.protein),
		c = num(fields.carbohydrate),
		f = num(fields.fat),
		fibre = num(fields.fibre),
		calories = num(fields.calories);
	const inRange = (v: number | null, max: number) => v !== null && Number.isFinite(v) && v >= 0 && v <= max,
		macroError = 'Inserisci un valore tra 0 e 10.000 g.',
		errors = {
			protein: inRange(p, 10000) ? null : macroError,
			carbohydrate: inRange(c, 10000) ? null : macroError,
			fat: inRange(f, 10000) ? null : macroError,
			fibre: fibre === null || inRange(fibre, 10000) ? null : 'Inserisci un valore tra 0 e 10.000 g o lascia vuoto.',
			calories: calories === null || inRange(calories, 100000) ? null : 'Inserisci un valore tra 0 e 100.000 kcal o lascia vuoto.',
		},
		fieldErrors = Object.values(errors).some(Boolean),
		energyError = !fieldErrors && (calories ?? (p ?? 0) * 4 + (c ?? 0) * 4 + (f ?? 0) * 9) > 100000,
		valid = !fieldErrors && !energyError;
	const description = (k: keyof typeof fields) =>
		[errors[k] && `${messageId}-${k}`, energyError && k !== 'fibre' && `${messageId}-energy`].filter(Boolean).join(' ') || undefined;
	function save() {
		if (disabled || submitDisabled || !valid || p === null || c === null || f === null) return;
		const base = { requestId: crypto.randomUUID(), name, protein: p, carbohydrate: c, fat: f, fibre, calories };
		onSave(
			entry ? { ...base, type: 'edit_manual', id: entry.id, expectedToken: entry.token } : { ...base, type: 'create_manual', day, time },
		);
	}
	return (
		<Panel title={entry ? 'Modifica macro' : 'Macro a mano'}>
			<form
				onSubmit={(e) => {
					e.preventDefault();
					save();
				}}
			>
				<div className="nutrition-goal-grid">
					<label>
						{labels.name}
						<input value={name} maxLength={160} onChange={(e) => setName(e.target.value)} disabled={disabled} />
					</label>
					{(Object.keys(fields) as (keyof typeof fields)[]).map((k) => (
						<label key={k}>
							{labels[k]}
							<input
								aria-label={labels[k]}
								aria-invalid={errors[k] ? true : undefined}
								aria-describedby={description(k)}
								inputMode="decimal"
								value={fields[k]}
								onChange={(e) => setFields((old) => ({ ...old, [k]: e.target.value }))}
								disabled={disabled}
							/>
							{errors[k] && <small id={`${messageId}-${k}`}>{errors[k]}</small>}
						</label>
					))}
					{!entry && (
						<label>
							Ora
							<input type="time" required value={time} onChange={(e) => setTime(e.target.value)} disabled={disabled} />
						</label>
					)}
				</div>
				{energyError && (
					<p id={`${messageId}-energy`}>Il calcolo 4/4/9 supera 100.000 kcal. Riduci i macro o inserisci le calorie dichiarate.</p>
				)}
				<p className="muted">Lascia calorie vuote per il calcolo 4/4/9. Fibre vuote restano non dichiarate; zero è un valore effettivo.</p>
				<div className="actions">
					<Button type="submit" variant="primary" disabled={disabled || submitDisabled || !valid}>
						{entry ? 'Salva macro' : 'Registra macro'}
					</Button>
					<Button type="button" disabled={disabled} onClick={onCancel}>
						Annulla
					</Button>
				</div>
			</form>
		</Panel>
	);
}
