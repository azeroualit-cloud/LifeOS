import { CompletedTasksDelete } from './CompletedTasksDelete';
import { useRef, useState } from 'react';
import { useInlineConfirmationFocus } from '../../ui/useInlineConfirmationFocus';
import { Panel, Button } from '../../ui/primitives';
import { SwipeGesture } from '../../ui/SwipeGesture';
import { Checkmark } from '../../ui/Checkmark';
import { ReorderList } from '../../ui/ReorderList';
import type { ActivityView, ActivityCommand, Task, Category } from './api';
export function TaskGroup({
	view,
	category,
	disabled,
	mutationDisabled = false,
	onSave,
	onEdit,
}: {
	view: ActivityView;
	category: Category;
	disabled: boolean;
	mutationDisabled?: boolean;
	onSave: (c: ActivityCommand) => Promise<boolean>;
	onEdit: (t: Task) => void;
}) {
	const tasks = view.tasks.filter((t) => t.category === category.key),
		open = tasks.filter((t) => t.status === 'todo');
	const [reorder, setReorder] = useState(false),
		[deleting, setDeleting] = useState<Task | null>(null),
		[bulk, setBulk] = useState<Task[] | null>(null);
	const opener = useRef<HTMLButtonElement>(null);
	const { cancelRef, descriptionId, restoreOnCancel } = useInlineConfirmationFocus(!!deleting, opener);
	const token = view.taskOrderTokens[category.key];
	const toggleStatus = (t: Task) =>
		void onSave({
			type: 'task_status',
			requestId: crypto.randomUUID(),
			sourceId: t.id,
			expectedToken: t.token,
			status: t.status === 'done' ? (t.sectionStatus === 'waiting' ? 'waiting' : 'todo') : 'done',
		});
	const order = (ids: string[]) => {
		if (token)
			void onSave({
				type: 'task_reorder',
				requestId: crypto.randomUUID(),
				category: category.key,
				ids: ids.map(Number),
				expectedToken: token,
			});
	};
	return (
		<Panel title={category.label}>
			{(open.length > 1 || reorder) && (
				<div className="actions">
					<Button disabled={disabled || !!deleting || !!bulk || (!reorder && mutationDisabled)} onClick={() => setReorder((v) => !v)}>
						{reorder ? 'Fine riordino' : 'Riordina attività'}
					</Button>
				</div>
			)}
			{reorder && token ? (
				<ReorderList
					items={open.map((t) => ({ id: String(t.id), label: t.title }))}
					disabled={disabled || mutationDisabled}
					onReorder={order}
					render={(id) => <strong>{open.find((t) => String(t.id) === id)?.title}</strong>}
				/>
			) : tasks.length ? (
				<div className="task-list-container">
					<div className="task-list">
						{tasks.map((t) => (
							<SwipeGesture
								className="category-row task-row"
								key={t.uid}
								disabled={disabled || !!deleting || !!bulk}
								{...(!mutationDisabled ? { onRight: () => toggleStatus(t) } : {})}
								onLeft={() => onEdit(t)}
							>
								<div className="task-copy">
									<strong>{t.title}</strong>
									{t.notes && <p className="muted">{t.notes}</p>}
									{t.dueDate && <small>Scadenza {t.dueDate}</small>}
								</div>
								<small className="task-status">
									{t.status === 'done' ? 'Completata' : t.status === 'waiting' ? 'In attesa' : 'Da fare'}
								</small>
								<div className="actions task-actions">
									<Button
										aria-label={(t.status === 'done' ? 'Riapri ' : 'Completa ') + t.title}
										title={t.status === 'done' ? 'Riapri' : 'Completa'}
										aria-pressed={t.status === 'done'}
										disabled={disabled || mutationDisabled || !!deleting || !!bulk}
										onClick={() => toggleStatus(t)}
									>
										<Checkmark checked={t.status === 'done'} />
									</Button>
									<Button disabled={disabled || !!deleting || !!bulk} onClick={() => onEdit(t)}>
										Modifica
									</Button>
									<Button
										aria-label={'Elimina attività ' + t.title}
										disabled={disabled || !!deleting || !!bulk}
										onClick={(e) => {
											opener.current = e.currentTarget;
											setDeleting(t);
										}}
									>
										Elimina
									</Button>
								</div>
							</SwipeGesture>
						))}
					</div>
				</div>
			) : null}
			{!reorder && (
				<CompletedTasksDelete
					tasks={tasks}
					category={category.key}
					disabled={disabled || !!deleting}
					snapshot={bulk}
					onChange={setBulk}
					onSave={onSave}
				/>
			)}
			{!tasks.length && <p className="muted">Nessuna attività</p>}
			{deleting && (
				<div role="group" aria-label="Conferma eliminazione attività">
					<p id={descriptionId}>Eliminare {deleting.title}?</p>
					<div className="actions">
						<Button
							variant="primary"
							aria-describedby={descriptionId}
							disabled={disabled || mutationDisabled}
							onClick={async () => {
								if (
									await onSave({
										type: 'task_delete',
										requestId: crypto.randomUUID(),
										uid: deleting.uid,
										sourceId: deleting.id,
										expectedToken: deleting.token,
									})
								)
									setDeleting(null);
							}}
						>
							Conferma eliminazione attività
						</Button>
						<Button
							ref={cancelRef}
							aria-describedby={descriptionId}
							disabled={disabled}
							onClick={() => {
								restoreOnCancel();
								setDeleting(null);
							}}
						>
							Annulla
						</Button>
					</div>
				</div>
			)}
		</Panel>
	);
}
