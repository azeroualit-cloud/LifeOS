import { parseMoney } from '../../core/format';
import { useState } from 'react';
import type { Summary } from './report-types';
import type { CreateCommand, TransactionType } from './create-api';
import { Button, Panel } from '../../ui/primitives';
const kinds: Record<TransactionType, string[]> = {
	Spesa: ['expense'],
	Entrata: ['income'],
	Rimborso: ['expense', 'income'],
	Trasferimento: ['transfer'],
};
function today() {
	const parts = new Intl.DateTimeFormat('en-CA', {
		timeZone: 'Europe/Rome',
		year: 'numeric',
		month: '2-digit',
		day: '2-digit',
	}).formatToParts(new Date());
	return ['year', 'month', 'day'].map((t) => parts.find((p) => p.type === t)?.value).join('-');
}
export function CreateMovement({
	catalog,
	revision,
	disabled,
	onSave,
	onCancel,
}: {
	catalog: Summary;
	revision: number;
	disabled: boolean;
	onSave: (command: CreateCommand) => void;
	onCancel: () => void;
}) {
	const [type, setType] = useState<TransactionType>('Spesa'),
		[name, setName] = useState(''),
		[amount, setAmount] = useState(''),
		[date, setDate] = useState(today),
		[category, setCategory] = useState(''),
		[note, setNote] = useState(''),
		[treatment, setTreatment] = useState<CreateCommand['budgetTreatment']>('ordinary'),
		[months, setMonths] = useState(1),
		[recovery, setRecovery] = useState(''),
		[recoveryAmount, setRecoveryAmount] = useState(''),
		[snapshot, setSnapshot] = useState(false);
	const available = catalog.categories.filter(
			(c) => !c.archived && kinds[type].includes(c.kind) && catalog.groups.some((g) => g.id === c.groupId && !g.archived),
		),
		chosen = available.some((c) => c.id === category) ? category : (available[0]?.id ?? ''),
		cents = parseMoney(amount),
		recoverCents = recoveryAmount ? parseMoney(recoveryAmount) : null;
	const recoveryMonths = recovery
		.split(',')
		.map((s) => s.trim())
		.filter(Boolean);
	const invalid =
		!name.trim() ||
		!date ||
		!chosen ||
		!cents ||
		(treatment === 'recovery' && (!recoveryMonths.length || (recoveryAmount.length > 0 && recoverCents === null)));
	function submit() {
		if (invalid || !cents) return;
		onSave({
			requestId: crypto.randomUUID(),
			expectedRevision: revision,
			type,
			account: type === 'Trasferimento' ? 'Revolut' : 'Trade Republic',
			...(type === 'Trasferimento' ? { counterpart: 'Trade Republic' } : {}),
			name,
			date,
			amountCents: cents,
			categoryId: chosen,
			months,
			note,
			includedInSnapshot: snapshot,
			budgetTreatment: treatment,
			...(treatment === 'recovery' ? { recoveryMonths, ...(recoverCents ? { recoveryAmountCents: recoverCents } : {}) } : {}),
		});
	}
	return (
		<Panel title="Nuovo movimento">
			<form
				onSubmit={(e) => {
					e.preventDefault();
					submit();
				}}
			>
				<div className="filter-grid">
					<div>
						<label htmlFor="movement-type">Tipo</label>
						<select
							id="movement-type"
							value={type}
							disabled={disabled}
							onChange={(e) => {
								const t = e.target.value as TransactionType;
								setType(t);
								setCategory('');
								setTreatment(t === 'Spesa' ? 'ordinary' : 'auto');
								setSnapshot(false);
							}}
						>
							{Object.keys(kinds).map((k) => (
								<option key={k} value={k}>
									{k}
								</option>
							))}
						</select>
					</div>
					<label>
						Descrizione
						<input value={name} onChange={(e) => setName(e.target.value)} disabled={disabled} maxLength={120} required />
					</label>
					<label>
						Importo
						<input inputMode="decimal" value={amount} onChange={(e) => setAmount(e.target.value)} disabled={disabled} required />
					</label>
					<label>
						Data movimento
						<input type="date" value={date} max={today()} onChange={(e) => setDate(e.target.value)} disabled={disabled} required />
					</label>
					<div>
						<label htmlFor="create-category">Categoria movimento</label>
						<select id="create-category" value={chosen} disabled={disabled} onChange={(e) => setCategory(e.target.value)}>
							{available.length === 0 && <option value="">Nessuna categoria disponibile</option>}
							{available.map((c) => (
								<option key={c.id} value={c.id}>
									{c.name}
								</option>
							))}
						</select>
					</div>
				</div>
				<p className="muted">Conto: {type === 'Trasferimento' ? 'Revolut → Trade Republic' : 'Trade Republic'}</p>
				<label>
					Note
					<input value={note} onChange={(e) => setNote(e.target.value)} maxLength={200} disabled={disabled} />
				</label>
				{(type === 'Spesa' || type === 'Rimborso') && (
					<>
						<label htmlFor="movement-treatment">Destinazione</label>
						<select
							id="movement-treatment"
							value={treatment}
							disabled={disabled}
							onChange={(e) => setTreatment(e.target.value as CreateCommand['budgetTreatment'])}
						>
							<option value="auto">Automatica</option>
							<option value="ordinary">Budget ordinario</option>
							<option value="savings">Risparmi</option>
							{type === 'Spesa' && <option value="recovery">Recupero su più mesi</option>}
						</select>
					</>
				)}
				{type === 'Spesa' && (
					<label>
						Mesi di competenza
						<input type="number" min="1" max="12" value={months} onChange={(e) => setMonths(Number(e.target.value))} disabled={disabled} />
					</label>
				)}
				{treatment === 'recovery' && (
					<>
						<label>
							Mesi di recupero (AAAA-MM, separati da virgola)
							<input value={recovery} onChange={(e) => setRecovery(e.target.value)} disabled={disabled} />
						</label>
						<label>
							Importo da recuperare (facoltativo)
							<input value={recoveryAmount} onChange={(e) => setRecoveryAmount(e.target.value)} disabled={disabled} inputMode="decimal" />
						</label>
					</>
				)}
				{type !== 'Trasferimento' && (
					<label className="check">
						<input type="checkbox" checked={snapshot} onChange={(e) => setSnapshot(e.target.checked)} disabled={disabled} />
						Già incluso nel saldo rilevato
					</label>
				)}
				<div className="actions">
					<Button type="submit" variant="primary" disabled={disabled || invalid}>
						Registra movimento
					</Button>
					<Button type="button" disabled={disabled} onClick={onCancel}>
						Annulla
					</Button>
				</div>
			</form>
		</Panel>
	);
}
