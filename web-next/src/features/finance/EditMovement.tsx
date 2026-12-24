import { useState } from 'react';
import { parseMoney, money } from '../../core/format';
import type { Summary, Movement } from './report-types';
import type { EditCommand } from './edit-api';
import { Panel, Button } from '../../ui/primitives';
export function EditMovement({
	row,
	catalog,
	revision,
	disabled,
	onSave,
	onCancel,
}: {
	row: Movement;
	catalog: Summary;
	revision: number;
	disabled: boolean;
	onSave: (command: EditCommand) => void;
	onCancel: () => void;
}) {
	const [name, setName] = useState(row.description || row.merchant || row.categoryName),
		[amount, setAmount] = useState((Math.abs(row.amountCents) / 100).toFixed(2).replace('.', ',')),
		[date, setDate] = useState(row.date),
		[category, setCategory] = useState(row.categoryId ?? ''),
		[confirm, setConfirm] = useState(false);
	const kinds = row.type === 'Entrata' ? ['income'] : row.type === 'Spesa' && row.amountCents > 0 ? ['expense', 'income'] : ['expense'];
	const choices = catalog.categories.filter(
			(c) => !c.archived && kinds.includes(c.kind) && catalog.groups.some((g) => g.id === c.groupId && !g.archived),
		),
		chosen = choices.some((c) => c.id === category) ? category : '',
		cents = parseMoney(amount);
	const base = () => ({ requestId: crypto.randomUUID(), row: row.row, expectedRevision: revision, expectedToken: row.versionToken });
	return (
		<Panel title="Modifica movimento">
			{confirm ? (
				<>
					<p>
						Eliminare {row.description || row.categoryName} del {row.date} ({money(row.amountCents)})? Il saldo verrà ricalcolato.
					</p>
					<div className="actions">
						<Button variant="primary" disabled={disabled} onClick={() => onSave({ ...base(), action: 'delete' })}>
							Conferma eliminazione
						</Button>
						<Button disabled={disabled} onClick={() => setConfirm(false)}>
							Annulla eliminazione
						</Button>
					</div>
				</>
			) : (
				<form
					onSubmit={(e) => {
						e.preventDefault();
						if (cents && chosen) onSave({ ...base(), action: 'edit', name, amountCents: cents, date, categoryId: chosen });
					}}
				>
					<label>
						Descrizione modifica
						<input value={name} onChange={(e) => setName(e.target.value)} required disabled={disabled} />
					</label>
					<label>
						Importo modifica
						<input value={amount} inputMode="decimal" onChange={(e) => setAmount(e.target.value)} required disabled={disabled} />
					</label>
					<label>
						Data modifica
						<input type="date" value={date} onChange={(e) => setDate(e.target.value)} required disabled={disabled} />
					</label>
					<label htmlFor="edit-movement-category">Categoria modifica</label>
					<select id="edit-movement-category" value={chosen} onChange={(e) => setCategory(e.target.value)} disabled={disabled}>
						<option value="">Seleziona</option>
						{choices.map((c) => (
							<option key={c.id} value={c.id}>
								{c.name}
							</option>
						))}
					</select>
					<p className="muted">Conto, tipo e destinazione restano invariati.</p>
					<div className="actions">
						<Button type="submit" variant="primary" disabled={disabled || !name.trim() || !date || !cents || !chosen}>
							Salva movimento
						</Button>
						<Button type="button" disabled={disabled} onClick={() => setConfirm(true)}>
							Elimina movimento
						</Button>
						<Button type="button" disabled={disabled} onClick={onCancel}>
							Annulla
						</Button>
					</div>
				</form>
			)}
		</Panel>
	);
}
