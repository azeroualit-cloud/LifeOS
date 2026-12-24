import { PersonalEventsPanel, type PersonalMode } from './personal/PersonalEventsPanel';
import { isPersonalSummary, personalPath } from './personal/api';
import { ShiftEditor } from './ShiftEditor';
import { Checkmark } from '../../ui/Checkmark';
import { useState, useEffect } from 'react';
import { currentMonth } from '../../core/format';
import { useQuery } from '../../core/useQuery';
import { useCommandMutation } from '../../core/useCommandMutation';
import { Button, Panel } from '../../ui/primitives';
import { isActivityView, createActivity, type ActivityCommand, type Task } from './api';
import { ActivityEditor } from './ActivityEditor';
import { MonthGrid } from './MonthGrid';
import './activities.css';
function ActivityPage({ calendar = false }: { calendar?: boolean }) {
	const [month, setMonth] = useState(currentMonth),
		[editor, setEditor] = useState<true | Task | null>(null),
		[scope, setScope] = useState<string | null>(null),
		[shiftOpen, setShiftOpen] = useState(false),
		[personal, setPersonal] = useState<PersonalMode | null>(null);
	const personalSummary = useQuery(personalPath(month), isPersonalSummary, calendar);
	const { data, loading, error, refresh } = useQuery('/api/v2/activities?' + new URLSearchParams({ month }), isActivityView);
	useEffect(() => {
		if (data) setScope(data.clientScope);
	}, [data]);
	const { ready, saving, pending, notice, run } = useCommandMutation(createActivity, refresh, scope, 'activities');
	async function save(c?: ActivityCommand) {
		if (await run(c)) {
			setEditor(null);
			if (c?.type === 'paint_shift') setShiftOpen(false);
		}
	}
	const blocked = !ready || loading || saving || !!pending || !!error;
	return (
		<main className="page">
			<header className="page-header">
				<div>
					<p className="eyebrow">Organizzazione</p>
					<h1>{calendar ? 'Calendario' : 'Attività'}</h1>
				</div>
				<div className="actions">
					{calendar && (
						<label>
							Mese
							<input
								type="month"
								value={month}
								onChange={(e) => {
									if (e.target.value) {
										setMonth(e.target.value);
										setPersonal(null);
										setEditor(null);
									}
								}}
								disabled={saving || !!pending}
							/>
						</label>
					)}
					<Button onClick={refresh} disabled={loading || saving}>
						Aggiorna
					</Button>
					{calendar && (
						<Button onClick={() => setShiftOpen((v) => !v)} disabled={blocked || !data}>
							Modifica turno
						</Button>
					)}
					{calendar && (
						<>
							<Button
								onClick={() => setPersonal({ mode: 'list', day: data?.today.slice(0, 7) === month ? data.today : month + '-01' })}
								disabled={!data || blocked}
							>
								Mostra incontri personali
							</Button>
							<Button
								onClick={() => setPersonal({ mode: 'add', day: data?.today.slice(0, 7) === month ? data.today : month + '-01' })}
								disabled={!data || blocked}
							>
								Nuovo incontro personale
							</Button>
						</>
					)}
					<Button variant="primary" onClick={() => setEditor(true)} disabled={blocked || !data}>
						{calendar ? 'Nuovo incontro' : 'Nuova attività'}
					</Button>
				</div>
			</header>
			{loading && <p role="status">Aggiornamento.</p>}
			{error && <p role="alert">{error}</p>}
			{notice && <p role="status">{notice}</p>}
			{pending && (
				<Button onClick={() => void save()} disabled={saving || loading}>
					Riprova
				</Button>
			)}
			{personal && calendar && (
				<PersonalEventsPanel
					key={personal.mode + ':' + month}
					month={month}
					mode={personal}
					onClose={() => setPersonal(null)}
					onChanged={personalSummary.refresh}
				/>
			)}
			{shiftOpen && calendar && data && (
				<ShiftEditor key={data.month} view={data} disabled={blocked} onSave={(c) => void save(c)} onCancel={() => setShiftOpen(false)} />
			)}
			{editor && data && (
				<ActivityEditor
					key={editor === true ? 'new' : editor.uid}
					task={editor === true ? null : editor}
					view={data}
					calendar={calendar}
					disabled={blocked}
					onSave={(c) => void save(c)}
					onCancel={() => setEditor(null)}
				/>
			)}
			{data &&
				(calendar ? (
					<MonthGrid view={data} disabled={blocked} onSave={(c) => void save(c)} personalDays={personalSummary.data?.days ?? []} />
				) : (
					<div className="catalog-grid">
						{data.categories.map((c) => (
							<Panel key={c.key} title={c.label}>
								{data.tasks
									.filter((t) => t.category === c.key)
									.map((t) => (
										<div className="category-row" key={t.uid}>
											<div>
												<strong>{t.title}</strong>
												{t.notes && <p className="muted">{t.notes}</p>}
												{t.dueDate && <small>Scadenza {t.dueDate}</small>}
											</div>
											<small>{t.status === 'done' ? 'Completata' : t.status === 'waiting' ? 'In attesa' : 'Da fare'}</small>
											<div className="actions task-actions">
												<Button
													aria-label={(t.status === 'done' ? 'Riapri ' : 'Completa ') + t.title}
													title={t.status === 'done' ? 'Riapri' : 'Completa'}
													aria-pressed={t.status === 'done'}
													disabled={blocked}
													onClick={() =>
														void save({
															type: 'task_status',
															requestId: crypto.randomUUID(),
															sourceId: t.id,
															expectedToken: t.token,
															status: t.status === 'done' ? (t.sectionStatus === 'waiting' ? 'waiting' : 'todo') : 'done',
														})
													}
												>
													<Checkmark checked={t.status === 'done'} />
												</Button>
												<Button onClick={() => setEditor(t)} disabled={blocked}>
													Modifica
												</Button>
											</div>
										</div>
									))}
								{!data.tasks.some((t) => t.category === c.key) && <p className="muted">Nessuna attività</p>}
							</Panel>
						))}
						{data.tasks
							.filter((t) => !data.categories.some((c) => c.key === t.category))
							.map((t) => (
								<Panel key={t.uid} title={t.title}>
									<p>{t.notes}</p>
									<small>Categoria non disponibile: {t.category}</small>
								</Panel>
							))}
					</div>
				))}
		</main>
	);
}
export const ActivitiesPage = () => <ActivityPage />;
export const CalendarPage = () => <ActivityPage calendar />;
