import { useEffect, useId, useState } from 'react';
import { useQuery } from '../../core/useQuery';
import { Button, Panel } from '../../ui/primitives';
import { isFoods, unitLabel, type DiaryCommand, type Food, type DiaryEntry } from './api';
export type PortionEditing = { mode: 'create' } | { mode: 'rescale' | 'delete'; entry: DiaryEntry };
function FoodPicker({ chosen, onChoose, disabled }: { chosen: Food | null; onChoose: (food: Food) => void; disabled: boolean }) {
	const [query, setQuery] = useState(''),
		[search, setSearch] = useState('');
	useEffect(() => {
		const t = setTimeout(() => setSearch(query), 180);
		return () => clearTimeout(t);
	}, [query]);
	const { data, loading, error, refresh } = useQuery('/api/v2/nutrition/foods?' + new URLSearchParams({ q: search }), isFoods);
	return (
		<>
			<label>
				Cerca alimento
				<input type="search" value={query} onChange={(e) => setQuery(e.target.value)} disabled={disabled} />
			</label>
			{loading && <p role="status">Ricerca.</p>}
			{error && (
				<>
					<p role="alert">{error}</p>
					<Button type="button" onClick={refresh}>
						Riprova ricerca
					</Button>
				</>
			)}
			{chosen ? (
				<div className="category-row">
					<div className="food-selection">
						<strong>{chosen.name}</strong>
						<p className="muted">
							{chosen.family === 'supplement' ? 'Integratore' : 'Alimento'} · {unitLabel(chosen.unit, null)}
						</p>
					</div>
				</div>
			) : (
				<div className="food-results">
					{data?.foods.map((f) => (
						<Button type="button" key={f.id} onClick={() => onChoose(f)} disabled={disabled} wrapLabel>
							{f.name}
							{f.brand ? ' · ' + f.brand : ''}
						</Button>
					))}
					{data?.more && <small>Affina la ricerca per altri risultati.</small>}
					{data && !data.foods.length && <p>Nessun alimento trovato.</p>}
				</div>
			)}
			{chosen && data && (
				<div className="food-results">
					{data.foods
						.filter((f) => f.id !== chosen.id)
						.slice(0, 5)
						.map((f) => (
							<Button type="button" key={f.id} onClick={() => onChoose(f)} disabled={disabled} wrapLabel>
								{f.name}
							</Button>
						))}
				</div>
			)}
		</>
	);
}
export function DiaryEditor({
	editor,
	day,
	disabled,
	submitDisabled,
	onSave,
	onCancel,
}: {
	editor: PortionEditing;
	day: string;
	disabled: boolean;
	submitDisabled: boolean;
	onSave: (c: DiaryCommand) => void;
	onCancel: () => void;
}) {
	const quantityMessageId = useId();
	const entry = editor.mode === 'create' ? null : editor.entry,
		[food, setFood] = useState<Food | null>(null),
		[quantity, setQuantity] = useState(entry?.quantity?.toString() ?? ''),
		[quantityTouched, setQuantityTouched] = useState(false),
		[time, setTime] = useState('12:00'),
		[bone, setBone] = useState(false);
	const q = Number(quantity.replace(',', '.')),
		valid = Number.isFinite(q) && q > 0,
		quantityError = quantityTouched && !valid && editor.mode !== 'delete' && (editor.mode !== 'create' || !!food),
		unit = bone ? 'boneGram' : (food?.unit ?? entry?.unit ?? null);
	function save() {
		if (disabled || submitDisabled) return;
		const requestId = crypto.randomUUID();
		if (editor.mode === 'create' && food && valid)
			onSave({
				requestId,
				type: 'create',
				foodId: food.id,
				foodToken: food.token,
				quantity: q,
				day,
				time,
				...(bone ? { servingMode: 'bone' as const } : {}),
			});
		else if (editor.mode === 'rescale' && entry && valid)
			onSave({ requestId, type: 'rescale', id: entry.id, expectedToken: entry.token, quantity: q });
		else if (editor.mode === 'delete' && entry) onSave({ requestId, type: 'delete', id: entry.id, expectedToken: entry.token });
	}
	return (
		<Panel title={editor.mode === 'create' ? 'Aggiungi voce' : editor.mode === 'delete' ? 'Elimina voce' : 'Modifica quantità'}>
			<form
				onSubmit={(e) => {
					e.preventDefault();
					save();
				}}
			>
				{editor.mode === 'create' && (
					<FoodPicker
						chosen={food}
						onChoose={(f) => {
							setFood(f);
							setBone(false);
							setQuantityTouched(false);
							setQuantity(String(f.defaultQuantity ?? (['gram', 'millilitre'].includes(f.unit) ? 100 : 1)));
						}}
						disabled={disabled}
					/>
				)}
				{editor.mode === 'create' && food?.boneInEdiblePercent != null && (
					<label className="checkbox-row">
						<input type="checkbox" checked={bone} disabled={disabled} onChange={(e) => setBone(e.target.checked)} />
						Peso con osso
					</label>
				)}
				{editor.mode === 'delete' ? (
					<p>Eliminare {entry?.name} dal diario?</p>
				) : (
					<div className="filter-grid">
						<label>
							Quantità
							<input
								aria-label="Quantità"
								aria-invalid={quantityError ? true : undefined}
								aria-describedby={quantityError ? quantityMessageId : undefined}
								inputMode="decimal"
								value={quantity}
								onChange={(e) => {
									setQuantityTouched(true);
									setQuantity(e.target.value);
								}}
								required
								disabled={disabled || (editor.mode === 'create' && !food)}
							/>
							{quantityError && <small id={quantityMessageId}>Inserisci un numero maggiore di zero.</small>}
						</label>
						<p className="muted">{unitLabel(unit, q)}</p>
						{editor.mode === 'create' && (
							<label>
								Ora
								<input type="time" value={time} onChange={(e) => setTime(e.target.value)} required disabled={disabled} />
							</label>
						)}
					</div>
				)}
				<div className="actions">
					<Button
						type="submit"
						variant="primary"
						disabled={disabled || submitDisabled || (editor.mode !== 'delete' && (!valid || (editor.mode === 'create' && !food)))}
					>
						{editor.mode === 'create' ? 'Registra voce' : editor.mode === 'rescale' ? 'Salva quantità' : 'Conferma eliminazione'}
					</Button>
					<Button type="button" onClick={onCancel} disabled={disabled}>
						Annulla
					</Button>
				</div>
			</form>
		</Panel>
	);
}
