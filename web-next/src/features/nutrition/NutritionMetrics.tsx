import { Panel } from '../../ui/primitives';
import { Odometer } from '../../ui/Odometer';
import { macroKeys, macroLabels, formatAmount, type NutritionDay, type Nutrient } from './api';
function NutrientRow({ n, detail = false }: { n: Nutrient; detail?: boolean }) {
	return (
		<div className="nutrient-row" {...(detail ? { 'data-nutrient-row': n.key } : {})}>
			<div>
				<strong>{n.name}</strong>
				<small>
					{n.amount === null ? 'Non registrato' : `${formatAmount(n.amount)} / ${formatAmount(n.goal)} ${n.unit}`}
					{n.estimated ? ' · stima' : ''}
					{n.partial && n.amount !== null ? ' · parziale' : ''}
				</small>
			</div>
			<strong className="number">{n.percent === null ? '—' : `${n.percent}%`}</strong>
		</div>
	);
}
export function NutritionMetrics({ data }: { data: NutritionDay }) {
	const overview = data.nutrients
		.filter((n) => n.amount !== null && !['vitaminK1', 'vitaminK2', 'epa', 'dha'].includes(n.key))
		.sort((a, b) => (a.percent ?? Infinity) - (b.percent ?? Infinity))
		.slice(0, 4);
	return (
		<>
			<Panel title="Diario registrato">
				<div className="nutrition-macros">
					{macroKeys.map((k) => {
						const m = data.macros[k];
						return (
							<div className="nutrition-metric" key={k}>
								<span>{macroLabels[k]}</span>
								<strong>
									<Odometer text={formatAmount(m.amount)} />
									<small> {k === 'calories' ? 'kcal' : 'g'}</small>
								</strong>
								<small>
									{m.goal === null ? 'Obiettivo non impostato' : `su ${formatAmount(m.goal)}`} {m.partial ? ' · parziale' : ''}
								</small>
								{m.amount !== null && m.goal !== null && m.goal > 0 && (
									<progress value={Math.min(m.amount, m.goal)} max={m.goal} aria-label={`${macroLabels[k]} registrate`} />
								)}
							</div>
						);
					})}
				</div>
			</Panel>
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
			</Panel>
			<Panel title="Apple Salute">
				<details>
					<summary>Confronto con i campioni sincronizzati</summary>
					<p className="muted">
						Campioni osservati separatamente. Le copie del diario non vengono sommate di nuovo. La sincronizzazione può essere ancora in
						corso.
					</p>
					<div className="nutrition-nutrients">
						{macroKeys.map((k) => (
							<div className="nutrient-row" key={k}>
								<span>{macroLabels[k]}</span>
								<div>
									<strong>{formatAmount(data.health[k].observedTotal)}</strong>
									<small>
										Di cui LifeOS {formatAmount(data.health[k].mirrored)} · esterni {formatAmount(data.health[k].external)}
									</small>
								</div>
							</div>
						))}
					</div>
				</details>
			</Panel>
		</>
	);
}
