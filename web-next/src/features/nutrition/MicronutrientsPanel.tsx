import { Panel } from '../../ui/primitives';
import { formatAmount, type NutritionDay, type Nutrient } from './api';
import { useNutritionPins, NutritionPinsSettings } from './NutritionPinsSettings';
function NutrientRow({ n, detail = false }: { n: Nutrient; detail?: boolean }) {
	return (
		<div className="nutrient-row" {...(detail ? { 'data-nutrient-row': n.key } : {})}>
			<div>
				<strong>{n.name}</strong>
				<small>
					{n.amount === null ? 'Non registrato' : `${formatAmount(n.amount)} / ${formatAmount(n.goal)} ${n.unit}`}
					{n.estimated ? ' · stima' : ''}
					{n.partial && n.amount !== null && <span data-state-tone="attention"> · parziale</span>}
				</small>
			</div>
			{n.percent !== null && <progress aria-label={n.name} value={Math.min(n.percent, 100)} max={100} />}
			<strong className="number">{n.percent === null ? '—' : `${n.percent}%`}</strong>
		</div>
	);
}

export function MicronutrientsPanel({ data }: { data: NutritionDay }) {
	const pins = useNutritionPins(data.clientScope);
	const automatic = data.nutrients
		.filter((n) => n.amount !== null && !['vitaminK1', 'vitaminK2', 'epa', 'dha'].includes(n.key))
		.sort((a, b) => (a.percent ?? Infinity) - (b.percent ?? Infinity))
		.slice(0, 4);
	const overview =
		pins.layout.mode === 'pinned' ? pins.layout.ids.map((id) => data.nutrients.find((n) => n.key === id)!).filter(Boolean) : automatic;
	return (
		<Panel title="Micronutrienti">
			<p className="muted">Apporto registrato, non una diagnosi di carenza.</p>
			{overview.length ? (
				<div className="nutrition-nutrients">
					{overview.map((n) => (
						<NutrientRow n={n} key={n.key} />
					))}
				</div>
			) : (
				<p className="muted">Nessun dato di micronutrienti per il giorno selezionato.</p>
			)}
			<details>
				<summary>Tutti i 30 micronutrienti</summary>
				<div className="nutrition-nutrients">
					{data.nutrients.map((n) => (
						<NutrientRow n={n} detail key={n.key} />
					))}
				</div>
			</details>
			{pins.error && <p role="alert">Preferenze micronutrienti non disponibili: riepilogo automatico.</p>}
			<NutritionPinsSettings model={pins} nutrients={data.nutrients} />
		</Panel>
	);
}
