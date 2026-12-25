import { PrivateMoneyInput } from '../../ui/FinancePrivacyToggle';
import { useId, useState } from 'react';
import { nonnegative } from '../../core/dto';
import { Button, Panel } from '../../ui/primitives';
import { defaultParams, types, type Rule, type AlertCategory } from './alert-settings-api';
const prayers = [
	['fajr', 'Fajr'],
	['sunrise', 'Shuruq'],
	['dhuhr', 'Dhuhr'],
	['asr', 'Asr'],
	['maghrib', 'Maghrib'],
	['isha', 'Isha'],
];
const days = ['Lun', 'Mar', 'Mer', 'Gio', 'Ven', 'Sab', 'Dom'];
export function AlertRuleEditor({
	initial,
	categories,
	disabled,
	cancelDisabled,
	onSave,
	onCancel,
}: {
	initial: Rule;
	categories: AlertCategory[];
	disabled: boolean;
	cancelDisabled: boolean;
	onSave: (rule: Rule) => void;
	onCancel: () => void;
}) {
	const amountMessageId = useId();
	const [draft, setDraft] = useState({
		...initial,
		name: initial.name ?? initial.title ?? '',
		params: { ...defaultParams(initial.type ?? ''), ...initial.params },
		time: initial.time ?? '09:00',
		delivery: initial.delivery ?? 'sound',
		enabled: initial.enabled !== false,
	});
	const definition = types[draft.type ?? ''];
	const setParam = (key: string, value: unknown) => setDraft((d) => ({ ...d, params: { ...d.params, [key]: value } }));
	function changeType(type: string) {
		setDraft((d) => ({ ...d, type, params: defaultParams(type) }));
	}
	const chosenDays = draft.days?.length ? draft.days : [1, 2, 3, 4, 5, 6, 7];
	const selected = Array.isArray(draft.params.prayers) ? (draft.params.prayers as string[]) : [];
	const amountError = definition?.fields.some((f) => f.key === 'amount') && !nonnegative(draft.params.amount);
	const valid =
		!!definition &&
		!amountError &&
		draft.name.trim().length > 0 &&
		(draft.type !== 'categoryOver' ||
			(typeof draft.params.categoryId === 'string' && categories.some((c) => c.id === draft.params.categoryId && !c.archived))) &&
		definition.fields.every((f) => !f.number || (typeof draft.params[f.key] === 'number' && Number.isFinite(draft.params[f.key])));
	return (
		<Panel title="Editor regola">
			<div className="nutrition-stack">
				<label>
					Nome regola
					<input
						value={draft.name}
						maxLength={160}
						onChange={(e) => setDraft((d) => ({ ...d, name: e.target.value }))}
						disabled={disabled}
					/>
				</label>
				<label>
					Tipo regola
					<select aria-label="Tipo regola" value={draft.type ?? ''} onChange={(e) => changeType(e.target.value)} disabled={disabled}>
						{Object.entries(types).map(([k, v]) => (
							<option key={k} value={k}>
								{v.label}
							</option>
						))}
					</select>
				</label>
				{draft.type === 'categoryOver' && (
					<label>
						Categoria regola
						<select
							aria-label="Categoria regola"
							value={String(draft.params.categoryId ?? '')}
							onChange={(e) => setParam('categoryId', e.target.value)}
							disabled={disabled}
						>
							<option value="">Seleziona</option>
							{categories
								.filter((c) => c.kind === 'expense' && !c.archived)
								.map((c) => (
									<option key={c.id} value={c.id}>
										{c.name}
									</option>
								))}
						</select>
					</label>
				)}
				{definition?.fields.map((f) => (
					<label key={f.key}>
						{f.label}
						{f.choices ? (
							<select
								aria-label={f.label}
								value={String(draft.params[f.key] ?? f.initial)}
								onChange={(e) => setParam(f.key, f.number ? Number(e.target.value) : e.target.value)}
								disabled={disabled}
							>
								{f.choices.map(([k, label]) => (
									<option value={k} key={k}>
										{label}
									</option>
								))}
							</select>
						) : (
							<PrivateMoneyInput
								sensitive={f.key === 'amount'}
								aria-label={f.key === 'amount' ? f.label : undefined}
								aria-invalid={f.key === 'amount' && amountError ? true : undefined}
								aria-describedby={f.key === 'amount' && amountError ? amountMessageId : undefined}
								type={f.number ? 'number' : 'text'}
								step={f.number ? 'any' : undefined}
								value={String(draft.params[f.key] ?? '')}
								onChange={(e) => setParam(f.key, f.number && e.target.value !== '' ? Number(e.target.value) : e.target.value)}
								disabled={disabled}
							/>
						)}
						{f.key === 'amount' && amountError && (
							<small id={amountMessageId}>Inserisci una soglia in euro maggiore o uguale a zero.</small>
						)}
					</label>
				))}
				{definition?.timed && (
					<>
						<label>
							Ora avviso
							<input
								type="time"
								value={draft.time}
								onChange={(e) => setDraft((d) => ({ ...d, time: e.target.value }))}
								disabled={disabled}
							/>
						</label>
						<div className="actions" role="group" aria-label="Giorni avviso">
							{days.map((label, i) => (
								<Button
									key={i}
									variant={chosenDays.includes(i + 1) ? 'primary' : 'secondary'}
									aria-pressed={chosenDays.includes(i + 1)}
									disabled={disabled}
									onClick={() =>
										setDraft((d) => ({
											...d,
											days: chosenDays.includes(i + 1)
												? chosenDays.length === 1
													? chosenDays
													: chosenDays.filter((n) => n !== i + 1)
												: [...chosenDays, i + 1].sort(),
										}))
									}
								>
									{label}
								</Button>
							))}
						</div>
					</>
				)}
				{draft.type === 'prayerTimes' && (
					<div className="actions" role="group" aria-label="Preghiere">
						{prayers.map(([key, label]) => (
							<Button
								key={key}
								aria-pressed={selected.includes(key!)}
								disabled={disabled}
								variant={selected.includes(key!) ? 'primary' : 'secondary'}
								onClick={() => setParam('prayers', selected.includes(key!) ? selected.filter((x) => x !== key) : [...selected, key])}
							>
								{label}
							</Button>
						))}
					</div>
				)}
				<label>
					Consegna
					<select
						aria-label="Consegna"
						value={draft.delivery}
						onChange={(e) => setDraft((d) => ({ ...d, delivery: e.target.value }))}
						disabled={disabled}
					>
						<option value="sound">Con suono</option>
						<option value="silent">Senza suono</option>
						<option value="quiet">Discreta</option>
					</select>
				</label>
				<label className="actions">
					<input
						type="checkbox"
						checked={draft.enabled}
						onChange={(e) => setDraft((d) => ({ ...d, enabled: e.target.checked }))}
						disabled={disabled}
					/>
					Regola attiva
				</label>
				<div className="actions">
					<Button disabled={cancelDisabled} onClick={onCancel}>
						Annulla
					</Button>
					<Button
						variant="primary"
						disabled={disabled || !valid}
						onClick={() => {
							if (!disabled && valid) onSave(draft);
						}}
					>
						Salva regola
					</Button>
				</div>
			</div>
		</Panel>
	);
}
