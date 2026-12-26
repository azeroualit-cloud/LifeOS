import { browserOffline, offlineDraftMessage, useBrowserOffline } from '../../core/browserOffline';
import { useRoutePeriod } from '../../core/routePeriod';
import type { FoodNutrient } from './FoodCatalogEditor';
import { lazy, useEffect, useRef, useState } from 'react';
import { OptionalNutritionMode } from './OptionalNutritionMode';
import { useQuery } from '../../core/useQuery';
import { useCommandMutation } from '../../core/useCommandMutation';
import { Button } from '../../ui/primitives';
import { todayRome, isNutritionDay, mutateDiary, type DiaryCommand } from './api';
import type { PortionEditing } from './DiaryEditor';
import type { ManualEditing } from './ManualDiaryEditor';
type Editing = PortionEditing | ManualEditing;
type EditorSession = { value: Editing; day: string; scope: string };
type CatalogSession = { day: string; scope: string; nutrients: FoodNutrient[] };
import { NutritionDiaryLayout, NutritionDiarySkeleton } from './NutritionDiaryLayout';
import { SupplementStacks, StackRecovery, useSupplementStacks } from './SupplementStacks';
import { LayoutSettings, useWebLayout } from '../preferences/WebLayout';
import './nutrition.css';
const DiaryEditor = lazy(() => import('./DiaryEditor').then((m) => ({ default: m.DiaryEditor })));
const ManualDiaryEditor = lazy(() => import('./ManualDiaryEditor').then((m) => ({ default: m.ManualDiaryEditor })));
const FoodCatalog = lazy(() => import('./FoodCatalog').then((m) => ({ default: m.FoodCatalog })));
const NutritionStatistics = lazy(() => import('./NutritionStatistics').then((m) => ({ default: m.NutritionStatistics })));
const GoalsPanel = lazy(() => import('./GoalsPanel').then((m) => ({ default: m.GoalsPanel })));
export default function NutritionPage() {
	const layout = useWebLayout('nutrition');
	const offline = useBrowserOffline();
	const periodGuard = useRef(false);
	const [day, setDay] = useRoutePeriod('nutrition', periodGuard);
	const [editorSession, setEditorSession] = useState<EditorSession | null>(null),
		[stats, setStats] = useState(false),
		[catalog, setCatalog] = useState(false),
		[catalogSession, setCatalogSession] = useState<CatalogSession | null>(null),
		[goals, setGoals] = useState(false),
		[goalNotice, setGoalNotice] = useState(''),
		[scope, setScope] = useState<string | null>(null);
	const { data, loading, error, refresh, denied, failure } = useQuery(
		'/api/v2/nutrition/day?' + new URLSearchParams({ day }),
		isNutritionDay,
	);
	const [layoutReady, setLayoutReady] = useState(false);
	useEffect(() => {
		if (data) setScope(data.clientScope);
		if (data || error) setLayoutReady(true);
	}, [data, error]);
	// The draft belongs to the confirmed day and session that opened it. Keep
	// only this local form mounted during ordinary transient reads, not stale
	// diary totals or a draft from another day/session.
	const transient = failure && ['network', 'timeout', 'server', 'rate-limited'].includes(failure.kind);
	const editor =
		editorSession &&
		!denied &&
		editorSession.day === day &&
		(data ? data.day === day && data.clientScope === editorSession.scope : loading || transient)
			? editorSession.value
			: null;
	useEffect(() => {
		if (editorSession && !editor) setEditorSession(null);
	}, [editorSession, editor]);
	function setEditor(value: Editing | null) {
		if (!value) setEditorSession(null);
		else if (data?.day === day && !denied) setEditorSession({ value, day, scope: data.clientScope });
	}
	// Food editing needs only the validated nutrient field descriptions, not
	// stale diary values. Preserve the mounted form on a same-day transient read.
	const currentCatalog =
		catalog && data?.day === day && !denied
			? { day, scope: data.clientScope, nutrients: data.nutrients.map(({ key, name, unit }) => ({ key, name, unit })) }
			: null;
	const catalogContext =
		currentCatalog ?? (catalog && !denied && catalogSession?.day === day && !data && (loading || transient) ? catalogSession : null);
	useEffect(() => {
		if (catalog && data?.day === day && !denied)
			setCatalogSession({ day, scope: data.clientScope, nutrients: data.nutrients.map(({ key, name, unit }) => ({ key, name, unit })) });
		else if (!catalog || denied || catalogSession?.day !== day || (!loading && !transient)) setCatalogSession(null);
	}, [catalog, data, day, denied, loading, transient, catalogSession?.day]);
	const { ready, saving, pending, notice, noticeTone, run } = useCommandMutation(mutateDiary, refresh, scope, 'nutrition');
	const diaryBlocked = !ready || loading || saving || !!pending || !!error;
	const stack = useSupplementStacks(day, refresh, diaryBlocked || goals || !!editor, data?.clientScope ?? null);
	const stackDiaryBlocked = stack.resolving || stack.m.saving || stack.m.pending?.type === 'record';
	const blocked = diaryBlocked || stackDiaryBlocked;
	periodGuard.current = !!editor || goals || saving || !!pending || stackDiaryBlocked || !!stack.editing;
	async function save(command?: DiaryCommand) {
		if (command && command.type !== 'delete' && browserOffline()) return;
		if (command && (blocked || !data || !editor || data.clientScope !== editorSession?.scope || data.day !== day)) return;
		if (await run(command)) setEditor(null);
	}
	return (
		<main className="page nutrition-workspace">
			<header className="page-header">
				<div>
					<p className="eyebrow">Salute</p>
					<h1>Nutrizione</h1>
					<p className="muted">
						{day === todayRome()
							? 'Oggi'
							: new Intl.DateTimeFormat('it-IT', { dateStyle: 'long', timeZone: 'UTC' }).format(new Date(day + 'T12:00:00Z'))}
					</p>
				</div>
				<div className="actions page-primary-actions">
					<div className="date-header-actions">
						<label>
							Giorno
							<input
								type="date"
								value={day}
								onChange={(e) => {
									if (e.target.value) {
										setDay(e.target.value);
										setEditor(null);
									}
								}}
								disabled={saving || !!pending || goals || stackDiaryBlocked || !!stack.editing}
							/>
						</label>
						<Button onClick={refresh} aria-busy={loading} disabled={loading || saving || goals}>
							Aggiorna
						</Button>
					</div>
					<div className="page-entry-actions">
						<Button
							variant="primary"
							disabled={blocked || !data || goals || !!stack.editing}
							onClick={() => {
								setStats(false);
								setCatalog(false);
								setEditor({ mode: 'create' });
							}}
						>
							Aggiungi voce
						</Button>
						<Button
							disabled={blocked || !data || goals || !!stack.editing}
							onClick={() => {
								setStats(false);
								setCatalog(false);
								setEditor({ mode: 'manual-create' });
							}}
						>
							Macro a mano
						</Button>
					</div>
				</div>
			</header>
			<div className="actions segmented-actions" role="group" aria-label="Vista nutrizione">
				<Button
					aria-pressed={!stats && !catalog}
					variant={!stats && !catalog ? 'primary' : 'secondary'}
					onClick={() => {
						setCatalog(false);
						setStats(false);
					}}
				>
					Diario
				</Button>
				<Button
					aria-pressed={stats}
					variant={stats ? 'primary' : 'secondary'}
					disabled={saving || !!pending || goals || stackDiaryBlocked || !!stack.editing}
					onClick={() => {
						setEditor(null);
						setCatalog(false);
						setStats(true);
					}}
				>
					Statistiche
				</Button>
				<Button
					aria-pressed={catalog}
					variant={catalog ? 'primary' : 'secondary'}
					disabled={blocked || !!editor || goals || !!stack.editing}
					onClick={() => {
						setStats(false);
						setCatalog(true);
					}}
				>
					Catalogo alimenti
				</Button>
				<Button
					disabled={blocked || !data || !!editor || goals || !!stack.editing}
					onClick={() => {
						setStats(false);
						setCatalog(false);
						setGoalNotice('');
						setGoals(true);
					}}
				>
					Obiettivi
				</Button>
			</div>
			{goalNotice && <p role="status">{goalNotice}</p>}
			{goals && data && (
				<OptionalNutritionMode key="goals" onCancel={() => setGoals(false)}>
					<GoalsPanel
						nutrients={data.nutrients}
						onSaved={() => {
							setGoals(false);
							setGoalNotice('Obiettivi salvati.');
							refresh();
						}}
						onCancel={() => setGoals(false)}
					/>
				</OptionalNutritionMode>
			)}
			{loading && <p role="status">Aggiornamento.</p>}
			{error && <p role="alert">{error}</p>}
			{editor && transient && !data && <p role="status">Bozza conservata. Riprova per verificare il diario prima di salvare.</p>}
			{editor && editor.mode !== 'delete' && offline && !pending && !saving && <p role="status">{offlineDraftMessage}</p>}
			{notice && (
				<p role="status" data-state-tone={noticeTone}>
					{notice}
				</p>
			)}
			<StackRecovery model={stack} />
			{pending && (
				<Button disabled={saving || loading} onClick={() => void save()}>
					Riprova
				</Button>
			)}
			{editor && (
				<OptionalNutritionMode key={editor.mode} onCancel={() => setEditor(null)}>
					{editor.mode === 'manual-create' || editor.mode === 'manual-edit' ? (
						<ManualDiaryEditor
							key={editor.mode + (editor.mode === 'manual-edit' ? editor.entry.id : '')}
							editor={editor}
							day={day}
							disabled={blocked || !data}
							submitDisabled={offline}
							onSave={(c) => void save(c)}
							onCancel={() => setEditor(null)}
						/>
					) : (
						<DiaryEditor
							key={editor.mode + (editor.mode === 'create' ? '' : editor.entry.id)}
							editor={editor}
							day={day}
							disabled={blocked || !data}
							submitDisabled={offline && editor.mode !== 'delete'}
							onSave={(c) => void save(c)}
							onCancel={() => setEditor(null)}
						/>
					)}
				</OptionalNutritionMode>
			)}
			{!catalog && !stats && !goals && !editor && loading && !data && !error && <NutritionDiarySkeleton layout={layout.layout} />}
			{catalogContext ? (
				<OptionalNutritionMode key="catalog" onCancel={() => setCatalog(false)}>
					<FoodCatalog
						key={catalogContext.day + ':' + catalogContext.scope}
						nutrients={catalogContext.nutrients}
						parentBlocked={loading || !data || !!error}
					/>
				</OptionalNutritionMode>
			) : stats ? (
				<OptionalNutritionMode key="stats" onCancel={() => setStats(false)}>
					<NutritionStatistics day={day} />
				</OptionalNutritionMode>
			) : (
				data && (
					<NutritionDiaryLayout
						data={data}
						layout={layout.layout}
						disabled={blocked || goals || !!stack.editing}
						stackPanel={<SupplementStacks model={stack} />}
						onEdit={setEditor}
					/>
				)
			)}
			{!catalog && !stats && (layoutReady || data || error) && (
				<LayoutSettings
					model={layout}
					disabled={!!editor || goals || saving || !!pending || stack.resolving || stack.m.saving || !!stack.editing}
				/>
			)}
		</main>
	);
}
