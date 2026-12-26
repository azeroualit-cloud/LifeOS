import { ReadFeedback } from '../../ui/ReadFeedback';
import { useEffect, useState } from 'react';
import { Button, Panel } from '../../ui/primitives';
import { useQuery } from '../../core/useQuery';
import { useCommandMutation } from '../../core/useCommandMutation';
import { postJSON } from '../../core/transport';
import { todayRome } from '../../core/format';
const endpoint = '/api/v2/habits';
type Schedule = { mode: 'daily' | 'interval' | 'weekdays'; startDate: string; intervalDays: number; weekdays: number[] };
type Routine = {
	id: number;
	title: string;
	schedule: Schedule;
	archiveDay: string | null;
	effectiveDay: string | null;
	configToken: string;
};
type RoutineCatalog = { routines: Routine[]; clientScope: string };
type Command = { requestId: string } & (
	| { type: 'routine_create'; title: string; schedule: Schedule }
	| { type: 'routine_edit'; id: number; expectedToken: string; title: string; schedule: Schedule }
	| { type: 'routine_archive'; id: number; expectedToken: string }
);
const record = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v);
const decode = (v: unknown): v is RoutineCatalog =>
	record(v) &&
	typeof v.clientScope === 'string' &&
	Array.isArray(v.routines) &&
	v.routines.every(
		(r) =>
			record(r) &&
			typeof r.id === 'number' &&
			typeof r.title === 'string' &&
			typeof r.configToken === 'string' &&
			record(r.schedule) &&
			['daily', 'interval', 'weekdays'].includes(String(r.schedule.mode)) &&
			Array.isArray(r.schedule.weekdays),
	);
