import { browserOffline, offlineDraftMessage, useBrowserOffline } from '../../core/browserOffline';
import { useFinancePrivate, usePrivateMoney } from '../../core/finance-privacy';
import type { Movement, Summary } from './report-types';
import { useWebLayout, LayoutSettings, layoutGridAttrs } from '../preferences/WebLayout';
import { DeskPanel } from './DeskPanel';
import { classifyDesk } from './desk-api';
import { RoutingEditor } from './RoutingEditor';
import { changeDestination, type DestinationCommand } from './destination-api';
import { EditMovement } from './EditMovement';
import { editLedger, type EditCommand } from './edit-api';
import { CreateMovement } from './CreateMovement';
import { createTransaction, type CreateCommand } from './create-api';
import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { currentMonth, monthBounds } from '../../core/format';
import { useAppAccessLease } from '../../core/appAccessLease';
import { movementsAccess } from '../../core/scopedTransport';
import { useMovementsRead, movementAllowed } from './useMovementsRead';
import { useCommandMutation } from '../../core/useCommandMutation';
import { CategorySelect } from './CategorySelect';
import { classify } from './classification-api';
import { Button, Panel } from '../../ui/primitives';
const movementTypes = ['Spesa', 'Entrata', 'Rimborso', 'Trasferimento', 'Investimento', 'Da verificare'];
// The register includes ledger types that are not income or expenditure.
// A type/sign/category disagreement must never be given a confident color.
function movementValueTone(row: Movement, catalog: Summary, hidden: boolean) {
	if (hidden || row.status !== 'Eseguito' || row.amountCents === 0 || row.pairedTransfer) return 'neutral';
	if (
		row.categoryId &&
		!catalog.categories.some((category) => category.id === row.categoryId && row.allowedCategoryKinds.includes(category.kind))
	)
		return 'neutral';
	if (row.storageType === 'Spesa' && row.type === 'Spesa' && row.amountCents < 0) return 'expense';
	if (row.storageType === 'Entrata' && row.type === 'Entrata' && row.amountCents > 0) return 'income';
	if (['Spesa', 'Rimborso'].includes(row.storageType) && row.type === 'Rimborso' && row.amountCents > 0) return 'positive';
	return 'neutral';
}
export default function MovementsPage() {
	const { gate, snapshot } = useAppAccessLease();
	const denied = gate.resourceStatus(movementsAccess.family) === 'denied';
	return <MovementsView key={snapshot.epoch + ':' + denied} />;
}
function MovementsView() {
	const offline = useBrowserOffline();
	const { gate } = useAppAccessLease();
	const mounted = useRef(true);
	useLayoutEffect(() => {
		mounted.current = true;
		return () => {
			mounted.current = false;
		};
	}, []);
	const money = usePrivateMoney();
	const hidden = useFinancePrivate();
	const [month, setMonth] = useState(currentMonth),
		[category, setCategory] = useState(''),
		[searchDraft, setSearchDraft] = useState(''),
		[search, setSearch] = useState(''),
		[type, setType] = useState(''),
		[cursors, setCursors] = useState<string[]>([]),
		[editing, setEditing] = useState<number | null>(null),
		[newCategory, setNewCategory] = useState('');
	const p = new URLSearchParams({ ...monthBounds(month), limit: '50' });
	if (category) p.set('categoryId', category);
	if (search) p.set('q', search);
	if (type) p.set('type', type);
	const cursor = cursors.at(-1);
	if (cursor) p.set('cursor', cursor);
	const { data, summary, scope, loading, error, refresh, refreshAfterSave, verified, denied } = useMovementsRead(p);
	const layout = useWebLayout('movements', !!summary && !denied);
	const { ready, pending, saving, notice, noticeTone, run } = useCommandMutation(
		classify,
		refreshAfterSave,
		scope,
		'classify',
		movementAllowed,
	);
	const [creating, setCreating] = useState(false);
	const write = useCommandMutation(createTransaction, refreshAfterSave, scope, 'create', movementAllowed);
	const changes = useCommandMutation(editLedger, refreshAfterSave, scope, 'edit', movementAllowed);
	const routing = useCommandMutation(changeDestination, refreshAfterSave, scope, 'destination', movementAllowed);
	const desk = useCommandMutation(classifyDesk, refreshAfterSave, scope, 'desk', movementAllowed);
	const [routingId, setRoutingId] = useState<number | null>(null);
	const [editId, setEditId] = useState<number | null>(null);
	const mutationReady = desk.ready && ready && write.ready && changes.ready && routing.ready;
	const mutationPending =
		desk.saving ||
		!!desk.pending ||
		routing.saving ||
		!!routing.pending ||
		saving ||
		!!pending ||
		write.saving ||
		!!write.pending ||
		changes.saving ||
		!!changes.pending;
	const filterLocked = denied || mutationPending || creating || editing !== null || editId !== null || routingId !== null;
	const searchPending = searchDraft.trim() !== search;
	const blocked = !verified || !mutationReady || mutationPending || loading || searchPending;
	useEffect(() => {
		if (!searchPending || filterLocked) return;
		const timer = setTimeout(() => {
			setSearch(searchDraft.trim());
			setCursors([]);
		}, 250);
		return () => clearTimeout(timer);
	}, [searchDraft, searchPending, filterLocked]);
	const editor = useRef<HTMLDivElement>(null),
		returnFocus = useRef<HTMLButtonElement | null>(null);
	const editorOpen = creating || editing !== null || editId !== null || routingId !== null;
	useLayoutEffect(() => {
		if (editorOpen) {
			const heading = editor.current?.querySelector('h2');
			if (heading) {
				heading.tabIndex = -1;
				heading.focus();
			}
		} else if (returnFocus.current) {
			const trigger = returnFocus.current;
			returnFocus.current = null;
			if (trigger.isConnected) trigger.focus();
		}
	}, [creating, editing, editId, routingId, editorOpen]);
	const monetaryRow = data?.rows.find((r) => r.row === editId),
		routingRow = data?.rows.find((r) => r.row === routingId);
	function currentGeneration(epoch: number) {
		return (
			mounted.current &&
			gate.snapshot().epoch === epoch &&
			gate.snapshot().scope === scope &&
			gate.resourceStatus(movementsAccess.family) !== 'denied'
		);
	}
	async function route(command?: DestinationCommand) {
		const epoch = gate.snapshot().epoch;
		if (verified && (await routing.run(command)) && currentGeneration(epoch)) setRoutingId(null);
	}
	async function change(command?: EditCommand) {
		const epoch = gate.snapshot().epoch;
		if (verified && (await changes.run(command)) && currentGeneration(epoch)) setEditId(null);
	}
	async function create(command?: CreateCommand) {
		if (command && browserOffline()) return;
		const chosen = write.pending ?? command;
		const epoch = gate.snapshot().epoch;
		if (verified && (await write.run(command)) && currentGeneration(epoch)) {
			setCreating(false);
			if (chosen) {
				setMonth(chosen.date.slice(0, 7));
				setCategory('');
				setSearchDraft('');
				setSearch('');
				setType('');
				setCursors([]);
			}
		}
	}
	const row = data?.rows.find((r) => r.row === editing);
	async function submit() {
		if (!verified || !data || !row || !newCategory) return;
		const epoch = gate.snapshot().epoch;
		if (
			(await run({
				requestId: crypto.randomUUID(),
				row: row.row,
				expectedRevision: data.revision,
				expectedToken: row.versionToken,
				categoryId: newCategory,
			})) &&
			currentGeneration(epoch)
		)
			setEditing(null);
	}
	function changeMonth(value: string) {
		if (value) {
			setMonth(value);
			setCursors([]);
			setEditing(null);
			setEditId(null);
			setRoutingId(null);
		}
	}
	return (
		<main className="page movements-page">
			<header className="page-header">
				<div>
					<p className="eyebrow">Finanza</p>
					<h1>Movimenti</h1>
				</div>
				<div className="actions">
					<Button
						variant="primary"
						disabled={blocked || !data}
						onClick={(e) => {
							returnFocus.current = e.currentTarget;
							setEditId(null);
							setRoutingId(null);
							setCreating(true);
							setEditing(null);
						}}
					>
						Nuovo movimento
					</Button>
					<Button onClick={refresh} aria-busy={loading} disabled={loading || saving || write.saving}>
						Aggiorna
					</Button>
				</div>
			</header>
			<section aria-label="Filtri" className="filter-grid filter-grid--period" {...layoutGridAttrs(layout.layout, 'filters', 'filter')}>
				<label>
					Mese
					<input type="month" value={month} disabled={filterLocked} onChange={(e) => changeMonth(e.target.value)} />
				</label>
				<label>
					Cerca movimento
					<input
						type="search"
						maxLength={256}
						value={searchDraft}
						disabled={filterLocked}
						onChange={(e) => setSearchDraft(e.target.value)}
					/>
				</label>
				<label>
					Tipo movimento
					<select
						aria-label="Tipo movimento"
						value={type}
						disabled={filterLocked}
						onChange={(e) => {
							setType(e.target.value);
							setCursors([]);
						}}
					>
						<option value="">Tutti</option>
						{movementTypes.map((kind) => (
							<option key={kind} value={kind}>
								{kind}
							</option>
						))}
					</select>
				</label>
				{summary && (
					<div>
						{filterLocked ? (
							<p className="muted">Categoria non modificabile durante una modifica o un salvataggio.</p>
						) : (
							<CategorySelect
								catalog={summary}
								value={category}
								onChange={(v) => {
									setCategory(v);
									setCursors([]);
									setEditing(null);
								}}
							/>
						)}
					</div>
				)}
			</section>
			{loading && <p role="status">Caricamento…</p>}
			{error && <p role="alert">{error}</p>}
			{data && !verified && !loading && !error && <p role="status">Aggiorna per verificare i movimenti prima di salvare o riprovare.</p>}
			{notice && (
				<p role="status" data-state-tone={noticeTone}>
					{notice}
				</p>
			)}
			{desk.notice && (
				<p role="status" data-state-tone={desk.noticeTone}>
					{desk.notice}
				</p>
			)}
			{desk.pending && (
				<Button disabled={!verified || desk.saving || loading} onClick={() => void desk.run()}>
					Riprova riclassificazione
				</Button>
			)}
			{write.notice && (
				<p role="status" data-state-tone={write.noticeTone}>
					{write.notice}
				</p>
			)}
			{creating && offline && !write.pending && !write.saving && <p role="status">{offlineDraftMessage}</p>}
			{changes.notice && (
				<p role="status" data-state-tone={changes.noticeTone}>
					{changes.notice}
				</p>
			)}
			{changes.pending && (
				<Button disabled={!verified || changes.saving || loading} onClick={() => void change()}>
					Riprova modifica
				</Button>
			)}
			{routing.notice && (
				<p role="status" data-state-tone={routing.noticeTone}>
					{routing.notice}
				</p>
			)}
			{routing.pending && (
				<Button disabled={!verified || routing.saving || loading} onClick={() => void route()}>
					Riprova destinazione
				</Button>
			)}
			{write.pending && (
				<Button disabled={!verified || write.saving || loading} onClick={() => void create()}>
					Riprova registrazione
				</Button>
			)}
			{pending && (
				<Button
					disabled={!verified || saving || loading}
					onClick={async () => {
						const epoch = gate.snapshot().epoch;
						if (verified && (await run()) && currentGeneration(epoch)) setEditing(null);
					}}
				>
					Riprova
				</Button>
			)}
			{editorOpen && data && (
				<div ref={editor}>
					{routingRow && data && (
						<RoutingEditor
							scope={scope!}
							authorized={verified}
							key={routingRow.row}
							row={routingRow}
							revision={data.revision}
							disabled={blocked}
							onSave={(c) => void route(c)}
							onCancel={() => setRoutingId(null)}
						/>
					)}
					{monetaryRow && data && (
						<EditMovement
							key={monetaryRow.row}
							row={monetaryRow}
							catalog={data.catalog}
							revision={data.revision}
							disabled={blocked}
							onSave={(command) => void change(command)}
							onCancel={() => setEditId(null)}
						/>
					)}
					{creating && data && (
						<CreateMovement
							scope={scope!}
							authorized={verified}
							catalog={data.catalog}
							revision={data.revision}
							disabled={blocked}
							submitDisabled={offline}
							onSave={(command) => void create(command)}
							onCancel={() => setCreating(false)}
						/>
					)}
					{row && data && (
						<Panel title="Cambia categoria">
							<form
								onSubmit={(e) => {
									e.preventDefault();
									void submit();
								}}
							>
								<label htmlFor="new-movement-category">Nuova categoria</label>
								<select id="new-movement-category" value={newCategory} disabled={blocked} onChange={(e) => setNewCategory(e.target.value)}>
									<option value="">Seleziona</option>
									{data.catalog.categories
										.filter(
											(c) =>
												!c.archived &&
												row.allowedCategoryKinds.includes(c.kind) &&
												data.catalog.groups.some((g) => g.id === c.groupId && !g.archived),
										)
										.map((c) => (
											<option key={c.id} value={c.id}>
												{c.name}
											</option>
										))}
								</select>
								<div className="actions">
									<Button type="submit" variant="primary" disabled={blocked || !newCategory}>
										Salva categoria
									</Button>
									<Button type="button" disabled={blocked} onClick={() => setEditing(null)}>
										Annulla
									</Button>
								</div>
							</form>
						</Panel>
					)}
				</div>
			)}
			{data && (
				<Panel title="Registro">
					<DeskPanel data={data} disabled={blocked} onSave={desk.run} />
					{data.rows.length === 0 ? (
						<p className="muted">
							{category || search || type ? 'Nessun movimento corrispondente ai filtri.' : 'Nessun movimento registrato nel periodo.'}
						</p>
					) : (
						<ul className="movement-list">
							{data.rows.map((r) => (
								<li key={r.row} className="actionable-value-row">
									<div>
										<strong>{r.description || r.merchant || r.categoryName || 'Movimento'}</strong>
										<p className="muted">
											{r.date} · {r.account}
											{!hidden && <> · {r.type}</>}
										</p>
										<p>
											{r.categoryId ? r.categoryName : 'Non classificato'}
											{r.historicalCategory && r.categoryName !== r.historicalCategory && <small> · Storico: {r.historicalCategory}</small>}
										</p>
									</div>
									<span className="number" data-value-tone={movementValueTone(r, data.catalog, hidden)}>
										{money(r.amountCents)}
									</span>
									<div className="actions actionable-value-row__actions">
										<Button
											disabled={blocked || !r.editable || r.storageType === 'Trasferimento' || !r.allowedCategoryKinds.length}
											onClick={(e) => {
												returnFocus.current = e.currentTarget;
												setCreating(false);
												setRoutingId(null);
												setEditId(null);
												setEditing(r.row);
												setNewCategory(r.categoryId ?? '');
											}}
										>
											Cambia categoria
										</Button>
										<Button
											disabled={blocked || !r.editable}
											onClick={(e) => {
												returnFocus.current = e.currentTarget;
												setEditing(null);
												setCreating(false);
												setRoutingId(null);
												setEditId(r.row);
											}}
										>
											Modifica movimento
										</Button>
										{r.routing.eligible && (
											<Button
												disabled={blocked}
												onClick={(e) => {
													returnFocus.current = e.currentTarget;
													setCreating(false);
													setEditing(null);
													setEditId(null);
													setRoutingId(r.row);
												}}
											>
												Cambia destinazione
											</Button>
										)}
									</div>
								</li>
							))}
						</ul>
					)}
					<div className="actions">
						<Button
							disabled={!cursors.length || blocked || filterLocked}
							onClick={() => {
								setCursors((c) => c.slice(0, -1));
								setEditing(null);
							}}
						>
							Precedente
						</Button>
						<Button
							disabled={!data.nextCursor || blocked || filterLocked}
							onClick={() => {
								if (data.nextCursor) setCursors((c) => [...c, data.nextCursor!]);
								setEditing(null);
							}}
						>
							Successivo
						</Button>
					</div>
				</Panel>
			)}
			{summary && !denied && (
				<LayoutSettings
					model={layout}
					disabled={blocked || filterLocked || !data}
					description="Scegli densità e numero massimo di colonne dei filtri. Filtri e movimenti restano tutti visibili. Il salvataggio vale per questa pagina su tutti i browser."
				/>
			)}
		</main>
	);
}
