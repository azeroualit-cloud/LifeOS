import { useId, useState } from 'react';
import { useQuery } from '../../core/useQuery';
import { Button, Panel } from '../../ui/primitives';
import { isFoods, unitLabel, type Food } from './api';
import { type Stack } from './stacks-api';
export function StackEditor({
	initial,
	disabled,
	cancelDisabled,
	onSave,
	onCancel,
}: {
	initial: Stack;
	disabled: boolean;
	cancelDisabled: boolean;
	onSave: (stack: Stack) => void;
	onCancel: () => void;
}) {
	const messageId = useId();
	const [nameTouched, setNameTouched] = useState(false),
		[itemsTouched, setItemsTouched] = useState(false);
	const [draft, setDraft] = useState(initial),
		[query, setQuery] = useState(''),
		[units, setUnits] = useState<Record<string, string>>({});
	const results = useQuery('/api/v2/nutrition/foods?' + new URLSearchParams({ family: 'supplement', q: query }), isFoods);
	function add(food: Food) {
		setItemsTouched(true);
		setDraft((d) => ({ ...d, items: [...d.items, { foodID: food.id, name: food.name, quantity: food.defaultQuantity ?? 1 }] }));
		setUnits((u) => ({ ...u, [food.id]: food.unit }));
	}
	const nameError = nameTouched && !draft.name.trim();
	const itemsError = itemsTouched && draft.items.length === 0;
	const invalidDose = (quantity: number) => !Number.isFinite(quantity) || quantity <= 0;
	const valid =
		draft.name.trim().length > 0 && draft.items.length > 0 && draft.items.every((i) => !invalidDose(i.quantity));
	return (
		<Panel title={initial.name ? 'Modifica stack' : 'Nuova stack'}>
			<div className="nutrition-stack">
				<label>
					Nome stack
					<input
						aria-label="Nome stack"
						aria-invalid={nameError ? true : undefined}
						aria-describedby={nameError ? messageId + '-name' : undefined}
						value={draft.name}
						maxLength={160}
						onChange={(e) => {
							setNameTouched(true);
							setDraft((d) => ({ ...d, name: e.target.value }));
						}}
						disabled={disabled}
					/>
					{nameError && <small id={messageId + '-name'}>Inserisci il nome della stack.</small>}
				</label>
				{draft.items.map((item) => (
					<div className="diary-entry" key={item.foodID}>
						<div>
							<strong>{item.name}</strong>
							<label>
								{'Dose ' + item.name}
								<input
									aria-label={'Dose ' + item.name}
									aria-invalid={invalidDose(item.quantity) ? true : undefined}
									aria-describedby={invalidDose(item.quantity) ? messageId + '-' + item.foodID : undefined}
									inputMode="decimal"
									type="number"
									min="0.001"
									step="any"
									value={Number.isFinite(item.quantity) ? item.quantity : ''}
									onChange={(e) =>
										setDraft((d) => ({
											...d,
											items: d.items.map((i) =>
												i.foodID === item.foodID ? { ...i, quantity: e.target.value === '' ? NaN : Number(e.target.value) } : i,
											),
										}))
									}
									disabled={disabled}
								/>
								{invalidDose(item.quantity) && <small id={messageId + '-' + item.foodID}>Inserisci una dose maggiore di zero.</small>}
							</label>
							<small>
								{unitLabel(units[item.foodID] ?? results.data?.foods.find((f) => f.id === item.foodID)?.unit ?? null, item.quantity) ||
									'Unità non verificata'}
							</small>
						</div>
						<Button
							disabled={disabled}
							onClick={() => {
								setItemsTouched(true);
								setDraft((d) => ({ ...d, items: d.items.filter((i) => i.foodID !== item.foodID) }));
							}}
							aria-label={'Rimuovi ' + item.name}
						>
							Rimuovi
						</Button>
					</div>
				))}
				<label>
					Cerca integratore
					<input aria-label="Cerca integratore" aria-describedby={itemsError ? messageId + '-items' : undefined} type="search" value={query} onChange={(e) => setQuery(e.target.value)} disabled={disabled} />
					{itemsError && <small id={messageId + '-items'}>Aggiungi almeno un integratore.</small>}
				</label>
				{results.loading && <p role="status">Ricerca integratori.</p>}
				{results.error && (
					<>
						<p role="alert">{results.error}</p>
						<Button onClick={results.refresh}>Riprova ricerca</Button>
					</>
				)}
				{results.data?.foods
					.filter((f) => !draft.items.some((i) => i.foodID === f.id))
					.map((f) => (
						<Button key={f.id} disabled={disabled} aria-label={'Aggiungi ' + f.name} onClick={() => add(f)} wrapLabel>
							{f.name}
							{f.brand ? ' · ' + f.brand : ''}
						</Button>
					))}
				{results.data?.more && <p className="muted">Restringi la ricerca per altri integratori.</p>}
				<div className="actions">
					<Button disabled={cancelDisabled} onClick={onCancel}>
						Annulla
					</Button>
					<Button variant="primary" disabled={disabled || !valid} onClick={() => onSave({ ...draft, name: draft.name.trim() })}>
						Salva stack
					</Button>
				</div>
			</div>
		</Panel>
	);
}
