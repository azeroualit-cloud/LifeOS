import { useEffect, useRef, useState } from 'react';
import { Button, Panel } from '../../ui/primitives';
import type { Category, ActivityCommand, Event } from './api';
export function EventSeriesEditor({
	event,
	categories,
	observed,
	readReady,
	disabled,
	submitDisabled = false,
	onSave,
	onCancel,
}: {
	event: Event;
	categories: Category[];
	observed: Event | undefined;
	readReady: boolean;
	disabled: boolean;
	submitDisabled?: boolean;
	onSave: (c: ActivityCommand) => Promise<boolean>;
	onCancel: () => void;
}) {
	const [mode, setMode] = useState<'edit' | 'split' | 'delete'>('edit'),
		[title, setTitle] = useState(event.title),
		[day, setDay] = useState(event.seriesDay),
		[category, setCategory] = useState(event.category),
		[due, setDue] = useState(event.dueDate ?? ''),
		[start, setStart] = useState(event.startTime ?? ''),
		[end, setEnd] = useState(event.endTime ?? ''),
		[frequency, setFrequency] = useState(event.frequency),
		[until, setUntil] = useState(event.untilDay ?? ''),
		[notes, setNotes] = useState(event.notes),
		[location, setLocation] = useState(event.location);
	const ref = useRef<HTMLDivElement>(null);
	useEffect(() => {
		ref.current?.scrollIntoView({ block: 'nearest', behavior: 'instant' });
		ref.current?.querySelector('input')?.focus({ preventScroll: true });
	}, []);
	const stale = readReady && (!observed || observed.seriesToken !== event.seriesToken);
	async function save() {
		if (disabled || submitDisabled || !readReady || stale) return;
		const base = { requestId: crypto.randomUUID(), sourceId: event.id, uid: event.uid, expectedToken: event.seriesToken };
		const c: ActivityCommand =
			mode === 'delete'
				? { ...base, type: 'event_delete' }
				: {
						...base,
						type: mode === 'split' ? 'event_split' : 'event_edit',
						...(mode === 'split' ? { from: event.day } : {}),
						title,
						day,
						category,
						dueDate: due || null,
						startTime: start || null,
						endTime: end || null,
						frequency,
						untilDay: until || null,
						notes,
						location,
					};
		if (await onSave(c)) onCancel();
	}
	return (
		<div ref={ref}>
			<Panel title={mode === 'delete' ? 'Elimina incontro' : mode === 'split' ? 'Modifica da questa occorrenza' : 'Modifica incontro'}>
				{event.frequency !== 'none' && mode !== 'delete' && (
					<div className="actions">
						<Button
							variant={mode === 'edit' ? 'primary' : 'secondary'}
							disabled={disabled || stale}
							onClick={() => {
								setMode('edit');
								setDay(event.seriesDay);
							}}
						>
							Intera serie
						</Button>
						<Button
							variant={mode === 'split' ? 'primary' : 'secondary'}
							disabled={disabled || stale}
							onClick={() => {
								setMode('split');
								setDay(event.day);
							}}
						>
							Da questa occorrenza
						</Button>
					</div>
				)}
				<form
					onSubmit={(e) => {
						e.preventDefault();
						void save();
					}}
				>
					{mode === 'delete' ? (
						<p>
							Eliminare {event.title}
							{event.frequency !== 'none' ? ' e tutte le sue occorrenze' : ''}? Questa operazione rimuove anche lo storico della serie.
						</p>
					) : (
						<>
							{mode === 'split' && (
								<p className="muted">
									Le occorrenze precedenti al {event.day} restano intatte. Se esistono completamenti o salti futuri, il server impedisce la
									modifica.
								</p>
							)}
							<div className="filter-grid">
								<label>
									Titolo incontro
									<input value={title} onChange={(e) => setTitle(e.target.value)} required maxLength={160} disabled={disabled || stale} />
								</label>
								<label>
									Data incontro
									<input type="date" value={day} onChange={(e) => setDay(e.target.value)} required disabled={disabled || stale} />
								</label>
								<label>
									Categoria incontro
									<select
										aria-label="Categoria incontro"
										value={category}
										onChange={(e) => setCategory(e.target.value)}
										disabled={disabled || stale}
									>
										{categories.map((c) => (
											<option key={c.key} value={c.key}>
												{c.label}
											</option>
										))}
									</select>
								</label>
								<label>
									Scadenza
									<input type="date" value={due} min={day} onChange={(e) => setDue(e.target.value)} disabled={disabled || stale} />
								</label>
								<label>
									Ora inizio
									<input
										type="time"
										value={start}
										onChange={(e) => {
											setStart(e.target.value);
											if (!e.target.value) setEnd('');
										}}
										disabled={disabled || stale}
									/>
								</label>
								<label>
									Ora fine
									<input
										type="time"
										value={end}
										min={start || undefined}
										onChange={(e) => setEnd(e.target.value)}
										disabled={disabled || stale || !start}
									/>
								</label>
								<label>
									Ricorrenza
									<select
										aria-label="Ricorrenza"
										value={frequency}
										onChange={(e) => {
											setFrequency(e.target.value);
											if (e.target.value === 'none') setUntil('');
										}}
										disabled={disabled || stale}
									>
										<option value="none">Nessuna</option>
										<option value="weekly">Settimanale</option>
										<option value="monthly">Mensile</option>
										<option value="yearly">Annuale</option>
									</select>
								</label>
								{frequency !== 'none' && (
									<label>
										Fino al
										<input type="date" min={day} value={until} onChange={(e) => setUntil(e.target.value)} disabled={disabled || stale} />
									</label>
								)}
								<label>
									Luogo
									<input maxLength={160} value={location} onChange={(e) => setLocation(e.target.value)} disabled={disabled || stale} />
								</label>
							</div>
							<label>
								Note incontro
								<textarea maxLength={1000} value={notes} onChange={(e) => setNotes(e.target.value)} disabled={disabled || stale} />
							</label>
						</>
					)}
					{stale && <p role="alert">La serie è cambiata altrove: chiudi e riaprila prima di salvare.</p>}
					<div className="actions">
						<Button variant="primary" type="submit" disabled={disabled || submitDisabled || stale}>
							{mode === 'delete' ? 'Conferma eliminazione incontro' : mode === 'split' ? 'Salva nuova serie' : 'Salva incontro'}
						</Button>
						{mode !== 'delete' && (
							<Button type="button" disabled={disabled || stale} onClick={() => setMode('delete')}>
								Elimina incontro
							</Button>
						)}
						<Button type="button" disabled={disabled} onClick={onCancel}>
							Annulla
						</Button>
					</div>
				</form>
			</Panel>
		</div>
	);
}
