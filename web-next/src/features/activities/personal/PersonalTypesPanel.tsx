import { useState } from 'react';
import { Button } from '../../../ui/primitives';
import {
	availableTypes,
	type PersonalType,
	type PersonalDetail,
	type PersonalCommand,
	type PersonalField,
	type TypeOperation,
} from './api';

function TypeForm({
	source,
	disabled,
	onSave,
	onCancel,
}: {
	source: PersonalType | null;
	disabled: boolean;
	onSave: (t: PersonalType) => void;
	onCancel: () => void;
}) {
	const [id] = useState(source?.id ?? crypto.randomUUID()),
		[name, setName] = useState(source?.name ?? ''),
		[people, setPeople] = useState(source?.people ?? 'optional'),
		[color, setColor] = useState(source?.color ?? 'violet'),
		[fields, setFields] = useState<PersonalField[]>(source?.fields ?? []);
	const setField = (i: number, patch: Partial<PersonalField>) => setFields((old) => old.map((f, n) => (n === i ? { ...f, ...patch } : f)));
	return (
		<form
			className="personal-editor"
			onSubmit={(e) => {
				e.preventDefault();
				if (name.trim() && fields.every((f) => f.name.trim())) onSave({ ...source, id, name, people, color, fields });
			}}
		>
			<label>
				Nome tipo personale
				<input value={name} onChange={(e) => setName(e.target.value)} maxLength={40} required disabled={disabled} />
			</label>
			<div className="filter-grid">
				<label>
					Persone
					<select aria-label="Persone" value={people} onChange={(e) => setPeople(e.target.value)} disabled={disabled}>
						<option value="optional">Facoltative</option>
						<option value="required">Obbligatorie</option>
						<option value="none">Nessuna</option>
					</select>
				</label>
				<label>
					Colore
					<select aria-label="Colore" value={color} onChange={(e) => setColor(e.target.value)} disabled={disabled}>
						{['violet', 'blue', 'green', 'orange', 'pink', 'red', 'gray'].map((c) => (
							<option key={c}>{c}</option>
						))}
					</select>
				</label>
			</div>
			{fields.map((f, i) => (
				<fieldset key={f.id}>
					<legend>Campo {i + 1}</legend>
					<label>
						Nome campo {i + 1}
						<input value={f.name} onChange={(e) => setField(i, { name: e.target.value })} required maxLength={40} disabled={disabled} />
					</label>
					<label>
						Tipo campo {i + 1}
						<select
							aria-label={'Tipo campo ' + (i + 1)}
							value={f.kind}
							onChange={(e) => setField(i, { kind: e.target.value })}
							disabled={disabled}
						>
							{['text', 'number', 'duration', 'choice', 'multi', 'bool', 'rating'].map((k) => (
								<option key={k}>{k}</option>
							))}
						</select>
					</label>
					{['choice', 'multi'].includes(f.kind) && (
						<label>
							Opzioni separate da virgola
							<input
								value={(f.options ?? []).join(',')}
								onChange={(e) => setField(i, { options: e.target.value.split(',') })}
								disabled={disabled}
							/>
						</label>
					)}
					{['number', 'duration'].includes(f.kind) && (
						<label>
							Unità
							<input value={f.unit ?? ''} onChange={(e) => setField(i, { unit: e.target.value })} disabled={disabled} />
						</label>
					)}
					<Button type="button" onClick={() => setFields((old) => old.filter((_, n) => n !== i))} disabled={disabled}>
						Rimuovi campo
					</Button>
				</fieldset>
			))}
			<Button
				type="button"
				onClick={() => setFields((old) => [...old, { id: crypto.randomUUID(), name: '', kind: 'text' }])}
				disabled={disabled || fields.length >= 12}
			>
				Aggiungi campo
			</Button>
			<div className="actions">
				<Button type="submit" variant="primary" disabled={disabled || !name.trim()}>
					Salva tipo personale
				</Button>
				<Button type="button" onClick={onCancel} disabled={disabled}>
					Annulla
				</Button>
			</div>
		</form>
	);
}
export function PersonalTypesPanel({
	data,
	disabled,
	onSave,
	onClose,
}: {
	data: PersonalDetail;
	disabled: boolean;
	onSave: (cmd: PersonalCommand) => void;
	onClose: () => void;
}) {
	const [edit, setEdit] = useState<PersonalType | true | null>(null),
		[confirm, setConfirm] = useState<PersonalType | null>(null),
		[rename, setRename] = useState<string | null>(null),
		[newName, setNewName] = useState('');
	const send = (op: TypeOperation) =>
		onSave({ type: 'type_ops', requestId: crypto.randomUUID(), expectedTypeToken: data.expectedTypeToken, ops: [op] });
	return (
		<section className="personal-types">
			<div className="actions">
				<Button onClick={onClose} disabled={disabled}>
					Chiudi tipi personali
				</Button>
				<Button variant="primary" onClick={() => setEdit(true)} disabled={disabled}>
					Nuovo tipo personale
				</Button>
			</div>
			{edit && (
				<TypeForm
					key={edit === true ? 'new' : edit.id}
					source={edit === true ? null : edit}
					disabled={disabled}
					onSave={(type) => send({ op: 'upsertType', type })}
					onCancel={() => setEdit(null)}
				/>
			)}
			{availableTypes(data).map((t) => (
				<div key={t.id} className="category-row">
					<div>
						<strong>{t.name}</strong>
						<p className="muted">{t.archived ? 'Archiviato' : (t.fields?.length ?? 0) + ' campi'}</p>
					</div>
					<div className="actions">
						<Button onClick={() => setEdit(t)} disabled={disabled}>
							Modifica tipo {t.name}
						</Button>
						<Button
							onClick={() => (t.archived ? send({ op: 'upsertType', type: { ...t, archived: false } }) : setConfirm(t))}
							disabled={disabled}
						>
							{t.archived ? 'Ripristina tipo ' : 'Archivia tipo '}
							{t.name}
						</Button>
					</div>
					{confirm?.id === t.id && (
						<div className="actions">
							<p>Nascondi dai menu. Gli incontri registrati restano.</p>
							<Button onClick={() => send({ op: 'upsertType', type: { ...t, archived: true } })} disabled={disabled}>
								Conferma archiviazione tipo
							</Button>
							<Button onClick={() => setConfirm(null)} disabled={disabled}>
								Annulla
							</Button>
						</div>
					)}
				</div>
			))}
			{!!data.types.people?.length && (
				<div>
					<h2>Persone</h2>
					{data.types.people.map((p) => (
						<div key={p.name} className="category-row">
							<strong>{p.name}</strong>
							<Button
								onClick={() => {
									setRename(p.name);
									setNewName(p.name);
								}}
								disabled={disabled}
							>
								Rinomina
							</Button>
							<Button onClick={() => send({ op: 'archivePerson', name: p.name, archived: !p.archived })} disabled={disabled}>
								{p.archived ? 'Ripristina' : 'Archivia'}
							</Button>
							{rename === p.name && (
								<>
									<label>
										Nuovo nome
										<input value={newName} onChange={(e) => setNewName(e.target.value)} disabled={disabled} />
									</label>
									<Button
										onClick={() => send({ op: 'renamePerson', from: p.name, to: newName })}
										disabled={disabled || !newName.trim() || newName === p.name}
									>
										Salva nome
									</Button>
								</>
							)}
						</div>
					))}
				</div>
			)}
		</section>
	);
}
