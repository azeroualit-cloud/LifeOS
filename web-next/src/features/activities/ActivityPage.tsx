import { NearbyDays } from './NearbyDays';
import { browserOffline, offlineDraftMessage, useBrowserOffline } from '../../core/browserOffline';
import { useCalendarDay } from './useCalendarDay';
import { useRoutePeriod } from '../../core/routePeriod';
import { useWebLayout, LayoutSettings, layoutGridAttrs } from '../preferences/WebLayout';
import { RoutineManager } from './RoutineManager';
import { EventSeriesEditor } from './EventSeriesEditor';
import { ActivityCategories } from './ActivityCategories';
import { PersonalEventsPanel, type PersonalMode } from './personal/PersonalEventsPanel';
import { isPersonalSummary, personalPath } from './personal/api';
import { ShiftEditor } from './ShiftEditor';
import { TaskGroup } from './TaskGroup';
import { useState, useEffect, useRef } from 'react';
import { useQuery } from '../../core/useQuery';
import { useCommandMutation } from '../../core/useCommandMutation';
import { Button, Panel } from '../../ui/primitives';
import {
	isActivityView,
	createActivity,
	type ActivityCommand,
	type CreateActivity,
	type ActivityView,
	type Task,
	type Event,
	type Category,
} from './api';
import { ActivityEditor } from './ActivityEditor';
import { MonthGrid } from './MonthGrid';
import './activities.css';
type EditorView = Pick<ActivityView, 'month' | 'today' | 'categories'>;
type EditorSession = { value: true | Task; scope: string; view: EditorView; initialDay: string | undefined };
type EventSession = { value: Event; month: string; scope: string; categories: Category[] };
function ActivityPage({ calendar = false }: { calendar?: boolean }) {
	const offline = useBrowserOffline();
	const layout = useWebLayout('activities', !calendar);
	const periodGuard = useRef(false);
	const [month, setMonth] = useRoutePeriod(calendar ? 'calendar' : null, periodGuard);
	const [editorSession, setEditorSession] = useState<EditorSession | null>(null),
		[eventSession, setEventSession] = useState<EventSession | null>(null),
		[scope, setScope] = useState<string | null>(null),
		[shiftOpen, setShiftOpen] = useState(false),
		[showCategories, setShowCategories] = useState(false),
		[showHabits, setShowHabits] = useState(false),
		[personal, setPersonal] = useState<PersonalMode | null>(null);
	const personalSummary = useQuery(personalPath(month), isPersonalSummary, calendar);
	const { data, loading, error, refresh, denied, failure } = useQuery(
		'/api/v2/activities?' + new URLSearchParams({ month }),
		isActivityView,
	);
	const dayView = useCalendarDay(month, data?.today);
	useEffect(() => {
		if (data) setScope(data.clientScope);
	}, [data]);
	// Only the ordinary form's local descriptor and category options survive a
	// transient read. Agenda, shifts and personal panels keep their
	// existing data paths; no full stale ActivityView is retained for rendering.
	const transient = failure && ['network', 'timeout', 'server', 'rate-limited'].includes(failure.kind);
	const editor =
		editorSession &&
		!denied &&
		editorSession.view.month === month &&
		(data ? data.month === month && data.clientScope === editorSession.scope : loading || transient)
			? editorSession.value
			: null;
	const editorView = editorSession && editor ? (data ?? editorSession.view) : null;
	useEffect(() => {
		if (editorSession && !editor) setEditorSession(null);
	}, [editorSession, editor]);
	function setEditor(value: true | Task | null) {
		if (!value) setEditorSession(null);
		else if (data?.month === month && !denied)
			setEditorSession({
				value,
				scope: data.clientScope,
				view: { month: data.month, today: data.today, categories: data.categories },
				initialDay: calendar && dayView.dayMode ? dayView.day : undefined,
			});
	}
	// A series draft includes its original occurrence and edit/split intent. Keep
	// its form mounted through ordinary same-month read failures, not the agenda.
	const eventEditor =
		eventSession &&
		!denied &&
		eventSession.month === month &&
		(data ? data.month === month && data.clientScope === eventSession.scope : loading || transient)
			? eventSession.value
			: null;
	const observedEvent =
		data && eventEditor ? data.events.find((event) => event.uid === eventEditor.uid && event.day === eventEditor.day) : undefined;
	useEffect(() => {
		if (eventSession && !eventEditor) setEventSession(null);
	}, [eventSession, eventEditor]);
	function setEventEditor(value: Event | null) {
		if (!value) setEventSession(null);
		else if (data?.month === month && !denied) setEventSession({ value, month, scope: data.clientScope, categories: data.categories });
	}
	const { ready, saving, pending, notice, noticeTone, run } = useCommandMutation(createActivity, refresh, scope, 'activities');
	async function save(c?: ActivityCommand) {
		if (c && browserOffline()) return false;
		const applied = await run(c);
		if (applied) {
			setEditor(null);
			if (c?.type === 'paint_shift') setShiftOpen(false);
		}
		return applied;
	}
	const blocked = !ready || loading || saving || !!pending || !!error;
	async function saveSeries(c: ActivityCommand) {
		if (
			blocked ||
			!data ||
			!eventEditor ||
			!eventSession ||
			data.month !== month ||
			data.clientScope !== eventSession.scope ||
			!observedEvent ||
			observedEvent.seriesToken !== eventEditor.seriesToken
		)
			return false;
		return save(c);
	}
	function saveOrdinary(c: CreateActivity) {
		if (
			blocked ||
			!data ||
			!editor ||
			data.month !== month ||
			data.clientScope !== editorSession?.scope ||
			!data.categories.some((category) => category.key === c.category)
		)
			return;
		void save(c);
	}
	periodGuard.current = !!editor || !!eventEditor || shiftOpen || !!personal || saving || !!pending;
	const createAction = (
		<Button variant="primary" onClick={() => { setShowHabits(false); setEditor(true); }} disabled={blocked || !data || !!eventEditor}>
			{calendar ? 'Nuovo incontro' : 'Nuova attività'}
		</Button>
	);
	return (
		<main className="page" data-web-density={calendar ? undefined : layout.layout.density}>
			<header className="page-header">
				<div>
					<p className="eyebrow">Organizzazione</p>
					<h1>{calendar ? 'Calendario' : 'Attività'}</h1>
				</div>
				<div className={'actions' + (calendar ? ' calendar-toolbar' : '')}>
					{calendar && (
						<label>
							Mese
							<input
								type="month"
								value={month}
								onChange={(e) => {
									if (e.target.value) {
										setMonth(e.target.value);
										setEventEditor(null);
										setPersonal(null);
										setEditor(null);
									}
								}}
								disabled={saving || !!pending}
							/>
						</label>
					)}
					<Button
						onClick={() => {
							refresh();
							if (calendar) personalSummary.refresh();
						}}
						aria-busy={loading} disabled={loading || saving}
					>
						Aggiorna
					</Button>
					{calendar && dayView.mobile && (
						<>
							{dayView.dayMode && (
								<label>
									Giorno calendario
									<input
										type="date"
										min={dayView.from}
										max={dayView.max}
										value={dayView.day}
										onChange={(e) => dayView.select(e.target.value)}
										disabled={blocked || periodGuard.current}
									/>
								</label>
							)}
							<Button onClick={dayView.toggle} disabled={blocked || periodGuard.current}>
								{dayView.dayMode ? 'Agenda del mese' : 'Vista giorno'}
							</Button>
						</>
					)}
					{calendar && (
						<div className="calendar-operations">
							<Button onClick={() => setShiftOpen((v) => !v)} disabled={blocked || !data || !!eventEditor}>
								Modifica turno
							</Button>
							<Button
								onClick={() => setPersonal({ mode: 'list', day: data?.today.slice(0, 7) === month ? data.today : month + '-01' })}
								disabled={!data || blocked || !!eventEditor}
							>
								Mostra incontri personali
							</Button>
							<Button
								onClick={() => setPersonal({ mode: 'add', day: data?.today.slice(0, 7) === month ? data.today : month + '-01' })}
								disabled={!data || blocked || !!eventEditor}
							>
								Nuovo incontro personale
							</Button>
							{createAction}
						</div>
					)}
					{!calendar && (
						<Button
							disabled={blocked || !data || !!eventEditor}
							onClick={() => {
								setShowHabits(false);
								setShowCategories(true);
							}}
						>
							Gestisci categorie
						</Button>
					)}
					{!calendar && (
						<Button
							disabled={blocked || !!editor}
							onClick={() => {
								setShowCategories(false);
								setShowHabits(true);
							}}
						>
							Gestisci abitudini
						</Button>
					)}
					{!calendar && createAction}
				</div>
			</header>
			{calendar && dayView.dayMode && (
				<NearbyDays day={dayView.day} max={dayView.max} select={dayView.select} disabled={blocked || periodGuard.current} />
			)}
			{loading && <p role="status">Aggiornamento.</p>}
			{error && <p role="alert">{error}</p>}
			{editor && transient && !data && (
				<p role="status">Bozza conservata. Riprova per verificare le categorie e il mese prima di salvare.</p>
			)}
			{eventEditor && transient && !data && <p role="status">Bozza conservata. Aggiorna il calendario prima di salvare la serie.</p>}
			{notice && (
				<p role="status" data-state-tone={noticeTone}>
					{notice}
				</p>
			)}
			{offline && !pending && !saving && <p role="status">{offlineDraftMessage}</p>}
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
				<ShiftEditor key={data.month} view={data} disabled={blocked} submitDisabled={offline} onSave={(c) => void save(c)} onCancel={() => setShiftOpen(false)} />
			)}
			{showCategories && !calendar && data && (
				<ActivityCategories view={data} disabled={blocked} onSave={save} onClose={() => setShowCategories(false)} />
			)}
			{eventEditor && eventSession && (
				<EventSeriesEditor
					key={eventEditor.uid + ':' + eventEditor.day}
					event={eventEditor}
					categories={data?.categories ?? eventSession.categories}
					observed={observedEvent}
					readReady={!!data && !loading}
					disabled={blocked || !data}
					submitDisabled={offline}
					onSave={saveSeries}
					onCancel={() => setEventEditor(null)}
				/>
			)}
			{editor && editorView && (
				<ActivityEditor
					key={editor === true ? 'new' : editor.uid}
					task={editor === true ? null : editor}
					view={editorView}
					calendar={calendar}
					initialDay={editorSession?.initialDay}
					disabled={blocked || !data}
					submitDisabled={offline}
					onSave={saveOrdinary}
					onCancel={() => setEditor(null)}
				/>
			)}
			{showHabits && !calendar ? (
				<RoutineManager onClose={() => setShowHabits(false)} />
			) : (
				data &&
				(calendar ? (
					<MonthGrid
						view={data}
						selectedDay={dayView.dayMode ? dayView.day : undefined}
						disabled={blocked || !!eventEditor}
						mutationDisabled={offline}
						onOpen={(e) => {
							setEditor(null);
							setPersonal(null);
							setShiftOpen(false);
							setEventEditor(e);
						}}
						onSave={(c) => void save(c)}
						personalDays={
							!personalSummary.loading && !personalSummary.error && personalSummary.data?.month === month ? personalSummary.data.days : null
						}
						personalLoading={personalSummary.loading}
						onPersonalRetry={personalSummary.refresh}
					/>
				) : (
					<div className="catalog-grid" {...layoutGridAttrs(layout.layout, 'categories')}>
						{!loading && !error && !data.categories.length && (
							<div role="status">
								<p>Nessuna categoria configurata.</p>
								<p className="muted">Usa «Gestisci categorie» per aggiungerne una.</p>
							</div>
						)}
						{!loading && !error && !!data.categories.length && !data.tasks.length && (
							<div role="status">
								<p>Nessuna attività registrata.</p>
								<p className="muted">Usa «Nuova attività» per aggiungere la prima.</p>
							</div>
						)}
						{data.categories.map((c) => (
							<TaskGroup key={c.key} view={data} category={c} disabled={blocked || showCategories} mutationDisabled={offline} onSave={save} onEdit={setEditor} />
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
				))
			)}
			{!calendar && <LayoutSettings model={layout} disabled={!!editor || !!showCategories || !!showHabits || saving || !!pending} />}
		</main>
	);
}
export const ActivitiesPage = () => <ActivityPage />;
export const CalendarPage = () => <ActivityPage calendar />;
