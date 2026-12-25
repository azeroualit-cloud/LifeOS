import { useWebLayout, LayoutSettings } from '../preferences/WebLayout';
import { ImportPanel } from '../imports/ImportPanel';
import { BloomTools } from './BloomTools';
import { BloomCollections } from './BloomCollections';
import { useEffect, useState } from 'react';
import { useQuery } from '../../core/useQuery';
import { useCommandMutation } from '../../core/useCommandMutation';
import { Button, Panel } from '../../ui/primitives';
import { isBloomList, isBloomDetail, mutateBloom, type BloomCommand, type Collection } from './api';
import { NoteEditor } from './NoteEditor';
import './bloom.css';
function NoteDetail({
	id,
	collections,
	blocked,
	onSave,
	onBack,
	onDirty,
}: {
	id: string;
	collections: Collection[];
	blocked: boolean;
	onSave: (c: BloomCommand) => void;
	onBack: () => void;
	onDirty: (value: boolean) => void;
}) {
	const { data, loading, error, refresh } = useQuery('/api/v2/bloom/item?' + new URLSearchParams({ id }), isBloomDetail);
	return (
		<>
			{loading && <p role="status">Caricamento nota.</p>}
			{error && (
				<>
					<p role="alert">{error}</p>
					<Button onClick={refresh}>Riprova</Button>
				</>
			)}
			{data && (
				<NoteEditor
					key={data.item.token}
					item={data.item}
					collections={collections}
					disabled={blocked || loading}
					onSave={onSave}
					onBack={onBack}
					onDirty={onDirty}
				/>
			)}
		</>
	);
}
export default function BloomPage() {
	const layout = useWebLayout('bloom');
	const preview = !layout.layout.groups.previews?.hidden.includes('preview');
	const [view, setView] = useState('active'),
		[query, setQuery] = useState(''),
		[search, setSearch] = useState(''),
		[filter, setFilter] = useState(''),
		[uncategorized, setUncategorized] = useState(false),
		[offset, setOffset] = useState(0),
		[chosen, setChosen] = useState<string | null>(null),
		[newNote, setNewNote] = useState(false),
		[scope, setScope] = useState<string | null>(null),
		[version, setVersion] = useState(0),
		[dirty, setDirty] = useState(false),
		[collections, setCollections] = useState<Collection[]>([]);
	useEffect(() => {
		const t = setTimeout(() => {
			setSearch(query);
			setOffset(0);
		}, 180);
		return () => clearTimeout(t);
	}, [query]);
	const { data, loading, error, refresh } = useQuery(
		'/api/v2/bloom?' +
			new URLSearchParams({ view, q: search, offset: String(offset), collection: filter, uncategorized: uncategorized ? '1' : '0' }),
		isBloomList,
	);
	useEffect(() => {
		if (data) {
			setScope(data.clientScope);
			setCollections(data.collections);
		}
	}, [data]);
	const { ready, saving, pending, notice, run } = useCommandMutation(mutateBloom, refresh, scope, 'bloom');
	const blocked = !ready || saving || !!pending,
		detail = !!chosen || newNote;
	async function save(c?: BloomCommand) {
		const command = c ?? pending;
		if (await run(c)) {
			setNewNote(false);
			setDirty(false);
			if (command) {
				setChosen(command.type === 'create' ? command.requestId.toUpperCase() : command.id);
				setVersion((v) => v + 1);
			}
		}
	}
	function allowLeave() {
		return !dirty || window.confirm('Abbandonare la bozza non salvata?');
	}
	function back() {
		if (!allowLeave()) return;
		setDirty(false);
		setChosen(null);
		setNewNote(false);
	}
	useEffect(() => {
		if (!dirty) return;
		const unload = (e: BeforeUnloadEvent) => {
			e.preventDefault();
			e.returnValue = '';
		};
		const click = (e: MouseEvent) => {
			const a = (e.target as Element | null)?.closest('a[href^="#"]');
			if (a && a.getAttribute('href') !== '#bloom' && !window.confirm('Abbandonare la bozza non salvata?')) {
				e.preventDefault();
				e.stopPropagation();
			}
		};
		window.addEventListener('beforeunload', unload);
		document.addEventListener('click', click, true);
		return () => {
			window.removeEventListener('beforeunload', unload);
			document.removeEventListener('click', click, true);
		};
	}, [dirty]);
	return (
		<main className="page" data-web-density={layout.layout.density}>
			<header className="page-header">
				<div>
					<p className="eyebrow">Libreria personale</p>
					<h1>Bloom</h1>
				</div>
				<div className="actions">
					<Button onClick={refresh} disabled={saving || loading}>
						Aggiorna
					</Button>
					<Button
						variant="primary"
						onClick={() => {
							if (!allowLeave()) return;
							setDirty(false);
							setChosen(null);
							setNewNote(true);
						}}
						disabled={blocked || !data}
					>
						Nuova nota
					</Button>
				</div>
			</header>
			<LayoutSettings model={layout} disabled={detail || dirty || saving || !!pending} />
			{loading && <p role="status">Aggiornamento.</p>}
			{error && <p role="alert">{error}</p>}
			{notice && <p role="status">{notice}</p>}
			{pending && (
				<Button onClick={() => void save()} disabled={saving || loading}>
					Riprova salvataggio
				</Button>
			)}
			<div className={'bloom-layout' + (detail ? ' bloom-layout--detail' : '')}>
				<aside className="bloom-list">
					<Panel title="Libreria">
						<BloomCollections
							collections={collections}
							scope={scope}
							filter={filter}
							onFilter={(id) => {
								setFilter(id);
								setUncategorized(false);
								setOffset(0);
							}}
							refresh={refresh}
							disabled={saving || !!pending}
						/>
						<Button
							aria-pressed={uncategorized}
							disabled={saving || !!pending}
							onClick={() => {
								setFilter('');
								setUncategorized((v) => !v);
								setOffset(0);
							}}
						>
							Non categorizzate
						</Button>
						<div role="group" aria-label="Vista libreria" className="actions">
							{[
								['active', 'Note'],
								['archive', 'Archivio'],
								['trash', 'Cestino'],
							].map(([key, label]) => (
								<Button
									key={key}
									variant={view === key ? 'primary' : 'secondary'}
									disabled={saving || !!pending}
									onClick={() => {
										if (!allowLeave()) return;
										setDirty(false);
										setView(key!);
										setUncategorized(false);
										setOffset(0);
										setChosen(null);
										setNewNote(false);
									}}
								>
									{label}
								</Button>
							))}
						</div>
						<label>
							Cerca nota
							<input type="search" value={query} onChange={(e) => setQuery(e.target.value)} disabled={saving || !!pending} />
						</label>
						{data?.items.map((i) => (
							<div className="bloom-list-entry" key={i.id}>
								<button
									type="button"
									className="bloom-list-item"
									aria-label={i.title || 'Senza titolo'}
									aria-describedby={preview && i.preview ? 'bloom-preview-' + i.id : undefined}
									aria-current={chosen === i.id ? 'true' : undefined}
									disabled={saving || !!pending}
									onClick={() => {
										if (chosen === i.id) return;
										if (!allowLeave()) return;
										setDirty(false);
										setChosen(i.id);
										setNewNote(false);
									}}
								>
									<strong>{i.title || 'Senza titolo'}</strong>
								</button>
								{preview && (
									<small id={'bloom-preview-' + i.id} className="bloom-list-preview">
										{i.preview}
									</small>
								)}
							</div>
						))}
						{data && !data.items.length && <p className="muted">Nessuna nota in questa vista.</p>}
						<div className="actions">
							{!!offset && (
								<Button onClick={() => setOffset((n) => Math.max(0, n - 100))} disabled={loading || saving}>
									Precedenti
								</Button>
							)}
							{data?.nextOffset != null && (
								<Button onClick={() => setOffset(data.nextOffset!)} disabled={loading || saving}>
									Successive
								</Button>
							)}
						</div>
					</Panel>
					<ImportPanel
						kind="bloom"
						scope={scope}
						disabled={blocked || detail || dirty}
						onImported={() => {
							setOffset(0);
							refresh();
						}}
					/>
					<BloomTools
						disabled={blocked || detail || dirty}
						onChanged={() => {
							setOffset(0);
							refresh();
						}}
					/>
				</aside>
				<div className="bloom-detail">
					{newNote ? (
						<NoteEditor
							key="new"
							item={null}
							collections={collections}
							disabled={blocked}
							onSave={(c) => void save(c)}
							onBack={back}
							onDirty={setDirty}
						/>
					) : chosen ? (
						<NoteDetail
							key={chosen + ':' + version}
							id={chosen}
							collections={collections}
							blocked={blocked}
							onSave={(c) => void save(c)}
							onBack={back}
							onDirty={setDirty}
						/>
					) : (
						<Panel title="Apri una nota">
							<p className="muted">Seleziona una nota a sinistra o creane una nuova.</p>
						</Panel>
					)}
				</div>
			</div>
		</main>
	);
}
