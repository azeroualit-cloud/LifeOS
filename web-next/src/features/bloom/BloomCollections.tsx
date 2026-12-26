import { useLayoutEffect, useRef, useState } from 'react';
import { RejectedMutation } from '../../core/transport';
import { Button } from '../../ui/primitives';
import { useCommandMutation } from '../../core/useCommandMutation';
import { mutateCollection, type Collection, type CollectionCommand } from './api';
export function BloomCollections({
	onInvalidSession,
	collections,
	scope,
	filter,
	onFilter,
	refresh,
	disabled,
}: {
	onInvalidSession: () => void;
	collections: Collection[];
	scope: string | null;
	filter: string;
	onFilter: (id: string) => void;
	refresh: () => void;
	disabled: boolean;
}) {
	const mounted = useRef(true);
	useLayoutEffect(() => {
		mounted.current = true;
		return () => {
			mounted.current = false;
		};
	}, []);
	const [editor, setEditor] = useState<true | Collection | null>(null),
		[name, setName] = useState(''),
		[deleting, setDeleting] = useState<Collection | null>(null);
	async function scopedMutation(command: CollectionCommand, verifiedScope: string) {
		try {
			return await mutateCollection(command, verifiedScope);
		} catch (error) {
			if (error instanceof RejectedMutation && (error.status === 401 || error.status === 403)) {
				if (mounted.current) onInvalidSession();
				throw Error('Sessione non autorizzata');
			}
			throw error;
		}
	}
	const { ready, saving, pending, notice, noticeTone, run } = useCommandMutation(scopedMutation, refresh, scope, 'bloom-collection');
	const block = disabled || !ready || saving || !!pending;
	const current = collections.find((c) => c.id === filter);
	async function save(c?: CollectionCommand) {
		const command = c ?? pending;
		if ((await run(c)) && mounted.current) {
			setEditor(null);
			setDeleting(null);
			if (command?.type === 'delete' && filter === command.id) onFilter('');
		}
	}
	return (
		<div className="bloom-collections">
			<label htmlFor="bloom-filter">Categoria</label>
			<select id="bloom-filter" value={filter} onChange={(e) => onFilter(e.target.value)} disabled={block || !!deleting}>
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
					disabled={block || !!deleting}
					onClick={() => {
						setEditor(true);
						setName('');
					}}
				>
					Nuova categoria
				</Button>
				{current && (
					<>
						<Button
							type="button"
							disabled={block || !!deleting}
							onClick={() => {
								setEditor(current);
								setName(current.name);
							}}
						>
							Rinomina categoria
						</Button>
						<Button type="button" disabled={block || !!editor || !!deleting} onClick={() => setDeleting(current)}>
							Elimina categoria
						</Button>
					</>
				)}
			</div>
			{notice && (
				<p role="status" data-state-tone={noticeTone}>
					{notice}
				</p>
			)}
			{pending && (
				<Button type="button" onClick={() => void save()} disabled={saving}>
					Riprova categoria
				</Button>
			)}
			{deleting && (
				<div role="group" aria-label="Elimina categoria">
					<p>Eliminare {deleting.name}? Verrà rimossa solo l'etichetta: testo, appunti, altre categorie e allegati restano.</p>
					<div className="actions">
						<Button
							type="button"
							variant="primary"
							disabled={block}
							onClick={() => void save({ type: 'delete', requestId: crypto.randomUUID(), id: deleting.id, expectedToken: deleting.token })}
						>
							Conferma eliminazione categoria
						</Button>
						<Button type="button" disabled={saving || !!pending} onClick={() => setDeleting(null)}>
							Annulla
						</Button>
					</div>
				</div>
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
						<input value={name} onChange={(e) => setName(e.target.value)} maxLength={80} required disabled={block || !!deleting} />
					</label>
					<div className="actions">
						<Button type="submit" variant="primary" disabled={block || !name.trim()}>
							Salva categoria
						</Button>
						<Button type="button" onClick={() => setEditor(null)} disabled={block || !!deleting}>
							Annulla
						</Button>
					</div>
				</form>
			)}
		</div>
	);
}
