import { useState } from 'react';
import { Button } from '../../../ui/primitives';
import { availableTypes, type PersonalDetail, type PersonalEntry, type PersonalValue, type PersonalCommand } from './api';
import { PersonalFields } from './PersonalFields';
export function PersonalEditor({
	data,
	entry,
	day,
	disabled,
	onSave,
	onCancel,
}: {
	data: PersonalDetail;
	entry: PersonalEntry | null;
	day: string;
	disabled: boolean;
	onSave: (cmd: PersonalCommand) => void;
	onCancel: () => void;
}) {
	const types = availableTypes(data),
		[date, setDate] = useState(entry?.day ?? day),
		[time, setTime] = useState(entry?.time ?? ''),
		[type, setType] = useState(entry?.type ?? types.find((t) => !t.archived)?.id ?? 'incontro'),
		[people, setPeople] = useState((entry?.people ?? (entry?.person ? [entry.person] : [])).join(', ')),
		[note, setNote] = useState(entry?.note ?? ''),
		[values, setValues] = useState<Record<string, PersonalValue>>(entry?.values ?? {});
	const chosen = types.find((t) => t.id === type),
		peopleMode = chosen?.people ?? 'optional',
		names = [
			...new Set(
				people
					.split(',')
					.map((p) => p.trim())
					.filter(Boolean),
			),
		],
		invalid = !date || !type || (peopleMode === 'required' && !names.length);
	function save() {
		if (invalid) return;
		const fields = { day: date, type, time, people: peopleMode === 'none' && !entry ? [] : names, note, values };
		const base = { requestId: crypto.randomUUID(), expectedToken: data.expectedToken, expectedTypeToken: data.expectedTypeToken };
		onSave(entry ? { ...base, type: 'update', id: entry.id, patch: fields } : { ...base, type: 'add', entry: fields });
	}
	return (
		<form
			className="personal-editor"
			onSubmit={(e) => {
				e.preventDefault();
				save();
			}}
		>
			<div className="filter-grid">
				<label>
					Data personale
					<input type="date" value={date} onChange={(e) => setDate(e.target.value)} required disabled={disabled} />
				</label>
				<label>
					Ora (facoltativa)
					<input type="time" value={time} onChange={(e) => setTime(e.target.value)} disabled={disabled} />
				</label>
			</div>
			<label>
				Tipo incontro
				<select aria-label="Tipo incontro" value={type} onChange={(e) => setType(e.target.value)} disabled={disabled}>
					{!types.some((t) => t.id === type) && <option value={type}>{type} (storico)</option>}
					{types
						.filter((t) => !t.archived || t.id === type)
						.map((t) => (
							<option key={t.id} value={t.id}>
								{t.name}
							</option>
						))}
				</select>
			</label>
			{peopleMode !== 'none' && (
				<label>
					{peopleMode === 'required' ? 'Persone (obbligatorie)' : 'Persone (facoltative)'}
					<input value={people} onChange={(e) => setPeople(e.target.value)} placeholder="Nomi separati da virgola" disabled={disabled} />
				</label>
			)}
			<PersonalFields
				type={chosen}
				values={values}
				disabled={disabled}
				onChange={(id, v) =>
					setValues((old) => {
						const next = { ...old };
						if (v === undefined) delete next[id];
						else next[id] = v;
						return next;
					})
				}
			/>
			<label>
				Nota personale
				<textarea rows={2} maxLength={400} value={note} onChange={(e) => setNote(e.target.value)} disabled={disabled} />
			</label>
			<div className="actions">
				<Button type="submit" variant="primary" disabled={disabled || invalid}>
					Salva incontro personale
				</Button>
				<Button type="button" onClick={onCancel} disabled={disabled}>
					Annulla
				</Button>
			</div>
		</form>
	);
}
