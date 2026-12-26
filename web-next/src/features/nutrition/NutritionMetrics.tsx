import type { CSSProperties } from 'react';
import { defaultWebLayout, visibleLayoutItems } from '../preferences/web-layout-spec.mjs';
import { MicronutrientsPanel } from './MicronutrientsPanel';
import { Panel } from '../../ui/primitives';
import { Odometer } from '../../ui/Odometer';
import { LayoutGrid, type WebLayout } from '../preferences/WebLayout';
import { macroKeys, macroLabels, formatAmount, type NutritionDay, type MacroKey } from './api';
export function NutritionMacroValues({ data, layout }: { data: NutritionDay; layout: WebLayout }) {
	const macros = layout.groups.macros;
	const defaults = defaultWebLayout('nutrition').groups.macros;
	const balanced = macros?.columns === 'auto' && !macros.hidden.length && macros.order.join('|') === defaults?.order.join('|');
	return (
		<LayoutGrid
			layout={layout}
			group="macros"
			className={balanced ? 'nutrition-macros nutrition-macros--balanced' : 'nutrition-macros'}
			style={balanced ? ({ '--macro-count': visibleLayoutItems(layout, 'macros').length } as CSSProperties) : undefined}
			profile="macro"
			render={(id) => {
				const k = id as MacroKey,
					m = data.macros[k];
				return (
					<div className="nutrition-metric" key={k} data-layout-value={k}>
						<span>{macroLabels[k]}</span>
						<strong>
							<Odometer text={formatAmount(m.amount)} />
							<small> {k === 'calories' ? 'kcal' : 'g'}</small>
						</strong>
						<small>
							{m.goal === null ? 'Obiettivo non impostato' : `su ${formatAmount(m.goal)}`} {m.partial && <span data-state-tone="attention">· parziale</span>}
						</small>
						{m.amount !== null && m.goal !== null && m.goal > 0 && (
							<progress value={Math.min(m.amount, m.goal)} max={m.goal} aria-label={`${macroLabels[k]} registrate`} />
						)}
					</div>
				);
			}}
		/>
	);
}

export function NutritionSummaryCard({ id, data, layout }: { id: string; data: NutritionDay; layout: WebLayout }) {
	return id === 'macros' ? (
		<Panel title="Diario registrato">
			<NutritionMacroValues data={data} layout={layout} />
		</Panel>
	) : id === 'micros' ? (
		<MicronutrientsPanel data={data} />
	) : id === 'health' ? (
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
	) : null;
}

export function NutritionMetrics({ data, layout }: { data: NutritionDay; layout: WebLayout }) {
	return (
		<LayoutGrid
			layout={layout}
			group="summary"
			className="nutrition-stack"
			profile="stack"
			render={(id) => <NutritionSummaryCard id={id} data={data} layout={layout} />}
		/>
	);
}
