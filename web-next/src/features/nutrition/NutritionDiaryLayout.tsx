import { Fragment, type ReactNode } from 'react';
import { ColdLoadingSkeleton, SkeletonLine, SkeletonMetric, SkeletonPanel, SkeletonRows } from '../../ui/ColdLoadingSkeleton';
import { SwipeGesture } from '../../ui/SwipeGesture';
import { Button, Panel } from '../../ui/primitives';
import { formatAmount, unitLabel, type DiaryEntry, type NutritionDay } from './api';
import { type PortionEditing } from './DiaryEditor';
import { type ManualEditing } from './ManualDiaryEditor';
import { NutritionSummaryCard } from './NutritionMetrics';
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
					<small className="entry-energy">
						{e.app.nutritionNotDeclared === true ? 'Energia e macro non dichiarati' : `${formatAmount(e.calories)} kcal`}
					</small>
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
function NutritionLayoutFrame({
	layout,
	summaryCard,
	diary,
	skeleton = false,
}: {
	layout: WebLayout;
	summaryCard: (id: string) => ReactNode;
	diary: (id: string) => ReactNode;
	skeleton?: boolean;
}) {
	const grid = skeleton ? 'cold-skeleton-grid' : 'nutrition-layout';
	const stack = skeleton ? 'cold-skeleton-stack' : 'nutrition-stack';
	if (!usesPriorityFlow(layout))
		return (
			<LayoutGrid
				layout={layout}
				group="rails"
				className={grid}
				profile="rail"
				render={(id) =>
					id === 'summary' ? (
						<LayoutGrid layout={layout} group="summary" className={stack} profile="stack" render={summaryCard} />
					) : id === 'diary' ? (
						<LayoutGrid layout={layout} group="diary" className={stack} profile="stack" render={diary} />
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
		<div className={stack} {...layoutGridAttrs(layout, 'diary', 'stack')}>
			{operationalEntries.map((id) => (
				<Fragment key={id}>{diary(id)}</Fragment>
			))}
		</div>
	) : null;
	const primary = macros ? (
		<div className={stack}>
			{summaryCard('macros')}
			{operational}
		</div>
	) : (
		operational
	);
	const reference =
		secondary.length || stacks ? (
			<div className={stack} {...layoutGridAttrs(layout, 'summary', 'stack')}>
				{secondary.map((id) => (
					<Fragment key={id}>{summaryCard(id)}</Fragment>
				))}
				{stacks && diary('stacks')}
			</div>
		) : null;
	if (!primary && !reference) return null;
	return (
		<div className={grid} {...layoutGridAttrs(layout, 'rails', 'rail')}>
			{primary}
			{reference}
		</div>
	);
}

export function NutritionDiarySkeleton({ layout }: { layout: WebLayout }) {
	const summaryCard = (id: string) => (
		<SkeletonPanel>
			{id === 'macros' ? (
				<LayoutGrid layout={layout} group="macros" className="cold-skeleton-grid" profile="macro" render={() => <SkeletonMetric track />} />
			) : id === 'micros' ? (
				<SkeletonRows count={4} />
			) : (
				<SkeletonLine />
			)}
		</SkeletonPanel>
	);
	return (
		<ColdLoadingSkeleton route="nutrition">
			<NutritionLayoutFrame
				layout={layout}
				skeleton
				summaryCard={summaryCard}
				diary={() => (
					<SkeletonPanel>
						<SkeletonRows />
					</SkeletonPanel>
				)}
			/>
		</ColdLoadingSkeleton>
	);
}

export function NutritionDiaryLayout({
	data,
	layout,
	disabled,
	stackPanel,
	onEdit,
}: {
	data: NutritionDay;
	layout: WebLayout;
	disabled: boolean;
	stackPanel: ReactNode;
	onEdit: (editor: Editing) => void;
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
			stackPanel
		) : null;
	return (
		<NutritionLayoutFrame
			layout={layout}
			diary={diary}
			summaryCard={(id) => <NutritionSummaryCard id={id} data={data} layout={layout} />}
		/>
	);
}
