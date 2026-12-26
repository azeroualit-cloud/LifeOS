import { useState } from 'react';
import { Button, Panel } from '../../ui/primitives';
import type { ActivityView, CreateActivity, Task } from './api';
export function ActivityEditor({
	view,
	calendar,
	initialDay,
	task,
	disabled,
	submitDisabled = false,
	onSave,
	onCancel,
}: {
	view: Pick<ActivityView, 'month' | 'today' | 'categories'>;
	calendar: boolean;
	initialDay?: string | undefined;
	task: Task | null;
	disabled: boolean;
	submitDisabled?: boolean;
	onSave: (data: CreateActivity) => void;
	onCancel: () => void;
}) {
	const [title, setTitle] = useState(task?.title ?? ''),
		[notes, setNotes] = useState(task?.notes ?? ''),
		[category, setCategory] = useState(task?.category ?? view.categories[0]?.key ?? ''),
		[day, setDay] = useState(
			task?.scheduledDate ?? (calendar ? (initialDay ?? (view.today.slice(0, 7) === view.month ? view.today : view.month + '-01')) : ''),
		),
		[due, setDue] = useState(task?.dueDate ?? ''),
		[start, setStart] = useState(task?.scheduledTime ?? ''),
		[end, setEnd] = useState(''),
		[location, setLocation] = useState(task?.location ?? ''),
		[frequency, setFrequency] = useState('none'),
		[until, setUntil] = useState(''),
		[error, setError] = useState('');
	const validCategory = view.categories.some((c) => c.key === category);
	function submit() {
		if (disabled || submitDisabled || !validCategory) return;
		if ((end && (!start || end < start)) || (due && day && due < day) || (until && day && until < day)) {
			setError('Controlla inizio, fine e scadenza.');
			return;
		}
		setError('');
		onSave({
			requestId: crypto.randomUUID(),
			...(task
				? { type: 'edit_task' as const, uid: task.uid, sourceId: task.id, expectedToken: task.token, scheduledTime: task.scheduledTime }
				: {}),
			title,
			notes,
			category,
			day: day || null,
			dueDate: due || null,
			startTime: day ? start || null : null,
			endTime: day ? end || null : null,
			location,
			frequency: day ? frequency : 'none',
			untilDay: day && frequency !== 'none' ? until || null : null,
		});
	}
	return (
		<Panel title={task ? 'Modifica attività' : calendar ? 'Nuovo incontro' : 'Nuova attività'}>
			<form
				onSubmit={(e) => {
					e.preventDefault();
					submit();
				}}
			>
				<label>
					Titolo
					<input value={title} onChange={(e) => setTitle(e.target.value)} required maxLength={160} disabled={disabled} />
				</label>
				<label>
					Categoria
					<select value={category} onChange={(e) => setCategory(e.target.value)} required disabled={disabled}>
						{!validCategory && category && (
							<option value={category} disabled>
								Categoria non disponibile
							</option>
						)}
						{view.categories.map((c) => (
							<option key={c.key} value={c.key}>
								{c.label}
							</option>
						))}
					</select>
					{!disabled && !validCategory && category && (
						<small role="status">Categoria non più disponibile. Scegline una prima di salvare.</small>
					)}
				</label>
				<div className="filter-grid">
					<label>
						Data incontro
						<input type="date" value={day} onChange={(e) => setDay(e.target.value)} required={calendar} disabled={disabled} />
					</label>
					<label>
						Scadenza
						<input type="date" value={due} onChange={(e) => setDue(e.target.value)} disabled={disabled} />
					</label>
				</div>
				{day && (
					<>
						<div className="filter-grid">
							<label>
								Ora inizio
								<input type="time" value={start} onChange={(e) => setStart(e.target.value)} disabled={disabled} />
							</label>
							<label>
								Ora fine
								<input type="time" value={end} onChange={(e) => setEnd(e.target.value)} disabled={disabled} />
							</label>
						</div>
						<label>
							Ripetizione
							<select value={frequency} onChange={(e) => setFrequency(e.target.value)} disabled={disabled}>
								<option value="none">Una volta</option>
								<option value="weekly">Settimanale</option>
								<option value="monthly">Mensile</option>
								<option value="yearly">Annuale</option>
							</select>
						</label>
						{frequency !== 'none' && (
							<label>
								Ripeti fino a<input type="date" value={until} onChange={(e) => setUntil(e.target.value)} disabled={disabled} />
							</label>
						)}
						<label>
							Luogo
							<input value={location} onChange={(e) => setLocation(e.target.value)} maxLength={160} disabled={disabled} />
						</label>
					</>
				)}
				<label>
					Note
					<textarea value={notes} onChange={(e) => setNotes(e.target.value)} maxLength={1000} rows={3} disabled={disabled} />
				</label>
				{error && <p role="alert">{error}</p>}
				<div className="actions">
					<Button type="submit" variant="primary" disabled={disabled || submitDisabled || !validCategory}>
						Salva attività
					</Button>
					<Button type="button" onClick={onCancel} disabled={disabled}>
						Annulla
					</Button>
				</div>
			</form>
		</Panel>
	);
}