const result = (v: unknown): v is { status: string } => record(v) && ['applied', 'stale', 'conflict'].includes(String(v.status));
const mutate = (c: Command, scope: string) => postJSON(endpoint, c, result, scope);
const days = ['Lunedì', 'Martedì', 'Mercoledì', 'Giovedì', 'Venerdì', 'Sabato', 'Domenica'];
function RoutineForm({
	source,
	disabled,
	cancelDisabled,
	onSave,
	onCancel,
}: {
	source: Routine | null;
	disabled: boolean;
	cancelDisabled: boolean;
	onSave: (c: Command) => void;
	onCancel: () => void;
}) {
	const [title, setTitle] = useState(source?.title ?? ''),
		[mode, setMode] = useState<Schedule['mode']>(source?.schedule.mode ?? 'daily'),
		[start, setStart] = useState(source?.schedule.startDate || todayRome()),
		[interval, setInterval] = useState(source?.schedule.intervalDays ?? 1),
		[weekdays, setWeekdays] = useState(source?.schedule.weekdays ?? []);
	function save() {
		const schedule: Schedule = {
			mode,
			startDate: mode === 'daily' ? (source?.schedule.mode === 'daily' ? source.schedule.startDate : '') : start,
			intervalDays: mode === 'interval' ? interval : 1,
			weekdays: mode === 'weekdays' ? weekdays : [],
		};
		if (mode === 'weekdays' && !weekdays.length) return;
		onSave(
			source
				? { type: 'routine_edit', requestId: crypto.randomUUID(), id: source.id, expectedToken: source.configToken, title, schedule }
				: { type: 'routine_create', requestId: crypto.randomUUID(), title, schedule },
		);
	}
	return (
		<form
			onSubmit={(e) => {
				e.preventDefault();
				save();
			}}
		>
			<label>
				Nome abitudine
				<input required maxLength={100} value={title} onChange={(e) => setTitle(e.target.value)} disabled={disabled} />
			</label>
			<div className="filter-grid">
				<label>
					Frequenza abitudine
					<select
						aria-label="Frequenza abitudine"
						value={mode}
						onChange={(e) => setMode(e.target.value as Schedule['mode'])}
						disabled={disabled}
					>
						<option value="daily">Ogni giorno</option>
						<option value="interval">Ogni N giorni</option>
						<option value="weekdays">Giorni della settimana</option>
					</select>
				</label>
				{mode !== 'daily' && (
					<label>
						Data iniziale
						<input type="date" required value={start} onChange={(e) => setStart(e.target.value)} disabled={disabled} />
					</label>
				)}
				{mode === 'interval' && (
					<label>
						Intervallo giorni
						<input
							type="number"
							min="1"
							max="365"
							required
							value={interval}
							onChange={(e) => setInterval(Number(e.target.value))}
							disabled={disabled}
						/>
					</label>
				)}
			</div>
			{mode === 'weekdays' && (
				<fieldset className="habit-weekdays">
					<legend>Giorni attivi</legend>
					{days.map((d, i) => (
						<label className="checkbox-row" key={d}>
							<input
								type="checkbox"
								checked={weekdays.includes(i + 1)}
								onChange={(e) => setWeekdays((old) => (e.target.checked ? [...old, i + 1] : old.filter((k) => k !== i + 1)))}
								disabled={disabled}
							/>
							{d}
						</label>
					))}
				</fieldset>
			)}
			<p className="muted">
				{source
					? 'La nuova configurazione vale dal prossimo giorno di abitudini. Lo storico non cambia.'
					: 'La nuova abitudine si aggiunge al giorno di abitudini corrente.'}
			</p>
			<div className="actions">
				<Button type="submit" variant="primary" disabled={disabled || (mode === 'weekdays' && !weekdays.length)}>
					Salva abitudine
				</Button>
				<Button type="button" disabled={cancelDisabled} onClick={onCancel}>
					Annulla
				</Button>
			</div>
		</form>
	);
}
function description(s: Schedule) {
	return s.mode === 'daily'
		? 'Ogni giorno'
		: s.mode === 'interval'
			? `Ogni ${s.intervalDays} giorni`
			: s.weekdays.map((d) => days[d - 1]).join(', ');
}
export function RoutineManager({ onClose }: { onClose: () => void }) {
	const q = useQuery(endpoint + '?catalog=1', decode),
		[scope, setScope] = useState<string | null>(null),
		[editor, setEditor] = useState<{ type: 'create' } | { type: 'edit' | 'archive'; routine: Routine } | null>(null);
	useEffect(() => {
		if (q.data) setScope(q.data.clientScope);
	}, [q.data]);
	const mutation = useCommandMutation(mutate, q.refresh, scope, 'routine-config');
	const blocked = !mutation.ready || mutation.saving || !!mutation.pending || q.loading || !!q.error;
	async function save(c?: Command) {
		if (await mutation.run(c)) setEditor(null);
	}
	const source = editor && editor.type !== 'create' ? editor.routine : null;
	const stale = source && q.data?.routines.find((r) => r.id === source.id)?.configToken !== source.configToken;
	return (
		<Panel title="Abitudini">
			<p className="muted">
				Programmi condivisi con iPhone e storico preservato. Modifiche e archiviazione partono dal prossimo giorno di abitudini.
			</p>
			<div className="actions">
				<Button variant="primary" disabled={blocked || !!editor} onClick={() => setEditor({ type: 'create' })}>
					Nuova abitudine
				</Button>
				<Button disabled={mutation.saving} onClick={onClose}>
					Torna alle attività
				</Button>
			</div>
			<ReadFeedback
				loadingText={q.loading ? 'Caricamento abitudini.' : undefined}
				errorText={q.error}
				retryLabel="Riprova"
				onRetry={q.refresh}
			/>
			{mutation.notice && (
				<p role="status" data-state-tone={mutation.noticeTone}>
					{mutation.notice}
				</p>
			)}
			{mutation.pending && (
				<Button disabled={mutation.saving} onClick={() => void save()}>
					Riprova salvataggio
				</Button>
			)}
			{stale && <p role="alert">Abitudine modificata altrove: annulla e rileggi.</p>}
			{editor && editor.type !== 'archive' ? (
				<RoutineForm
					key={source?.configToken ?? 'new'}
					source={source}
					disabled={blocked || !!stale}
					cancelDisabled={blocked}
					onSave={(c) => void save(c)}
					onCancel={() => setEditor(null)}
				/>
			) : editor?.type === 'archive' ? (
				<>
					<p>Archiviare {editor.routine.title}? I completamenti restano nello storico.</p>
					<div className="actions">
						<Button
							variant="primary"
							disabled={blocked || !!stale}
							onClick={() =>
								void save({
									type: 'routine_archive',
									requestId: crypto.randomUUID(),
									id: editor.routine.id,
									expectedToken: editor.routine.configToken,
								})
							}
						>
							Conferma archiviazione abitudine
						</Button>
						<Button disabled={mutation.saving || !!mutation.pending} onClick={() => setEditor(null)}>
							Annulla
						</Button>
					</div>
				</>
			) : (
				q.data?.routines
					.filter((r) => !r.archiveDay)
					.map((r) => (
						<div key={r.id} className="category-row">
							<div>
								<strong>{r.title}</strong>
								<p className="muted">{description(r.schedule)}</p>
								{r.effectiveDay && r.effectiveDay > todayRome() && <small>Dal {r.effectiveDay}</small>}
							</div>
							<div className="actions">
								<Button aria-label={'Modifica ' + r.title} disabled={blocked} onClick={() => setEditor({ type: 'edit', routine: r })}>
									Modifica
								</Button>
								<Button aria-label={'Archivia ' + r.title} disabled={blocked} onClick={() => setEditor({ type: 'archive', routine: r })}>
									Archivia
								</Button>
							</div>
						</div>
					))
			)}
			{!editor && q.data?.routines.some((r) => r.archiveDay) && (
				<details>
					<summary>Archiviate</summary>
					{q.data.routines
						.filter((r) => r.archiveDay)
						.map((r) => (
							<p key={r.id}>
								{r.title} · dal {r.archiveDay}
							</p>
						))}
				</details>
			)}
		</Panel>
	);
}
