import { Fragment } from 'react';
import { SupplementStacks } from './SupplementStacks';
import { SwipeGesture } from '../../ui/SwipeGesture';
import { Button, Panel } from '../../ui/primitives';
import { formatAmount, unitLabel, type DiaryEntry, type NutritionDay } from './api';
import { type PortionEditing } from './DiaryEditor';
import { type ManualEditing } from './ManualDiaryEditor';
import { NutritionMetrics, NutritionSummaryCard } from './NutritionMetrics';
import { LayoutGrid, layoutGridAttrs, type WebLayout } from '../preferences/WebLayout';
import { defaultWebLayout, visibleLayoutItems } from '../preferences/web-layout-spec.mjs';
type Editing = PortionEditing | ManualEditing;
const time = new Intl.DateTimeFormat('it-IT', { timeZone: 'Europe/Rome', hour: '2-digit', minute: '2-digit' });
function EntryList({
	title,
	entries,
	block,
	onEdit,
}: {
	title: string;
	entries: DiaryEntry[];
	block: boolean;
	onEdit: (editor: Editing) => void;
}) {
	const content = entries.length ? (
		entries.map((e) => (
			<SwipeGesture
				className="diary-entry"
				data-diary-entry
				key={e.id}
				disabled={block || (!e.manual && e.quantity === null)}
				onLeft={() => onEdit(e.manual ? { mode: 'manual-edit', entry: e } : { mode: 'rescale', entry: e })}
			>
				<div>
					<strong>{e.name || 'Voce senza nome'}</strong>
					<p className="muted">
						{time.format(new Date(e.at))} · {e.manual ? 'Macro a mano' : `${formatAmount(e.quantity)} ${unitLabel(e.unit, e.quantity)}`}
					</p>
					<small>{e.app.nutritionNotDeclared === true ? 'Energia e macro non dichiarati' : `${formatAmount(e.calories)} kcal`}</small>
				</div>
				<div className="actions">
					<Button
						disabled={block || (!e.manual && e.quantity === null)}
						onClick={() => onEdit(e.manual ? { mode: 'manual-edit', entry: e } : { mode: 'rescale', entry: e })}
					>
						{e.manual ? 'Modifica macro' : 'Modifica quantità'}
					</Button>
					<Button disabled={block} onClick={() => onEdit({ mode: 'delete', entry: e })}>
						Elimina voce
					</Button>
				</div>
			</SwipeGesture>
		))
	) : (
		<p className="muted">Nessuna voce registrata.</p>
	);
	return <Panel title={title}>{content}</Panel>;
}
// Preserve explicitly reordered or column-configured zones; the new default
// reading sequence only interleaves groups whose saved order is unchanged.
// Hidden items, macro order/columns and density still come from the contract.
function usesPriorityFlow(layout: WebLayout) {
	const defaults = defaultWebLayout('nutrition');
	return (
		layout.groups.rails?.columns === 'auto' &&
		['rails', 'summary', 'diary'].every((key) => layout.groups[key]?.order.join('|') === defaults.groups[key]?.order.join('|'))
	);
}
export function NutritionDiaryLayout({
	data,
	layout,
	day,
	disabled,
	stacksDisabled,
	onEdit,
	onDiaryChanged,
}: {
	data: NutritionDay;
	layout: WebLayout;
	day: string;
	disabled: boolean;
	stacksDisabled: boolean;
	onEdit: (editor: Editing) => void;
	onDiaryChanged: () => void;
}) {
	const diary = (id: string) =>
		id === 'foods' || id === 'supplements' ? (
			<EntryList
				title={id === 'foods' ? 'Alimenti' : 'Integratori'}
				entries={data.entries.filter((e) => e.kind === (id === 'foods' ? 'food' : 'supplement'))}
				block={disabled}
				onEdit={onEdit}
			/>
		) : id === 'stacks' ? (
			<SupplementStacks day={day} onDiaryChanged={onDiaryChanged} disabled={stacksDisabled} />
		) : null;
	if (!usesPriorityFlow(layout))
		return (
			<LayoutGrid
				layout={layout}
				group="rails"
				className="nutrition-layout"
				profile="rail"
				render={(id) =>
					id === 'summary' ? (
						<NutritionMetrics data={data} layout={layout} />
					) : id === 'diary' ? (
						<LayoutGrid layout={layout} group="diary" className="nutrition-stack" profile="stack" render={diary} />
					) : null
				}
			/>
		);
	const rails = visibleLayoutItems(layout, 'rails');
	const summary = rails.includes('summary') ? visibleLayoutItems(layout, 'summary') : [];
	const entries = rails.includes('diary') ? visibleLayoutItems(layout, 'diary') : [];
	const macros = summary.includes('macros');
	const operationalEntries = entries.filter((id) => id !== 'stacks');
	const secondary = summary.filter((id) => id !== 'macros');
	const stacks = entries.includes('stacks');
	const operational = operationalEntries.length ? (
		<div className="nutrition-stack" {...layoutGridAttrs(layout, 'diary', 'stack')}>
			{operationalEntries.map((id) => (
				<Fragment key={id}>{diary(id)}</Fragment>
			))}
		</div>
	) : null;
	const primary = macros ? (
		<div className="nutrition-stack">
			<NutritionSummaryCard id="macros" data={data} layout={layout} />
			{operational}
		</div>
	) : (
		operational
	);
	const reference =
		secondary.length || stacks ? (
			<div className="nutrition-stack" {...layoutGridAttrs(layout, 'summary', 'stack')}>
				{secondary.map((id) => (
					<NutritionSummaryCard id={id} key={id} data={data} layout={layout} />
				))}
				{stacks && diary('stacks')}
			</div>
		) : null;
	if (!primary && !reference) return null;
	return (
		<div className="nutrition-layout" {...layoutGridAttrs(layout, 'rails', 'rail')}>
			{primary}
			{reference}
		</div>
	);
}
