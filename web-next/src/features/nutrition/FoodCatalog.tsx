import { ImportPanel } from '../imports/ImportPanel';
import { useEffect, useState } from 'react';
import { useQuery } from '../../core/useQuery';
import { useCommandMutation } from '../../core/useCommandMutation';
import { postJSON } from '../../core/transport';
import { Button, Panel } from '../../ui/primitives';
import { type Food, type Nutrient, isFoods, unitLabel } from './api';
import { FoodCatalogEditor, families, type CatalogCommand } from './FoodCatalogEditor';
const endpoint = '/api/v2/nutrition/foods';
const receipt = (v: unknown): v is { status: string } =>
	!!v && typeof v === 'object' && 'status' in v && ['applied', 'stale', 'conflict'].includes(String(v.status));
const mutate = (c: CatalogCommand, scope: string) => postJSON(endpoint, c, receipt, scope);
type Editor = { type: 'create' } | { type: 'edit' | 'delete'; food: Food };
export function FoodCatalog({ nutrients }: { nutrients: Nutrient[] }) {
	const [query, setQuery] = useState(''),
		[search, setSearch] = useState(''),
		[editor, setEditor] = useState<Editor | null>(null),
		[scope, setScope] = useState<string | null>(null);
	useEffect(() => {
		const t = setTimeout(() => setSearch(query), 180);
		return () => clearTimeout(t);
	}, [query]);
	const q = useQuery(endpoint + '?' + new URLSearchParams({ q: search }), isFoods);
	useEffect(() => {
		if (q.data) setScope(q.data.clientScope);
	}, [q.data]);
	const m = useCommandMutation(mutate, q.refresh, scope, 'food-catalog');
	const blocked = !m.ready || m.saving || !!m.pending || q.loading || !!q.error;
	async function save(command?: CatalogCommand) {
		if (await m.run(command)) setEditor(null);
	}
	const source = editor && editor.type !== 'create' ? editor.food : null;
	const stale = source && q.data?.foods.find((f) => f.id === source.id && f.token !== source.token);
	return (
		<div className="nutrition-stack">
			<Panel title="Catalogo alimenti">
				<p className="muted">Alimenti e integratori condivisi. Le modifiche non cambiano le quantità già registrate nel diario.</p>
				<div className="actions">
					<label>
						Cerca nel catalogo
						<input type="search" value={query} onChange={(e) => setQuery(e.target.value)} disabled={!!editor || m.saving || !!m.pending} />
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
				{m.notice && <p role="status">{m.notice}</p>}
				{m.pending && (
					<Button disabled={m.saving} onClick={() => void save()}>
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
			{!editor && <ImportPanel kind="foods" scope={scope} disabled={blocked} onImported={q.refresh} />}
			{stale && (
				<Panel title="Alimento aggiornato altrove">
					<p>La bozza è ancora visibile. Rileggi il dato condiviso prima di modificare.</p>
					<Button onClick={() => setEditor({ type: 'edit', food: stale })}>Rileggi alimento</Button>
				</Panel>
			)}
			{editor && editor.type !== 'delete' && (
				<FoodCatalogEditor
					key={source?.token ?? 'new'}
					source={source}
					nutrients={nutrients}
					disabled={blocked || !!stale}
					onCancel={() => setEditor(null)}
					onSave={(c) => void save(c)}
				/>
			)}
			{editor?.type === 'delete' && (
				<Panel title="Elimina alimento">
					<p>Eliminare {editor.food.name} dal catalogo? Le voci già registrate rimangono nel diario.</p>
					<div className="actions">
						<Button
							variant="primary"
							disabled={blocked || !!stale}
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
