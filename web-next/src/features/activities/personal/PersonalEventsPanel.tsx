import { PersonalTypesPanel } from './PersonalTypesPanel';
import { useState, useRef } from 'react';
import { useQuery } from '../../../core/useQuery';
import { RejectedMutation } from '../../../core/transport';
import { Button, Panel } from '../../../ui/primitives';
import { availableTypes, isPersonalDetail, personalPath, savePersonal, type PersonalCommand, type PersonalEntry } from './api';
import { PersonalEditor } from './PersonalEditor';
export type PersonalMode = { mode: 'add' | 'list'; day: string };
export function PersonalEventsPanel({
	month,
	mode,
	onClose,
	onChanged,
}: {
	month: string;
	mode: PersonalMode;
	onClose: () => void;
	onChanged: () => void;
}) {
	const { data, loading, error, refresh } = useQuery(personalPath(month, true), isPersonalDetail);
	const [editor, setEditor] = useState<PersonalEntry | true | null>(mode.mode === 'add' ? true : null),
		[saving, setSaving] = useState(false),
		[notice, setNotice] = useState(''),
		[pending, setPending] = useState<PersonalCommand | null>(null),
		[confirm, setConfirm] = useState<string | null>(null),
		[typesOpen, setTypesOpen] = useState(false),
		[typeVersion, setTypeVersion] = useState(0);
	const inFlight = useRef(false);
	async function send(cmd?: PersonalCommand) {
		if (!data || inFlight.current || (!cmd && !pending)) return;
		const request = pending ?? cmd!;
		inFlight.current = true;
		setSaving(true);
		setPending(request);
		setNotice('');
		// Private names, notes and fields never enter sessionStorage/localStorage.
		// Keep the exact request in memory for explicit retry after an unclear result.
		try {
			const response = await savePersonal(month, request, data.clientScope);
			setPending(null);
			if (response.status === 'applied') {
				onChanged();
				if (request.type === 'type_ops') {
					setTypeVersion((n) => n + 1);
					refresh();
				} else if (mode.mode === 'add') onClose();
				else {
					setEditor(null);
					setConfirm(null);
					refresh();
				}
			} else {
				setNotice('Il registro è cambiato. Controlla la versione aggiornata e riprova.');
				refresh();
			}
		} catch (e) {
			if (e instanceof RejectedMutation) {
				setPending(null);
				setNotice('Salvataggio rifiutato.');
			} else setNotice('Esito non confermato. Riprova lo stesso comando.');
		} finally {
			inFlight.current = false;
			setSaving(false);
		}
	}
	const blocked = loading || saving || !!pending;
	return (
		<Panel title={mode.mode === 'add' ? 'Nuovo incontro personale' : 'Incontri personali'}>
			<div className="actions">
				<Button onClick={onClose} disabled={saving || !!pending}>
					Nascondi dettagli personali
				</Button>
				{mode.mode === 'list' && (
					<Button onClick={() => setTypesOpen(true)} disabled={blocked || !data}>
						Gestisci tipi personali
					</Button>
				)}
				{mode.mode === 'list' && (
					<Button onClick={() => setEditor(true)} disabled={blocked || !data}>
						Aggiungi incontro
					</Button>
				)}
			</div>
			{loading && <p role="status">Caricamento registro.</p>}
			{error && <p role="alert">{error}</p>}
			{notice && <p role="status">{notice}</p>}
			{pending && (
				<Button onClick={() => void send()} disabled={saving}>
					Riprova comando personale
				</Button>
			)}
			{data && typesOpen && (
				<PersonalTypesPanel
					key={typeVersion}
					data={data}
					disabled={blocked}
					onSave={(c) => void send(c)}
					onClose={() => setTypesOpen(false)}
				/>
			)}
			{data && editor && !typesOpen && (
				<PersonalEditor
					key={editor === true ? 'new' : editor.id}
					data={data}
					entry={editor === true ? null : editor}
					day={mode.day}
					disabled={blocked}
					onSave={(c) => void send(c)}
					onCancel={() => {
						if (mode.mode === 'add') onClose();
						else setEditor(null);
					}}
				/>
			)}
			{data &&
				!typesOpen &&
				mode.mode === 'list' &&
				data.entries.map((e) => (
					<div key={e.id} className="category-row">
						<div>
							<strong>{availableTypes(data).find((t) => t.id === e.type)?.name ?? e.type}</strong>
							<p className="muted">
								{e.day}
								{e.time ? ' · ' + e.time : ''}
							</p>
							{!!e.people?.length && <p>{e.people.join(', ')}</p>}
							{e.note && <p>{e.note}</p>}
						</div>
						<div className="actions">
							<Button onClick={() => setEditor(e)} disabled={blocked}>
								Modifica
							</Button>
							<Button onClick={() => setConfirm(e.id)} disabled={blocked}>
								Elimina
							</Button>
						</div>
						{confirm === e.id && (
							<div className="actions">
								<span>Eliminare questo incontro?</span>
								<Button
									onClick={() => void send({ requestId: crypto.randomUUID(), type: 'remove', id: e.id, expectedToken: data.expectedToken })}
									disabled={blocked}
								>
									Conferma eliminazione
								</Button>
								<Button onClick={() => setConfirm(null)} disabled={saving}>
									Annulla
								</Button>
							</div>
						)}
					</div>
				))}
			{data && mode.mode === 'list' && !data.entries.length && <p className="muted">Nessun incontro personale nel mese.</p>}
		</Panel>
	);
}
