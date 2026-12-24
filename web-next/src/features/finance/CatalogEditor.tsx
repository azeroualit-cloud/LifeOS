import { useState } from 'react';
import type { Catalog, Category, Group, Command } from './catalog-types';
import { Button, Panel } from '../../ui/primitives';
export type Editor =
	{ type: 'category'; item: Category } | { type: 'new_category'; group: Group } | { type: 'group'; group: Group } | { type: 'new_group' };
type Props = { editor: Editor; catalog: Catalog; disabled: boolean; onSave: (command: Command) => void; onCancel: () => void };
export function CatalogEditor({ editor, catalog, disabled, onSave, onCancel }: Props) {
	const [name, setName] = useState(editor.type === 'category' ? editor.item.name : editor.type === 'group' ? editor.group.name : '');
	const [groupId, setGroupId] = useState(
		editor.type === 'category' ? editor.item.groupId : editor.type === 'new_category' ? editor.group.id : '',
	);
	const [kind, setKind] = useState<Category['kind']>('expense'),
		[alias, setAlias] = useState(true);
	const editingCategory = editor.type === 'category',
		editingGroup = editor.type === 'group',
		groupForm = editor.type === 'group' || editor.type === 'new_group';
	const title =
		editor.type === 'category'
			? `Modifica ${editor.item.name}`
			: editor.type === 'group'
				? `Modifica gruppo ${editor.group.name}`
				: editor.type === 'new_group'
					? 'Nuovo gruppo'
					: `Nuova categoria · ${editor.group.name}`;
	function submit() {
		switch (editor.type) {
			case 'category':
				onSave({ type: 'rename', id: editor.item.id, name, aliasPreviousName: alias });
				break;
			case 'group':
				onSave({ type: 'rename_group', id: editor.group.id, name });
				break;
			case 'new_group':
				onSave({ type: 'create_group', id: crypto.randomUUID(), name });
				break;
			case 'new_category':
				onSave({ type: 'create_category', id: crypto.randomUUID(), groupId, name, kind });
				break;
		}
	}
	const activeCategories = editingGroup && catalog.categories.some((c) => c.groupId === editor.group.id && !c.archived);
	return (
		<Panel title={title}>
			<form
				onSubmit={(e) => {
					e.preventDefault();
					submit();
				}}
			>
				<label>
					{editingCategory ? 'Nome' : groupForm ? 'Nome gruppo' : 'Nome categoria'}
					<input value={name} onChange={(e) => setName(e.target.value)} required maxLength={120} disabled={disabled} />
				</label>
				{editingCategory && (
					<label className="check">
						<input type="checkbox" checked={alias} onChange={(e) => setAlias(e.target.checked)} disabled={disabled} />
						Mantieni il nome precedente come suggerimento
					</label>
				)}
				{editor.type === 'new_category' && (
					<label>
						Tipo
						<select value={kind} onChange={(e) => setKind(e.target.value as Category['kind'])} disabled={disabled}>
							<option value="expense">Spesa</option>
							<option value="income">Entrata</option>
							<option value="transfer">Trasferimento</option>
							<option value="other">Altro</option>
						</select>
					</label>
				)}
				{editingCategory && (
					<>
						<label htmlFor="catalog-group">Gruppo</label>
						<select id="catalog-group" value={groupId} onChange={(e) => setGroupId(e.target.value)} disabled={disabled}>
							{catalog.groups
								.filter((g) => !g.archived)
								.map((g) => (
									<option key={g.id} value={g.id}>
										{g.name}
									</option>
								))}
						</select>
					</>
				)}
				<div className="actions">
					<Button type="submit" variant="primary" disabled={disabled || !name.trim()}>
						{editingCategory ? 'Salva nome' : editingGroup ? 'Salva gruppo' : groupForm ? 'Crea gruppo' : 'Crea categoria'}
					</Button>
					{editingCategory && (
						<>
							<Button type="button" disabled={disabled || !groupId} onClick={() => onSave({ type: 'move', id: editor.item.id, groupId })}>
								Sposta
							</Button>
							<Button type="button" disabled={disabled} onClick={() => onSave({ type: 'archive', id: editor.item.id })}>
								Archivia
							</Button>
						</>
					)}
					{editingGroup && (
						<Button
							type="button"
							disabled={disabled || activeCategories}
							onClick={() => onSave({ type: 'archive_group', id: editor.group.id })}
						>
							Archivia gruppo
						</Button>
					)}
					<Button type="button" disabled={disabled} onClick={onCancel}>
						Annulla
					</Button>
				</div>
				{activeCategories && <p className="muted">Archivia o sposta le categorie attive prima di archiviare il gruppo.</p>}
			</form>
		</Panel>
	);
}
