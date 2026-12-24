import { useState } from 'react';
import { Panel, Button } from '../../ui/primitives';
import { ReorderList } from '../../ui/ReorderList';
import type { ActivityView, ActivityCommand, Category } from './api';
type Editor =
	{ type: 'category_create'; token: string } | { type: 'category_rename' | 'category_delete'; token: string; category: Category };
function CategoryForm({
	editor,
	view,
	disabled,
	onSave,
	onCancel,
}: {
	editor: Editor;
	view: ActivityView;
	disabled: boolean;
	onSave: (c: ActivityCommand) => Promise<boolean>;
	onCancel: () => void;
}) {
	const [label, setLabel] = useState(editor.type === 'category_create' ? '' : editor.category.label),
		[destination, setDestination] = useState('');
	const stale = editor.token !== view.categoryToken;
	async function save() {
		const base = { requestId: crypto.randomUUID(), expectedToken: editor.token };
		const cmd: ActivityCommand =
			editor.type === 'category_create'
				? { ...base, type: editor.type, label }
				: editor.type === 'category_rename'
					? { ...base, type: editor.type, key: editor.category.key, label }
					: { ...base, type: editor.type, key: editor.category.key, destination };
		if (await onSave(cmd)) onCancel();
	}
	return (
		<form
			onSubmit={(e) => {
				e.preventDefault();
				void save();
			}}
		>
			{editor.type === 'category_delete' ? (
				<>
					<p>Eliminare {editor.category.label}? Le attività e gli incontri saranno spostati, non eliminati.</p>
					<label>
						Sposta attività in
						<select
							aria-label="Sposta attività in"
							required
							disabled={disabled || stale}
							value={destination}
							onChange={(e) => setDestination(e.target.value)}
						>
							<option value="">Scegli categoria</option>
							{view.categories
								.filter((c) => c.key !== editor.category.key)
								.map((c) => (
									<option value={c.key} key={c.key}>
										{c.label}
									</option>
								))}
						</select>
					</label>
				</>
			) : (
				<label>
					Nome categoria attività
					<input required maxLength={60} value={label} onChange={(e) => setLabel(e.target.value)} disabled={disabled || stale} />
				</label>
			)}
			{stale && <p role="alert">Categorie cambiate altrove. Annulla e riapri la modifica.</p>}
			<div className="actions">
				<Button type="submit" variant="primary" disabled={disabled || stale}>
					{editor.type === 'category_delete' ? 'Conferma eliminazione categoria' : 'Salva categoria'}
				</Button>
				<Button type="button" disabled={disabled} onClick={onCancel}>
					Annulla
				</Button>
			</div>
		</form>
	);
}
export function ActivityCategories({
	view,
	disabled,
	onSave,
	onClose,
}: {
	view: ActivityView;
	disabled: boolean;
	onSave: (c: ActivityCommand) => Promise<boolean>;
	onClose: () => void;
}) {
	const [editor, setEditor] = useState<Editor | null>(null);
	const reorder = (keys: string[]) =>
		void onSave({ type: 'category_reorder', requestId: crypto.randomUUID(), expectedToken: view.categoryToken, keys });
	return (
		<Panel title="Categorie attività">
			<p className="muted">Rinomina senza cambiare ID, riordina o sposta esplicitamente le attività prima di eliminare una categoria.</p>
			<div className="actions">
				<Button
					variant="primary"
					disabled={disabled || !!editor}
					onClick={() => setEditor({ type: 'category_create', token: view.categoryToken })}
				>
					Nuova categoria attività
				</Button>
				<Button disabled={disabled} onClick={onClose}>
					Chiudi categorie
				</Button>
			</div>
			{editor ? (
				<CategoryForm key={editor.type} editor={editor} view={view} disabled={disabled} onSave={onSave} onCancel={() => setEditor(null)} />
			) : (
				<ReorderList
					items={view.categories.map((c) => ({ id: c.key, label: c.label }))}
					disabled={disabled}
					onReorder={reorder}
					render={(key) => {
						const c = view.categories.find((x) => x.key === key)!;
						return (
							<>
								<strong>{c.label}</strong>
								<div className="actions">
									<Button
										aria-label={'Rinomina ' + c.label}
										disabled={disabled}
										onClick={() => setEditor({ type: 'category_rename', category: c, token: view.categoryToken })}
									>
										Rinomina
									</Button>
									{c.key !== 'action' && (
										<Button
											aria-label={'Elimina ' + c.label}
											disabled={disabled}
											onClick={() => setEditor({ type: 'category_delete', category: c, token: view.categoryToken })}
										>
											Elimina
										</Button>
									)}
								</div>
							</>
						);
					}}
				/>
			)}
		</Panel>
	);
}
