import { usePrivateMoney } from '../../core/finance-privacy';
import { useState } from 'react';
import type { Movement, MovementPage } from './report-types';
import type { DeskCommand } from './desk-api';

import { Button } from '../../ui/primitives';
export function DeskPanel({
	data,
	disabled,
	onSave,
}: {
	data: MovementPage;
	disabled: boolean;
	onSave: (command: DeskCommand) => Promise<boolean>;
}) {
	const money = usePrivateMoney();
	const [open, setOpen] = useState(false),
		[selected, setSelected] = useState<Movement[]>([]),
		[revision, setRevision] = useState(data.revision),
		[target, setTarget] = useState(''),
		[confirm, setConfirm] = useState(false);
	const rows = data.rows.filter((r) => r.storageType === 'Spesa' && r.editable && r.allowedCategoryKinds.includes('expense'));
	const groups = data.catalog.groups.filter((g) => !g.archived),
		cats = data.catalog.categories.filter((c) => c.kind === 'expense' && !c.archived && groups.some((g) => g.id === c.groupId));
	const stale =
		selected.length > 0 &&
		(revision !== data.revision || selected.some((s) => !rows.some((r) => r.row === s.row && r.versionToken === s.versionToken)));
	function toggle(r: Movement) {
		if (!selected.length) setRevision(data.revision);
		setSelected((old) => (old.some((s) => s.row === r.row) ? old.filter((s) => s.row !== r.row) : [...old, r]));
	}
	const reset = () => {
		setSelected([]);
		setTarget('');
		setConfirm(false);
		setRevision(data.revision);
	};
	return (
		<>
			<div className="actions">
				<Button
					aria-expanded={open}
					disabled={disabled}
					onClick={() => {
						setOpen(!open);
						reset();
					}}
				>
					Riclassifica spese
				</Button>
			</div>
			{open && (
				<section aria-label="Riclassificazione multipla" className="nutrition-stack">
					<p className="muted">Seleziona le spese della pagina corrente. Nessun importo, data o conto viene modificato.</p>
					{!rows.length && <p>Nessuna spesa riclassificabile.</p>}
					{stale && <p role="alert">Dati cambiati. Ricontrolla la selezione.</p>}
					{!confirm &&
						rows.map((r) => (
							<label key={r.row} className="actions">
								<input
									aria-label={'Seleziona movimento ' + (r.description || r.row)}
									disabled={disabled || stale}
									type="checkbox"
									checked={selected.some((s) => s.row === r.row)}
									onChange={() => toggle(r)}
								/>
								<span>
									{r.description || r.categoryName || 'Movimento'} · {money(r.amountCents)}
								</span>
							</label>
						))}
					{confirm && (
						<ul>
							{selected.map((r) => (
								<li key={r.row}>
									{r.description || r.categoryName || 'Movimento'} · {money(r.amountCents)}
								</li>
							))}
						</ul>
					)}
					<label>
						Categoria destinazione multipla
						<select
							aria-label="Categoria destinazione multipla"
							value={target}
							disabled={disabled || stale || confirm}
							onChange={(e) => setTarget(e.target.value)}
						>
							<option value="">Scegli categoria</option>
							{groups.map((g) => (
								<optgroup key={g.id} label={g.name}>
									{cats
										.filter((c) => c.groupId === g.id)
										.map((c) => (
											<option key={c.id} value={c.id}>
												{c.name}
											</option>
										))}
								</optgroup>
							))}
						</select>
					</label>
					<div className="actions">
						<Button disabled={disabled} onClick={reset}>
							Annulla selezione
						</Button>
						{confirm ? (
							<Button
								variant="primary"
								disabled={disabled || stale || !cats.some((c) => c.id === target)}
								onClick={async () => {
									if (
										await onSave({
											requestId: crypto.randomUUID(),
											expectedRevision: revision,
											items: selected.map((r) => ({ row: r.row, categoryId: target, expectedToken: r.versionToken })),
										})
									)
										reset();
								}}
							>
								Conferma riclassificazione
							</Button>
						) : (
							<Button
								disabled={disabled || stale || !selected.length || !cats.some((c) => c.id === target)}
								onClick={() => setConfirm(true)}
							>
								Verifica {selected.length} spese
							</Button>
						)}
					</div>
				</section>
			)}
		</>
	);
}
