import { useState } from 'react';
import { Button } from '../../ui/primitives';
import { useCommandMutation } from '../../core/useCommandMutation';
import { mutateCollection, type Collection, type CollectionCommand } from './api';
export function BloomCollections({
	collections,
	scope,
	filter,
	onFilter,
	refresh,
	disabled,
}: {
	collections: Collection[];
	scope: string | null;
	filter: string;
	onFilter: (id: string) => void;
	refresh: () => void;
	disabled: boolean;
}) {
	const [editor, setEditor] = useState<true | Collection | null>(null),
		[name, setName] = useState('');
	const { ready, saving, pending, notice, run } = useCommandMutation(mutateCollection, refresh, scope, 'bloom-collection');
	const block = disabled || !ready || saving || !!pending;
	const current = collections.find((c) => c.id === filter);
	async function save(c?: CollectionCommand) {
		if (await run(c)) setEditor(null);
	}
	return (
		<div className="bloom-collections">
			<label htmlFor="bloom-filter">Categoria</label>
			<select id="bloom-filter" value={filter} onChange={(e) => onFilter(e.target.value)} disabled={block}>
				<option value="">Tutte</option>
				{collections.map((c) => (
					<option key={c.id} value={c.id}>
						{c.name}
					</option>
				))}
			</select>
			<div className="actions">
				<Button
					type="button"
					disabled={block}
					onClick={() => {
						setEditor(true);
						setName('');
					}}
				>
					Nuova categoria
				</Button>
				{current && (
					<Button
						type="button"
						disabled={block}
						onClick={() => {
							setEditor(current);
							setName(current.name);
						}}
					>
						Rinomina categoria
					</Button>
				)}
			</div>
			{notice && <p role="status">{notice}</p>}
			{pending && (
				<Button type="button" onClick={() => void save()} disabled={saving}>
					Riprova categoria
				</Button>
			)}
			{editor && (
				<form
					onSubmit={(e) => {
						e.preventDefault();
						const base = { requestId: crypto.randomUUID(), name };
						void save(
							editor === true ? { ...base, type: 'create' } : { ...base, type: 'rename', id: editor.id, expectedToken: editor.token },
						);
					}}
				>
					<label>
						Nome categoria
						<input value={name} onChange={(e) => setName(e.target.value)} maxLength={80} required disabled={block} />
					</label>
					<div className="actions">
						<Button type="submit" variant="primary" disabled={block || !name.trim()}>
							Salva categoria
						</Button>
						<Button type="button" onClick={() => setEditor(null)} disabled={block}>
							Annulla
						</Button>
					</div>
				</form>
			)}
		</div>
	);
}
