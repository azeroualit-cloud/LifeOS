import { useRoutePeriod } from '../../core/routePeriod';
import { SupplementStacks } from './SupplementStacks';
import { FoodCatalog } from './FoodCatalog';
import { GoalsPanel } from './GoalsPanel';
import { NutritionStatistics } from './NutritionStatistics';
import { useEffect, useRef, useState } from 'react';
import { useQuery } from '../../core/useQuery';
import { useCommandMutation } from '../../core/useCommandMutation';
import { SwipeGesture } from '../../ui/SwipeGesture';
import { Button, Panel } from '../../ui/primitives';
import { todayRome, formatAmount, unitLabel, isNutritionDay, mutateDiary, type DiaryEntry, type DiaryCommand } from './api';
import { DiaryEditor, type PortionEditing } from './DiaryEditor';
import { ManualDiaryEditor, type ManualEditing } from './ManualDiaryEditor';
type Editing = PortionEditing | ManualEditing;
import { NutritionMetrics } from './NutritionMetrics';
import { LayoutGrid, LayoutSettings, useWebLayout } from '../preferences/WebLayout';
import './nutrition.css';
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
	return (
		<Panel title={title}>
			{entries.length ? (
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
							<small>{e.app.nutritionNotDeclared === true ? 'Energia e macro non dichiarati' : `${formatAmount(e.calories)} kcal`}</small>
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
			)}
		</Panel>
	);
}
export default function NutritionPage() {
	const layout = useWebLayout('nutrition');
	const periodGuard = useRef(false);
	const [day, setDay] = useRoutePeriod('nutrition', periodGuard);
	const [editor, setEditor] = useState<Editing | null>(null),
		[stats, setStats] = useState(false),
		[catalog, setCatalog] = useState(false),
		[goals, setGoals] = useState(false),
		[goalNotice, setGoalNotice] = useState(''),
		[scope, setScope] = useState<string | null>(null);
	const { data, loading, error, refresh } = useQuery('/api/v2/nutrition/day?' + new URLSearchParams({ day }), isNutritionDay);
	useEffect(() => {
		if (data) setScope(data.clientScope);
	}, [data]);
	const { ready, saving, pending, notice, run } = useCommandMutation(mutateDiary, refresh, scope, 'nutrition');
	const blocked = !ready || loading || saving || !!pending || !!error;
	periodGuard.current = !!editor || goals || saving || !!pending;
	async function save(command?: DiaryCommand) {
		if (await run(command)) setEditor(null);
	}
	return (
		<main className="page">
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
							disabled={saving || !!pending || goals}
						/>
					</label>
					<Button onClick={refresh} disabled={loading || saving || goals}>
						Aggiorna
					</Button>
					<Button
						variant="primary"
						disabled={blocked || !data || goals}
						onClick={() => {
							setStats(false);
							setCatalog(false);
							setEditor({ mode: 'create' });
						}}
					>
						Aggiungi voce
					</Button>
					<Button
						disabled={blocked || !data || goals}
						onClick={() => {
							setStats(false);
							setCatalog(false);
							setEditor({ mode: 'manual-create' });
						}}
					>
						Macro a mano
					</Button>
				</div>
			</header>
			<div className="actions segmented-actions" role="group" aria-label="Vista nutrizione">
				<Button
					variant={catalog ? 'primary' : 'secondary'}
					disabled={blocked || !!editor || goals}
					onClick={() => {
						setStats(false);
						setCatalog(true);
					}}
				>
					Catalogo alimenti
				</Button>
				<Button
					disabled={blocked || !data || !!editor || goals}
					onClick={() => {
						setStats(false);
						setCatalog(false);
						setGoalNotice('');
						setGoals(true);
					}}
				>
					Obiettivi
				</Button>
				<Button
					variant={!stats && !catalog ? 'primary' : 'secondary'}
					onClick={() => {
						setCatalog(false);
						setStats(false);
					}}
				>
					Diario
				</Button>
				<Button
					variant={stats ? 'primary' : 'secondary'}
					disabled={saving || !!pending || goals}
					onClick={() => {
						setEditor(null);
						setCatalog(false);
						setStats(true);
					}}
				>
					Statistiche
				</Button>
			</div>
			{!catalog && !stats && <LayoutSettings model={layout} disabled={!!editor || goals || saving || !!pending} />}
			{goalNotice && <p role="status">{goalNotice}</p>}
			{goals && data && (
				<GoalsPanel
					nutrients={data.nutrients}
					onSaved={() => {
						setGoals(false);
						setGoalNotice('Obiettivi salvati.');
						refresh();
					}}
					onCancel={() => setGoals(false)}
				/>
			)}
			{loading && <p role="status">Aggiornamento.</p>}
			{error && <p role="alert">{error}</p>}
			{notice && <p role="status">{notice}</p>}
			{pending && (
				<Button disabled={saving || loading} onClick={() => void save()}>
					Riprova
				</Button>
			)}
			{editor &&
				data &&
				(editor.mode === 'manual-create' || editor.mode === 'manual-edit' ? (
					<ManualDiaryEditor
						key={editor.mode + (editor.mode === 'manual-edit' ? editor.entry.id : '')}
						editor={editor}
						day={day}
						disabled={blocked}
						onSave={(c) => void save(c)}
						onCancel={() => setEditor(null)}
					/>
				) : (
					<DiaryEditor
						key={editor.mode + (editor.mode === 'create' ? '' : editor.entry.id)}
						editor={editor}
						day={day}
						disabled={blocked}
						onSave={(c) => void save(c)}
						onCancel={() => setEditor(null)}
					/>
				))}
			{catalog && data ? (
				<FoodCatalog nutrients={data.nutrients} />
			) : stats ? (
				<NutritionStatistics day={day} />
			) : (
				data && (
					<LayoutGrid
						layout={layout.layout}
						group="rails"
						className="nutrition-layout"
						profile="rail"
						render={(id) =>
							id === 'summary' ? (
								<NutritionMetrics data={data} layout={layout.layout} />
							) : id === 'diary' ? (
								<LayoutGrid
									layout={layout.layout}
									group="diary"
									className="nutrition-stack"
									profile="stack"
									render={(item) =>
										item === 'foods' ? (
											<EntryList
												title="Alimenti"
												entries={data.entries.filter((e) => e.kind === 'food')}
												block={blocked || goals}
												onEdit={setEditor}
											/>
										) : item === 'supplements' ? (
											<EntryList
												title="Integratori"
												entries={data.entries.filter((e) => e.kind === 'supplement')}
												block={blocked || goals}
												onEdit={setEditor}
											/>
										) : item === 'stacks' ? (
											<SupplementStacks day={day} onDiaryChanged={refresh} disabled={blocked || goals || !!editor} />
										) : null
									}
								/>
							) : null
						}
					/>
				)
			)}
		</main>
	);
}
