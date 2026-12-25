import { useRef } from 'react';
import { useInlineConfirmationFocus } from '../../ui/useInlineConfirmationFocus';
import { Button } from '../../ui/primitives';
import type { ActivityCommand, Task } from './api';
export function CompletedTasksDelete({
	tasks,
	category,
	disabled,
	snapshot,
	onChange,
	onSave,
}: {
	tasks: Task[];
	category: string;
	disabled: boolean;
	snapshot: Task[] | null;
	onChange: (tasks: Task[] | null) => void;
	onSave: (c: ActivityCommand) => Promise<boolean>;
}) {
	const opener = useRef<HTMLButtonElement>(null);
	const { cancelRef, descriptionId, restoreOnCancel } = useInlineConfirmationFocus(!!snapshot, opener);
	const completed = tasks.filter((t) => t.status === 'done');
	if (!completed.length && !snapshot) return null;
	if (!snapshot)
		return (
			<Button ref={opener} disabled={disabled || completed.length > 500} onClick={() => onChange(completed)}>
				Elimina completate
			</Button>
		);
	const stale =
		snapshot.length !== completed.length ||
		snapshot.some((t) => !completed.some((c) => c.id === t.id && c.token === t.token && c.uid === t.uid));
	return (
		<div role="group" aria-label="Conferma eliminazione completate">
			<p id={descriptionId}>Eliminare {snapshot.length} attività completate di questa categoria? Le altre restano invariate.</p>
			<ul>
				{snapshot.map((t) => (
					<li key={t.uid}>{t.title}</li>
				))}
			</ul>
			{stale && <p role="alert">Le attività sono cambiate. Annulla e verifica la nuova selezione.</p>}
			<div className="actions">
				<Button
					variant="primary"
					aria-describedby={descriptionId}
					disabled={disabled || stale}
					onClick={async () => {
						if (
							await onSave({
								type: 'task_delete_completed',
								requestId: crypto.randomUUID(),
								category,
								items: snapshot.map((t) => ({ sourceId: t.id, uid: t.uid, expectedToken: t.token })),
							})
						)
							onChange(null);
					}}
				>
					Conferma eliminazione completate
				</Button>
				<Button
					ref={cancelRef}
					aria-describedby={descriptionId}
					disabled={disabled}
					onClick={() => {
						restoreOnCancel();
						onChange(null);
					}}
				>
					Annulla
				</Button>
			</div>
		</div>
	);
}
