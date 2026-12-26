import { ImportPanel } from '../imports/ImportPanel';
import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { useAppAccessLease } from '../../core/appAccessLease';
import { useFoodCatalogRead, foodCatalogAllowed } from './useFoodCatalogRead';
import { useCommandMutation } from '../../core/useCommandMutation';
import { foodCatalogAccess, writeScoped } from '../../core/scopedTransport';
import { Button, Panel } from '../../ui/primitives';
import { type Food, unitLabel } from './api';
import { FoodCatalogEditor, families, type CatalogCommand, type FoodNutrient } from './FoodCatalogEditor';
const receipt = (v: unknown): v is { status: string } =>
	!!v && typeof v === 'object' && 'status' in v && ['applied', 'stale', 'conflict'].includes(String(v.status));
const mutate = (c: CatalogCommand, scope: string) => writeScoped(foodCatalogAccess, c, receipt, scope);
type Editor = { type: 'create' } | { type: 'edit' | 'delete'; food: Food };
type Props = { nutrients: FoodNutrient[]; parentBlocked: boolean };
export function FoodCatalog({ nutrients, parentBlocked }: Props) {
	const { gate, snapshot } = useAppAccessLease();
	const denied = gate.resourceStatus(foodCatalogAccess.family) === 'denied';
	return <FoodCatalogView key={snapshot.epoch + ':' + denied} nutrients={nutrients} parentBlocked={parentBlocked} />;
}
function FoodCatalogView({ nutrients, parentBlocked }: Props) {
	const { gate } = useAppAccessLease();
	const mounted = useRef(true);
	useLayoutEffect(() => {
		mounted.current = true;
		return () => {
			mounted.current = false;
		};
	}, []);
	const [query, setQuery] = useState(''),
		[search, setSearch] = useState(''),
		[editor, setEditor] = useState<Editor | null>(null);
	useEffect(() => {
		const t = setTimeout(() => setSearch(query), 180);
		return () => clearTimeout(t);
	}, [query]);
	const q = useFoodCatalogRead(search);
	useEffect(() => {
		if (q.invalidProof) setEditor(null);
	}, [q.invalidProof]);
	const m = useCommandMutation(mutate, q.refreshAfterSave, q.scope, 'food-catalog', foodCatalogAllowed);
	const blocked = parentBlocked || !q.verified || !m.ready || m.saving || !!m.pending || q.loading || !!q.error;
	const source = editor && editor.type !== 'create' ? editor.food : null;
	const stale = source && q.data?.foods.find((f) => f.id === source.id && f.token !== source.token);
	const missing = source && q.data && !q.data.foods.some((f) => f.id === source.id);
	async function save(command?: CatalogCommand) {
		if (!q.verified || parentBlocked || (command && (stale || missing))) return;
		const epoch = gate.snapshot().epoch;
		if (
			(await m.run(command)) &&
			mounted.current &&
			gate.snapshot().epoch === epoch &&
			gate.snapshot().scope === q.scope &&
			gate.resourceStatus(foodCatalogAccess.family) !== 'denied'
		)
			setEditor(null);
	}
	return (
		<div className="nutrition-stack">
			<Panel title="Catalogo alimenti">
				<p className="muted">Alimenti e integratori condivisi. Le modifiche non cambiano le quantità già registrate nel diario.</p>
				<div className="actions field-action-row">
					<label>
						Cerca nel catalogo
						<input
							type="search"
							value={query}
							onChange={(e) => setQuery(e.target.value)}
							disabled={q.denied || !!editor || m.saving || !!m.pending}
						/>
					</label>
					<Button variant="primary" disabled={blocked || !!editor} onClick={() => setEditor({ type: 'create' })}>
						Nuovo alimento
					</Button>
				</div>
				{q.error && (
					<>
						<p role="alert">{q.error}</p>
						<Button onClick={q.refresh}>Riprova ricerca</Button>
					</>
				)}
				{q.loading && <p role="status">Ricerca.</p>}
				{parentBlocked && editor && <p role="status">Bozza conservata. Aggiorna il diario prima di salvare.</p>}
				{q.data && !q.verified && !q.loading && !q.error && <Button onClick={q.refresh}>Riprova ricerca</Button>}
				{m.notice && (
					<p role="status" data-state-tone={m.noticeTone}>
						{m.notice}
					</p>
				)}
				{m.pending && (
					<Button disabled={parentBlocked || !q.verified || m.saving} onClick={() => void save()}>
						Riprova salvataggio
					</Button>
				)}
				{!editor &&
					q.data?.foods.map((f) => (
						<div key={f.id} className="diary-entry">
							<div>
								<strong>{f.name}</strong>
								<p className="muted">
									{families[f.family] ?? f.family}
									{f.brand ? ' · ' + f.brand : ''} · {unitLabel(f.unit, null)}
								</p>
							</div>
							<div className="actions">
								<Button
									aria-label={'Modifica ' + f.name}
									disabled={blocked || !!editor}
									onClick={() => setEditor({ type: 'edit', food: f })}
								>
									Modifica
								</Button>
								<Button
									aria-label={'Elimina ' + f.name}
									disabled={blocked || !!editor}
									onClick={() => setEditor({ type: 'delete', food: f })}
								>
									Elimina
								</Button>
							</div>
						</div>
					))}
				{!editor && q.data?.more && <p className="muted">Mostrati i primi 50 risultati. Affina la ricerca.</p>}
				{!editor && q.data && !q.data.foods.length && <p>Nessun alimento trovato.</p>}
			</Panel>
			{!editor && (
				<ImportPanel kind="foods" scope={q.verified && !parentBlocked ? q.scope : null} disabled={blocked} onImported={q.refresh} />
			)}
			{missing && <p role="status">Alimento non presente nei risultati verificati. Annulla per cercarlo di nuovo.</p>}
			{!q.invalidProof && stale && (
				<Panel title="Alimento aggiornato altrove">
					<p>La bozza è ancora visibile. Rileggi il dato condiviso prima di modificare.</p>
					<Button disabled={!q.verified} onClick={() => setEditor({ type: 'edit', food: stale })}>
						Rileggi alimento
					</Button>
				</Panel>
			)}
			{!q.invalidProof && editor && editor.type !== 'delete' && (
				<FoodCatalogEditor
					key={source?.token ?? 'new'}
					source={source}
					nutrients={nutrients}
					disabled={blocked || !!stale || !!missing}
					onCancel={() => setEditor(null)}
					onSave={(c) => void save(c)}
				/>
			)}
			{!q.invalidProof && editor?.type === 'delete' && (
				<Panel title="Elimina alimento">
					<p>Eliminare {editor.food.name} dal catalogo? Le voci già registrate rimangono nel diario.</p>
					<div className="actions">
						<Button
							variant="primary"
							disabled={blocked || !!stale || !!missing}
							onClick={() =>
								void save({ requestId: crypto.randomUUID(), type: 'delete', id: editor.food.id, expectedToken: editor.food.token })
							}
						>
							Conferma eliminazione alimento
						</Button>
						<Button disabled={m.saving || !!m.pending} onClick={() => setEditor(null)}>
							Annulla
						</Button>
					</div>
				</Panel>
			)}
		</div>
	);
}
