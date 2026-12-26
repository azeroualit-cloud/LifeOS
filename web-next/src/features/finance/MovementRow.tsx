import { useRef } from 'react';
import type { Movement, Summary } from './report-types';
import { Button } from '../../ui/primitives';
import { SwipeGesture } from '../../ui/SwipeGesture';

// The register includes ledger types that are not income or expenditure.
// A type/sign/category disagreement must never be given a confident color.
function movementValueTone(row: Movement, catalog: Summary, hidden: boolean) {
	if (hidden || row.status !== 'Eseguito' || row.amountCents === 0 || row.pairedTransfer) return 'neutral';
	if (
		row.categoryId &&
		!catalog.categories.some((category) => category.id === row.categoryId && row.allowedCategoryKinds.includes(category.kind))
	)
		return 'neutral';
	if (row.storageType === 'Spesa' && row.type === 'Spesa' && row.amountCents < 0) return 'expense';
	if (row.storageType === 'Entrata' && row.type === 'Entrata' && row.amountCents > 0) return 'income';
	if (['Spesa', 'Rimborso'].includes(row.storageType) && row.type === 'Rimborso' && row.amountCents > 0) return 'positive';
	return 'neutral';
}

type Action = (trigger: HTMLButtonElement) => void;
export function MovementRow({
	row: r,
	catalog,
	hidden,
	amountText,
	blocked,
	gestureDisabled,
	onCategory,
	onEdit,
	onRoute,
}: {
	row: Movement;
	catalog: Summary;
	hidden: boolean;
	amountText: string;
	blocked: boolean;
	gestureDisabled: boolean;
	onCategory: Action;
	onEdit: Action;
	onRoute: Action;
}) {
	const editTrigger = useRef<HTMLButtonElement>(null);
	const editBlocked = blocked || !r.editable;
	function openEditor(trigger: HTMLButtonElement | null) {
		if (trigger && !editBlocked) onEdit(trigger);
	}
	return (
		<li className="actionable-value-row">
			{/* Keep the original three direct grid cells. Only the noninteractive
			    text cell is swipable; the amount and action rail never move. */}
			<SwipeGesture disabled={editBlocked || gestureDisabled} onLeft={() => openEditor(editTrigger.current)}>
				<strong>{r.description || r.merchant || r.categoryName || 'Movimento'}</strong>
				<p className="muted">
					{r.date} · {r.account}
					{!hidden && <> · {r.type}</>}
				</p>
				<p>
					{r.categoryId ? r.categoryName : 'Non classificato'}
					{r.historicalCategory && r.categoryName !== r.historicalCategory && <small> · Storico: {r.historicalCategory}</small>}
				</p>
			</SwipeGesture>
			<span className="number" data-value-tone={movementValueTone(r, catalog, hidden)}>
				{amountText}
			</span>
			<div className="actions actionable-value-row__actions">
				<Button
					disabled={blocked || !r.editable || r.storageType === 'Trasferimento' || !r.allowedCategoryKinds.length}
					onClick={(e) => onCategory(e.currentTarget)}
				>
					Cambia categoria
				</Button>
				<Button ref={editTrigger} disabled={editBlocked} onClick={(e) => openEditor(e.currentTarget)}>
					Modifica movimento
				</Button>
				{r.routing.eligible && (
					<Button disabled={blocked} onClick={(e) => onRoute(e.currentTarget)}>
						Cambia destinazione
					</Button>
				)}
			</div>
		</li>
	);
}
