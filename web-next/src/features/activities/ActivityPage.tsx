import { ActivityCategories } from './ActivityCategories';
import { PersonalEventsPanel, type PersonalMode } from './personal/PersonalEventsPanel';
import { isPersonalSummary, personalPath } from './personal/api';
import { ShiftEditor } from './ShiftEditor';
import { TaskGroup } from './TaskGroup';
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
		[showCategories, setShowCategories] = useState(false),
		[personal, setPersonal] = useState<PersonalMode | null>(null);
	const personalSummary = useQuery(personalPath(month), isPersonalSummary, calendar);
	const { data, loading, error, refresh } = useQuery('/api/v2/activities?' + new URLSearchParams({ month }), isActivityView);
	useEffect(() => {
		if (data) setScope(data.clientScope);
	}, [data]);
	const { ready, saving, pending, notice, run } = useCommandMutation(createActivity, refresh, scope, 'activities');
	async function save(c?: ActivityCommand) {
		const applied = await run(c);
		if (applied) {
			setEditor(null);
			if (c?.type === 'paint_shift') setShiftOpen(false);
		}
		return applied;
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
					{!calendar && (
						<Button disabled={blocked || !data} onClick={() => setShowCategories(true)}>
							Gestisci categorie
						</Button>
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
			{showCategories && !calendar && data && (
				<ActivityCategories view={data} disabled={blocked} onSave={save} onClose={() => setShowCategories(false)} />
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
							<TaskGroup key={c.key} view={data} category={c} disabled={blocked || showCategories} onSave={save} onEdit={setEditor} />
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
