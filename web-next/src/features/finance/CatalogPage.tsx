import { useEffect, useState } from 'react';
import { fetchCatalog, mutateCatalog, RejectedMutation } from './catalog-api';
import type { Catalog, Category, Mutation, Command } from './catalog-types';
import { Button, Panel } from '../../ui/primitives';
export function CatalogPage() {
	const [catalog, setCatalog] = useState<Catalog | null>(null),
		[error, setError] = useState(''),
		[loading, setLoading] = useState(true),
		[editing, setEditing] = useState<Category | null>(null);
	const [name, setName] = useState(''),
		[group, setGroup] = useState(''),
		[alias, setAlias] = useState(true),
		[pending, setPending] = useState<Mutation | null>(null),
		[saving, setSaving] = useState(false),
		[notice, setNotice] = useState('');
	useEffect(() => {
		const abort = new AbortController();
		fetchCatalog(abort.signal)
			.then(setCatalog)
			.catch(() => {
				if (!abort.signal.aborted) setError('Catalogo non disponibile.');
			})
			.finally(() => {
				if (!abort.signal.aborted) setLoading(false);
			});
		return () => abort.abort();
	}, []);
	async function refresh() {
		setLoading(true);
		setError('');
		try {
			setCatalog(await fetchCatalog());
		} catch {
			setError('Catalogo non disponibile. I dati precedenti sono conservati.');
		} finally {
			setLoading(false);
		}
	}
	function edit(item: Category) {
		setEditing(item);
		setName(item.name);
		setGroup(item.groupId);
		setPending(null);
		setAlias(true);
		setNotice('');
	}
	async function save(command?: Command) {
		if (!catalog || saving) return;
		const request = pending ?? (command ? { requestId: crypto.randomUUID(), expectedRevision: catalog.revision, command } : null);
		if (!request) return;
		setPending(request);
		setSaving(true);
		setNotice('');
		try {
			const reply = await mutateCatalog(request);
			if (reply.status === 'applied') {
				setPending(null);
				setEditing(null);
				setNotice('Modifica salvata.');
				await refresh();
			} else if (reply.status === 'stale') {
				setPending(null);
				setNotice('Catalogo aggiornato altrove. Bozza conservata: verifica prima di salvare nuovamente.');
				await refresh();
			} else {
				setPending(null);
				setNotice('Modifica non accettata. Nessun aggiornamento confermato.');
			}
		} catch (e) {
			if (e instanceof RejectedMutation) {
				setPending(null);
				setNotice('Modifica non valida o non autorizzata. Correggi la bozza.');
			} else setNotice('Risposta non ricevuta. Riprova lo stesso salvataggio senza duplicarlo.');
		} finally {
			setSaving(false);
		}
	}
	return (
		<main className="page">
			<header className="page-header">
				<div>
					<p className="eyebrow">Finanza</p>
					<h1>Categorie</h1>
				</div>
				<Button onClick={refresh} disabled={loading || saving}>
					Aggiorna
				</Button>
			</header>
			<p role="status">{loading ? 'Caricamento…' : notice}</p>
			{error && <p role="alert">{error}</p>}
			{catalog && (
				<>
					<p className="muted">Revisione {catalog.revision}</p>
					<div className="catalog-grid">
						{catalog.groups.map((g) => (
							<Panel key={g.id} title={g.name}>
								{catalog.categories
									.filter((c) => c.groupId === g.id)
									.map((c) => (
										<div className="category-row" key={c.id}>
											<span>
												{c.name}
												{c.archived && <small>Archiviata</small>}
											</span>
											<Button disabled={c.archived || saving || !!pending} onClick={() => edit(c)}>
												Modifica
											</Button>
										</div>
									))}
							</Panel>
						))}
					</div>
				</>
			)}
			{editing && catalog && (
				<Panel title={`Modifica ${editing.name}`}>
					<form
						onSubmit={(e) => {
							e.preventDefault();
							void save({ type: 'rename', id: editing.id, name, aliasPreviousName: alias });
						}}
					>
						<label>
							Nome
							<input value={name} onChange={(e) => setName(e.target.value)} required maxLength={120} disabled={saving || !!pending} />
						</label>
						<label className="check">
							<input type="checkbox" checked={alias} onChange={(e) => setAlias(e.target.checked)} disabled={saving || !!pending} />
							Mantieni il nome precedente come suggerimento
						</label>
						<div className="actions">
							<Button variant="primary" disabled={saving || !!pending || loading || !name.trim()} type="submit">
								Salva nome
							</Button>
						</div>
						<label htmlFor="catalog-group">Gruppo</label>
						<select id="catalog-group" value={group} onChange={(e) => setGroup(e.target.value)} disabled={saving || !!pending}>
							{catalog.groups
								.filter((g) => !g.archived)
								.map((g) => (
									<option key={g.id} value={g.id}>
										{g.name}
									</option>
								))}
						</select>
						<div className="actions">
							<Button
								type="button"
								disabled={saving || !!pending || loading}
								onClick={() => void save({ type: 'move', id: editing.id, groupId: group })}
							>
								Sposta
							</Button>
							<Button
								type="button"
								disabled={saving || !!pending || loading}
								onClick={() => void save({ type: 'archive', id: editing.id })}
							>
								Archivia
							</Button>
							<Button type="button" disabled={saving || !!pending} onClick={() => setEditing(null)}>
								Annulla
							</Button>
							{pending && (
								<Button type="button" variant="primary" disabled={saving} onClick={() => void save()}>
									Riprova
								</Button>
							)}
						</div>
					</form>
				</Panel>
			)}
		</main>
	);
}
