import { useWebLayout, LayoutSettings, layoutGridAttrs } from '../preferences/WebLayout';
import { ImportPanel } from '../imports/ImportPanel';
import { BloomTools } from './BloomTools';
import { BloomCollections } from './BloomCollections';
import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { useQuery } from '../../core/useQuery';
import { RejectedMutation } from '../../core/transport';
import { useCommandMutation } from '../../core/useCommandMutation';
import { Button, Panel } from '../../ui/primitives';
import { isBloomList, isBloomDetail, mutateBloom, type BloomCommand, type Collection } from './api';
import { NoteEditor } from './NoteEditor';
import { browserOffline, offlineDraftMessage, useBrowserOffline } from '../../core/browserOffline';
import './bloom.css';
function NoteDetail({
	scope,
	id,
	collections,
	blocked,
	offline,
	onSave,
	onBack,
	onDirty,
	onInvalidSession,
}: {
	scope: string | null;
	id: string;
	collections: Collection[];
	blocked: boolean;
	offline: boolean;
	onSave: (c: BloomCommand) => void;
	onBack: () => void;
	onDirty: (value: boolean) => void;
	onInvalidSession: () => void;
}) {
	const { data, loading, error, refresh, denied } = useQuery('/api/v2/bloom/item?' + new URLSearchParams({ id }), isBloomDetail);
	useEffect(() => {
		if (denied || (data && data.clientScope !== scope)) onInvalidSession();
	}, [denied, data, scope, onInvalidSession]);
	return (
		<>
			{loading && <p role="status">Caricamento nota.</p>}
			{data && data.clientScope !== scope && <p role="alert">Sessione cambiata. Aggiorna la libreria.</p>}
			{error && (
				<>
					<p role="alert">{error}</p>
					<Button onClick={refresh}>Riprova</Button>
				</>
			)}
			{!denied && data && data.clientScope === scope && data.item.id === id && (
				<NoteEditor
					key={data.item.token}
					item={data.item}
					collections={collections}
					disabled={blocked || loading}
					offline={offline}
					onSave={onSave}
					onBack={onBack}
					onDirty={onDirty}
				/>
			)}
		</>
	);
}
export default function BloomPage() {
	const offline = useBrowserOffline();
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
		[revoked, setRevoked] = useState(false),
		[checkingSession, setCheckingSession] = useState(false),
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
	const { data, loading, error, refresh, denied } = useQuery(
		'/api/v2/bloom?' +
			new URLSearchParams({ view, q: search, offset: String(offset), collection: filter, uncategorized: uncategorized ? '1' : '0' }),
		isBloomList,
	);
	const sessionBlocked = revoked || denied || (!!data && !!scope && data.clientScope !== scope);
	const sessionGeneration = useRef(0);
	useLayoutEffect(
		() => () => {
			sessionGeneration.current++;
		},
		[scope, sessionBlocked],
	);
	useEffect(() => {
		if (sessionBlocked) {
			if (denied && !loading) {
				setRevoked(true);
				setCheckingSession(false);
			}
			setChosen(null);
			setNewNote(false);
			setDirty(false);
			setCollections([]);
			setQuery('');
			setSearch('');
			setFilter('');
			setOffset(0);
			setView('active');
			setUncategorized(false);
			if (!denied && data && !loading && (!revoked || checkingSession)) {
				setScope(data.clientScope);
				setCollections(data.collections);
				setRevoked(false);
				setCheckingSession(false);
			}
			return;
		}
		if (data) {
			setScope(data.clientScope);
			setCollections(data.collections);
		}
	}, [data, denied, loading, sessionBlocked, revoked, checkingSession]);
	function invalidateSession() {
		setCheckingSession(false);
		setRevoked(true);
	}
	async function scopedMutation(command: BloomCommand, verifiedScope: string) {
		const generation = sessionGeneration.current;
		try {
			return await mutateBloom(command, verifiedScope);
		} catch (error) {
			if (error instanceof RejectedMutation && (error.status === 401 || error.status === 403)) {
				if (generation === sessionGeneration.current) invalidateSession();
				throw Error('Sessione non autorizzata');
			}
			throw error;
		}
	}
	const { ready, saving, pending, notice, noticeTone, run } = useCommandMutation(
		scopedMutation,
		refresh,
		sessionBlocked ? null : scope,
		'bloom',
	);
	const blocked = !ready || saving || !!pending,
		detail = !!chosen || newNote;
	async function save(c?: BloomCommand) {
		if (sessionBlocked || (c && browserOffline())) return;
		const command = c ?? pending;
		const generation = sessionGeneration.current;
		if ((await run(c)) && generation === sessionGeneration.current) {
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
					<Button
						onClick={() => {
							if (revoked) setCheckingSession(true);
							refresh();
						}}
						aria-busy={loading} disabled={saving || loading}
					>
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
			{loading && <p role="status">Aggiornamento.</p>}
			{error && <p role="alert">{error}</p>}
			{revoked && <p role="alert">Sessione cambiata. Aggiorna la libreria.</p>}
			{!sessionBlocked && notice && (
				<p role="status" data-state-tone={noticeTone}>
					{notice}
				</p>
			)}
			{!sessionBlocked && detail && offline && !pending && !saving && <p role="status">{offlineDraftMessage}</p>}
			{!sessionBlocked && pending && (
				<Button onClick={() => void save()} disabled={saving || loading}>
					Riprova salvataggio
				</Button>
			)}
			<div className={'bloom-layout' + (detail ? ' bloom-layout--detail' : !sessionBlocked ? ' bloom-layout--browse' : '')}>
				{!sessionBlocked && (
					<aside className="bloom-list">
						<Panel title="Libreria">
							<div className="bloom-library-controls" data-layout-profile="panel">
								<div className="bloom-library-filters">
									<label>
										Cerca nota
										<input type="search" value={query} onChange={(e) => setQuery(e.target.value)} disabled={saving || !!pending} />
									</label>
									<div className="bloom-library-views">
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
													aria-pressed={view === key}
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
									</div>
								</div>
								<BloomCollections
									onInvalidSession={invalidateSession}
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
							</div>
							<div className="bloom-note-grid" {...layoutGridAttrs(layout.layout, 'previews', 'panel')}>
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
							</div>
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
						<div className="bloom-library-tools" data-layout-profile="panel">
							<ImportPanel
								kind="bloom"
								onInvalidSession={invalidateSession}
								scope={scope}
								disabled={blocked || detail || dirty}
								onImported={() => {
									setOffset(0);
									refresh();
								}}
							/>
							<BloomTools
								scope={scope}
								onInvalidSession={invalidateSession}
								disabled={blocked || detail || dirty}
								onChanged={() => {
									setOffset(0);
									refresh();
								}}
							/>
						</div>
					</aside>
				)}
				{(detail || sessionBlocked) && (
					<div className="bloom-detail">
						{!sessionBlocked && newNote ? (
							<NoteEditor
								key="new"
								item={null}
								collections={collections}
								disabled={blocked}
								offline={offline}
								onSave={(c) => void save(c)}
								onBack={back}
								onDirty={setDirty}
							/>
						) : !sessionBlocked && chosen ? (
							<NoteDetail
								key={chosen + ':' + version}
								id={chosen}
								scope={scope}
								collections={collections}
								blocked={blocked}
								offline={offline}
								onInvalidSession={invalidateSession}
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
				)}
			</div>
			<LayoutSettings model={layout} disabled={detail || dirty || saving || !!pending} />
		</main>
	);
}
