import { PrivateMoneyInput } from '../../ui/FinancePrivacyToggle';
import { usePrivateMoney } from '../../core/finance-privacy';
import { useId, useState } from 'react';
import { parseMoney, todayRome } from '../../core/format';
import { civilDay } from '../../core/dto';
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
	const money = usePrivateMoney();
	const amountErrorId = useId(),
		dateErrorId = useId();
	const [name, setName] = useState(row.description || row.merchant || row.categoryName),
		[amount, setAmount] = useState((Math.abs(row.amountCents) / 100).toFixed(2).replace('.', ',')),
		[date, setDate] = useState(row.date),
		[category, setCategory] = useState(row.categoryId ?? ''),
		[confirm, setConfirm] = useState(false);
	const kinds = row.allowedCategoryKinds;
	const choices = catalog.categories.filter(
			(c) => !c.archived && kinds.includes(c.kind) && catalog.groups.some((g) => g.id === c.groupId && !g.archived),
		),
		chosen = choices.some((c) => c.id === category) || category === row.categoryId ? category : '',
		cents = parseMoney(amount),
		maxDate = todayRome(),
		amountError = cents === null ? 'Inserisci un importo da 0,01 a 1.000.000 € con al massimo due decimali.' : null,
		dateError = !civilDay(date) ? 'Seleziona una data valida.' : date > maxDate ? 'La data non può essere successiva a oggi.' : null;
	const base = () => ({ requestId: crypto.randomUUID(), row: row.row, expectedRevision: revision, expectedToken: row.versionToken });
	return (
		<Panel title="Modifica movimento">
			{confirm ? (
				<>
					<p>
						Eliminare {row.description || row.categoryName} del {row.date} ({money(row.amountCents)})? Il saldo verrà ricalcolato.{' '}
						{row.pairedTransfer && 'Verranno eliminate entrambe le registrazioni del trasferimento.'}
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
						if (!disabled && name.trim() && cents && chosen && civilDay(date) && date <= todayRome())
							onSave({ ...base(), action: 'edit', name, amountCents: cents, date, categoryId: chosen });
					}}
				>
					<label>
						Descrizione modifica
						<input value={name} onChange={(e) => setName(e.target.value)} required disabled={disabled} />
					</label>
					<label>
						Importo modifica
						<PrivateMoneyInput
							aria-label="Importo modifica"
							aria-invalid={amountError ? true : undefined}
							aria-describedby={amountError ? amountErrorId : undefined}
							value={amount}
							inputMode="decimal"
							onChange={(e) => setAmount(e.target.value)}
							required
							disabled={disabled}
						/>
						{amountError && <small id={amountErrorId}>{amountError}</small>}
					</label>
					<label>
						Data modifica
						<input
							aria-label="Data modifica"
							aria-invalid={dateError ? true : undefined}
							aria-describedby={dateError ? dateErrorId : undefined}
							type="date"
							max={maxDate}
							value={date}
							onChange={(e) => setDate(e.target.value)}
							required
							disabled={disabled}
						/>
						{dateError && <small id={dateErrorId}>{dateError}</small>}
					</label>
					<label htmlFor="edit-movement-category">Categoria modifica</label>
					<select id="edit-movement-category" value={chosen} onChange={(e) => setCategory(e.target.value)} disabled={disabled}>
						<option value="">Seleziona</option>
						{row.categoryId && !choices.some((c) => c.id === row.categoryId) && (
							<option value={row.categoryId}>{row.categoryName} (storica)</option>
						)}
						{choices.map((c) => (
							<option key={c.id} value={c.id}>
								{c.name}
							</option>
						))}
					</select>
					<p className="muted">
						Conto, tipo e destinazione restano invariati.{' '}
						{row.pairedTransfer && 'Importo e data verranno aggiornati su entrambe le registrazioni.'}
					</p>
					<div className="actions">
						<Button type="submit" variant="primary" disabled={disabled || !name.trim() || !!dateError || !cents || !chosen}>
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
