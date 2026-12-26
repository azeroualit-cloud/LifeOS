import { useWebLayout, LayoutSettings, layoutGridAttrs } from '../preferences/WebLayout';
import { AdminData } from './AdminData';
import { CategoryUsage } from './CategoryUsage';
import { AppLayoutSettings } from '../preferences/AppLayoutSettings';
import { useEffect, useState } from 'react';
import { useCatalog } from './useCatalog';
import { CatalogEditor, type Editor } from './CatalogEditor';
import type { Command } from './catalog-types';
import { Button, Panel } from '../../ui/primitives';
import './catalog-priority.css';
export function CatalogPage() {
	const { catalog, error, denied, loading, saving, notice, noticeTone, pending, refresh, save, ready } = useCatalog();
	const layout = useWebLayout('catalog', !!catalog && !denied);
	const [editor, setEditor] = useState<Editor | null>(null);
	useEffect(() => {
		if (denied || !catalog) setEditor(null);
	}, [denied, catalog]);
	const blocked = !ready || loading || saving || !!pending || !!error;
	async function submit(command?: Command) {
		if (await save(command)) setEditor(null);
	}
	const editorKey =
		editor?.type === 'category'
			? editor.item.id
			: editor?.type === 'group' || editor?.type === 'new_category'
				? editor.group.id
				: 'new_group';
	return (
		<main className="page">
			<header className="page-header">
				<div>
					<p className="eyebrow">Finanza</p>
					<h1>Categorie</h1>
				</div>
				<div className="actions">
					<Button variant="primary" onClick={() => setEditor({ type: 'new_group' })} disabled={blocked || !catalog}>
						Nuovo gruppo
					</Button>
					<Button onClick={refresh} aria-busy={loading} disabled={loading || saving}>
						Aggiorna
					</Button>
				</div>
			</header>
			<p className="catalog-status" role="status" data-state-tone={loading ? 'neutral' : noticeTone}>
				{loading ? 'Caricamento…' : notice}
			</p>
			{error && <p role="alert">{error}</p>}
			{pending && (
				<Button variant="primary" onClick={() => void submit()} disabled={saving || loading || !!error}>
					Riprova
				</Button>
			)}
			{editor && catalog && (
				<CatalogEditor
					key={`${editor.type}:${editorKey}`}
					editor={editor}
					catalog={catalog}
					disabled={blocked}
					onSave={(command) => void submit(command)}
					onCancel={() => setEditor(null)}
				/>
			)}
			{catalog && (
				<>
					<div className="catalog-grid" {...layoutGridAttrs(layout.layout, 'groups')}>
						{catalog.groups.map((g) => (
							<Panel key={g.id} title={g.name}>
								{g.archived ? (
									<p className="muted">Gruppo archiviato</p>
								) : (
									<div className="actions">
										<Button disabled={blocked} onClick={() => setEditor({ type: 'group', group: g })}>
											Modifica gruppo
										</Button>
										<Button disabled={blocked} onClick={() => setEditor({ type: 'new_category', group: g })}>
											Nuova categoria
										</Button>
									</div>
								)}
								{catalog.categories
									.filter((c) => c.groupId === g.id)
									.map((c) => (
										<div className="category-row" key={c.id}>
											<span>
												{c.name}
												{c.archived && <small>Archiviata</small>}
											</span>
											<Button disabled={c.archived || blocked} onClick={() => setEditor({ type: 'category', item: c })}>
												Modifica
											</Button>
										</div>
									))}
							</Panel>
						))}
					</div>
					<p className="muted">Revisione {catalog.revision}</p>
				</>
			)}
			<CategoryUsage />
			<AppLayoutSettings />
			<AdminData />
			{catalog && !denied && (
				<LayoutSettings
					model={layout}
					disabled={blocked || !!editor}
					description="Scegli densità e numero massimo di colonne dei gruppi. Tutte le categorie e i gruppi, anche archiviati, restano visibili. Il salvataggio vale per questa pagina su tutti i browser."
				/>
			)}
		</main>
	);
}
