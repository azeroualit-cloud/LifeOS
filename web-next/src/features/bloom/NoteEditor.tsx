import { CachedLinkPreview } from './CachedLinkPreview';
import { useState, useDeferredValue, useEffect, useRef } from 'react';
import { Button, Panel } from '../../ui/primitives';
import { MarkdownPreview } from './MarkdownPreview';
import type { BloomItem, Collection, BloomCommand } from './api';
export function NoteEditor({
	item,
	collections,
	disabled,
	offline,
	onSave,
	onBack,
	onDirty,
}: {
	item: BloomItem | null;
	collections: Collection[];
	disabled: boolean;
	offline: boolean;
	onSave: (cmd: BloomCommand) => void;
	onBack: () => void;
	onDirty: (value: boolean) => void;
}) {
	const [title, setTitle] = useState(item?.title ?? ''),
		body = useRef(item?.body ?? ''),
		[bodyDirty, setBodyDirty] = useState(false),
		[previewBody, setPreviewBody] = useState(''),
		notes = useRef(item?.notes ?? ''),
		[notesDirty, setNotesDirty] = useState(false),
		[url, setUrl] = useState(item?.url ?? ''),
		[tags, setTags] = useState(item?.tags ?? []),
		[preview, setPreview] = useState(false),
		[action, setAction] = useState<'trash' | null>(null);
	const deferred = useDeferredValue(previewBody),
		trashed = item?.trashedAt != null;
	const dirty =
		title !== (item?.title ?? '') ||
		bodyDirty ||
		notesDirty ||
		url !== (item?.url ?? '') ||
		JSON.stringify(tags) !== JSON.stringify(item?.tags ?? []);
	useEffect(() => onDirty(dirty), [dirty, onDirty]);
	function save() {
		if (disabled || offline) return;
		const fields = { requestId: crypto.randomUUID(), title, body: body.current, notes: notes.current, url, tags };
		onSave(item ? { ...fields, type: 'edit', id: item.id, expectedToken: item.token } : { ...fields, type: 'create' });
	}
	function toggle(type: 'trash' | 'restore' | 'archive' | 'unarchive') {
		if (!disabled && !offline && item) onSave({ requestId: crypto.randomUUID(), type, id: item.id, expectedToken: item.token });
	}
	return (
		<Panel title={item ? 'Nota' : 'Nuova nota'}>
			<form
				onSubmit={(e) => {
					e.preventDefault();
					save();
				}}
				className="bloom-form"
			>
				<div className="actions bloom-editor-toolbar">
					<Button type="button" onClick={onBack} disabled={disabled}>
						Torna alla lista
					</Button>
					{!trashed && (
						<Button type="submit" variant="primary" disabled={disabled || offline}>
							Salva nota
						</Button>
					)}
				</div>
				<label>
					Titolo
					<input value={title} onChange={(e) => setTitle(e.target.value)} maxLength={300} disabled={disabled || trashed} />
				</label>
				<div>
					<label htmlFor="bloom-body">Testo</label>
					<textarea
						id="bloom-body"
						className="bloom-body"
						defaultValue={item?.body ?? ''}
						onChange={(e) => {
							body.current = e.target.value;
							setBodyDirty(body.current !== (item?.body ?? ''));
							if (preview) setPreviewBody(body.current);
						}}
						maxLength={200000}
						disabled={disabled || trashed}
					/>
				</div>
				<details
					onToggle={(e) => {
						const open = e.currentTarget.open;
						setPreview(open);
						if (open) setPreviewBody(body.current);
					}}
				>
					<summary>Anteprima Markdown</summary>
					{preview && <MarkdownPreview text={deferred} />}
				</details>
				<details>
					<summary>Dettagli della nota</summary>
					<label>
						Link
						<input type="url" value={url} onChange={(e) => setUrl(e.target.value)} maxLength={2000} disabled={disabled || trashed} />
					</label>
					{item && item.url && item.url === url && <CachedLinkPreview id={item.id} />}
					<div>
						<label htmlFor="bloom-notes">Appunti personali</label>
						<textarea
							id="bloom-notes"
							defaultValue={item?.notes ?? ''}
							onChange={(e) => {
								notes.current = e.target.value;
								setNotesDirty(notes.current !== (item?.notes ?? ''));
							}}
							maxLength={200000}
							rows={5}
							disabled={disabled || trashed}
						/>
					</div>
					<fieldset>
						<legend>Categorie</legend>
						{collections.map((c) => (
							<label key={c.id} className="bloom-tag">
								<input
									type="checkbox"
									checked={tags.includes(c.id)}
									onChange={(e) => setTags((last) => (e.target.checked ? [...last, c.id] : last.filter((t) => t !== c.id)))}
									disabled={disabled || trashed}
								/>
								{c.name}
							</label>
						))}
						{tags
							.filter((t) => !collections.some((c) => c.id === t))
							.map((t) => (
								<small key={t}>Categoria storica: {t} (conservata)</small>
							))}
					</fieldset>
					{!!item?.files.length && (
						<div>
							<strong>Allegati sull'iPhone</strong>
							{item.files.map((f, i) => (
								<p key={i}>{f.name}</p>
							))}
							<small>File originali non disponibili dal web.</small>
						</div>
					)}
					{item?.place && <p>Posizione collegata (conservata).</p>}
				</details>
				{item && (
					<div className="actions bloom-editor-secondary">
						{!trashed && (
							<Button type="button" onClick={() => toggle(item.archived ? 'unarchive' : 'archive')} disabled={disabled || dirty || offline}>
								{item.archived ? 'Ripristina da archivio' : 'Archivia'}
							</Button>
						)}
						<Button
							type="button"
							onClick={() => (trashed ? toggle('restore') : setAction('trash'))}
							disabled={disabled || dirty || offline}
						>
							{trashed ? 'Ripristina dal cestino' : 'Sposta nel cestino'}
						</Button>
					</div>
				)}
				{action === 'trash' && (
					<div className="actions">
						<p>Spostare questa nota nel cestino?</p>
						<Button type="button" onClick={() => toggle('trash')} disabled={disabled || offline}>
							Conferma cestino
						</Button>
						<Button type="button" onClick={() => setAction(null)}>
							Annulla
						</Button>
					</div>
				)}
			</form>
		</Panel>
	);
}
