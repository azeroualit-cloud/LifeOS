import { useState } from 'react';
import { Button, Panel } from '../../ui/primitives';
import { NativeValidatedInput } from '../../ui/NativeValidatedInput';
import type { Food, Nutrient } from './api';
export const families: Record<string, string> = {
	bakery: 'Pane e forno',
	grain: 'Cereali',
	egg: 'Uova',
	dairy: 'Latte e yogurt',
	cheese: 'Formaggi',
	fat: 'Grassi e oli',
	legume: 'Legumi',
	fruit: 'Frutta',
	nut: 'Frutta secca',
	poultry: 'Pollame',
	meat: 'Carne',
	fish: 'Pesce',
	meal: 'Piatti pronti',
	pantry: 'Dispensa',
	drink: 'Bevande',
	sweet: 'Dolci',
	vegetable: 'Verdure',
	supplement: 'Integratori',
};
const units: Record<string, string> = {
	capsule: 'Capsula',
	tablet: 'Compressa',
	gram: 'Grammi',
	millilitre: 'Millilitri',
	legacyServing: 'Dose precedente',
};
const factorFor = (u: string) => (['capsule', 'tablet', 'legacyServing'].includes(u) ? 100 : 1);
const num = (v: string | undefined, factor: number) => (v?.trim() ? Number((Number(v) * factor).toPrecision(14)) : null);
const macroKeys = ['calories', 'protein', 'carbohydrate', 'fat', 'fibre'] as const;
const labels = {
	calories: 'Energia (kcal)',
	protein: 'Proteine (g)',
	carbohydrate: 'Carboidrati (g)',
	fat: 'Grassi (g)',
	fibre: 'Fibre (g)',
};
export type CatalogCommand = { requestId: string; id: string } & (
	{ type: 'create' | 'edit'; expectedToken?: string; food: Record<string, unknown> } | { type: 'delete'; expectedToken: string }
);
export type FoodNutrient = Pick<Nutrient, 'key' | 'name' | 'unit'>;
export function FoodCatalogEditor({
	source,
	nutrients,
	disabled,
	onSave,
	onCancel,
}: {
	source: Food | null;
	nutrients: FoodNutrient[];
	disabled: boolean;
	onSave: (c: CatalogCommand) => void;
	onCancel: () => void;
}) {
	const [id] = useState(source?.id ?? 'personal-' + crypto.randomUUID());
	const [name, setName] = useState(source?.name ?? ''),
		[brand, setBrand] = useState(source?.brand ?? ''),
		[family, setFamily] = useState(source?.family ?? 'meal'),
		[basis, setBasis] = useState(source?.basis ?? 'g'),
		[unit, setUnit] = useState(source?.family === 'supplement' ? source.unit : 'capsule'),
		[notDeclared, setNotDeclared] = useState(source?.notDeclared ?? false),
		[quantity, setQuantity] = useState(source?.defaultQuantity?.toString() ?? ''),
		[aliases, setAliases] = useState(source?.aliases.join(', ') ?? ''),
		[note, setNote] = useState(source?.note ?? ''),
		[bonePercent, setBonePercent] = useState(source?.boneInEdiblePercent?.toString() ?? '');
	const cocktail = source?.cocktail;
	const initialFactor = source ? factorFor(source.unit) : 1;
	const [macros, setMacros] = useState<Record<string, string>>(() =>
		Object.fromEntries(macroKeys.map((k) => [k, source?.macro[k] == null ? '' : String(source.macro[k] / initialFactor)])),
	);
	const [micro, setMicro] = useState<Record<string, string>>(() =>
		Object.fromEntries(Object.entries(source?.per100 ?? {}).map(([k, v]) => [k, String(v / initialFactor)])),
	);
	const factor = family === 'supplement' ? factorFor(unit) : 1;
	const unitLabel = cocktail
		? 'per bicchiere'
		: family === 'supplement'
			? factor === 100
				? 'per 1 ' + (units[unit] ?? unit).toLowerCase()
				: unit === 'millilitre'
					? 'per 100 ml'
					: 'per 100 g'
			: 'per 100 ' + basis;
	const save = () => {
		const food = {
			id,
			name,
			brand,
			family,
			basis: family === 'supplement' ? (unit === 'millilitre' ? 'ml' : 'g') : basis,
			notDeclared,
			kcal: num(macros.calories, factor),
			protein: num(macros.protein, factor),
			carbs: num(macros.carbohydrate, factor),
			fat: num(macros.fat, factor),
			fibre: num(macros.fibre, factor),
			micro: Object.fromEntries(
				Object.entries(micro)
					.filter(([, v]) => v.trim())
					.map(([k, v]) => [k, num(v, factor)]),
			),
			aliases: aliases
				.split(',')
				.map((a) => a.trim())
				.filter(Boolean),
			note,
			defaultQuantity: num(quantity, 1),
			...(bonePercent.trim() || source?.boneInEdiblePercent != null
				? { boneInEdiblePercent: bonePercent.trim() ? Number(bonePercent) : null }
				: {}),
			...(family === 'supplement' ? { supplementUnit: unit } : {}),
		};
		onSave({
			requestId: crypto.randomUUID(),
			id,
			type: source ? 'edit' : 'create',
			...(source ? { expectedToken: source.token } : {}),
			food,
		});
	};
	return (
		<Panel title={source ? 'Modifica alimento' : 'Nuovo alimento'}>
			<form
				onSubmit={(e) => {
					e.preventDefault();
					save();
				}}
			>
				<div className="nutrition-goal-grid">
					<label>
						Nome alimento
						<NativeValidatedInput aria-label="Nome alimento" required maxLength={120} value={name} onChange={(e) => setName(e.target.value)} disabled={disabled} />
					</label>
					<label>
						Marca
						<input maxLength={80} value={brand} onChange={(e) => setBrand(e.target.value)} disabled={disabled} />
					</label>
					<label>
						Famiglia
						<select aria-label="Famiglia" value={family} onChange={(e) => setFamily(e.target.value)} disabled={disabled || !!cocktail}>
							{Object.entries(families).map(([k, v]) => (
								<option key={k} value={k}>
									{v}
								</option>
							))}
						</select>
					</label>
					{family === 'supplement' ? (
						<label>
							Unità integratore
							<select aria-label="Unità integratore" value={unit} onChange={(e) => setUnit(e.target.value)} disabled={disabled}>
								{Object.entries(units).map(([k, v]) => (
									<option key={k} value={k}>
										{v}
									</option>
								))}
							</select>
						</label>
					) : (
						<label>
							Base nutrizionale
							<select
								aria-label="Base nutrizionale"
								value={basis}
								onChange={(e) => setBasis(e.target.value === 'ml' ? 'ml' : 'g')}
								disabled={disabled || !!cocktail}
							>
								<option value="g">100 g</option>
								<option value="ml">100 ml</option>
							</select>
						</label>
					)}
					<label>
						Quantità predefinita
						<NativeValidatedInput
							aria-label="Quantità predefinita"
							inputMode="decimal"
							type="number"
							min="0.0001"
							max="100000"
							step="any"
							value={quantity}
							onChange={(e) => setQuantity(e.target.value)}
							disabled={disabled}
						/>
					</label>
				</div>
				{cocktail ? (
					<p className="muted">Ricetta conservata: {cocktail.volumeML} ml per bicchiere.</p>
				) : (
					((family !== 'supplement' && basis === 'g') || bonePercent !== '') && (
						<label>
							Parte edibile (%) se pesato con osso
							<NativeValidatedInput
								aria-label="Parte edibile (%) se pesato con osso"
								inputMode="numeric"
								type="number"
								min="1"
								max="99"
								step="1"
								value={bonePercent}
								disabled={disabled}
								onChange={(e) => setBonePercent(e.target.value)}
							/>
						</label>
					)
				)}
				<p className="muted">Valori nutrizionali {unitLabel}. Il catalogo applica la conversione una sola volta.</p>
				<label className="checkbox-row">
					<input type="checkbox" checked={notDeclared} onChange={(e) => setNotDeclared(e.target.checked)} disabled={disabled} />
					Energia e macro non dichiarati
				</label>
				{!notDeclared && (
					<div className="nutrition-goal-grid">
						{macroKeys.map((k) => (
							<label key={k}>
								{labels[k]}
								<NativeValidatedInput
									aria-label={labels[k]}
									inputMode="decimal"
									type="number"
									step="any"
									min="0"
									max={(k === 'calories' ? 2000 : 100) / factor}
									required={k !== 'fibre'}
									value={macros[k]}
									onChange={(e) => setMacros((old) => ({ ...old, [k]: e.target.value }))}
									disabled={disabled}
								/>
							</label>
						))}
					</div>
				)}
				<details>
					<summary>Valori micronutrienti</summary>
					<p className="muted">{unitLabel}: vuoto significa non dichiarato, zero significa zero registrato.</p>
					<div className="nutrition-goal-grid">
						{nutrients.map((n) => (
							<label key={n.key}>
								{n.name} ({n.unit})
								<NativeValidatedInput
									inputMode="decimal"
									aria-label={n.name + ' valore'}
									type="number"
									min="0"
									max={1000000 / factor}
									step="any"
									value={micro[n.key] ?? ''}
									onChange={(e) => setMicro((old) => ({ ...old, [n.key]: e.target.value }))}
									disabled={disabled}
								/>
							</label>
						))}
					</div>
				</details>
				<details>
					<summary>Dettagli e alias</summary>
					<label>
						Alias separati da virgola
						<input value={aliases} onChange={(e) => setAliases(e.target.value)} disabled={disabled} />
					</label>
					<label>
						Nota dati
						<textarea maxLength={500} value={note} onChange={(e) => setNote(e.target.value)} disabled={disabled} />
					</label>
				</details>
				<div className="actions">
					<Button type="submit" variant="primary" disabled={disabled}>
						Salva alimento
					</Button>
					<Button type="button" disabled={disabled} onClick={onCancel}>
						Annulla
					</Button>
				</div>
			</form>
		</Panel>
	);
}
