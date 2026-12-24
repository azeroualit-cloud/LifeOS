import { useState } from 'react';
import { useQuery } from '../../core/useQuery';
import { useCommandMutation } from '../../core/useCommandMutation';
import { postJSON } from '../../core/transport';
import { Button, Panel } from '../../ui/primitives';
type Item = { id: string; title: string; token: string; trashed: boolean };
type View = { trash: Item[]; archive: Item[]; clientScope: string };
type Command = { requestId: string; includeArchive: boolean; items: { id: string; expectedToken: string }[] };
const rec = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v);
const items = (v: unknown): v is Item[] =>
	Array.isArray(v) &&
	v.every(
		(r) =>
			rec(r) && typeof r.id === 'string' && typeof r.title === 'string' && typeof r.token === 'string' && typeof r.trashed === 'boolean',
	);
const decode = (v: unknown): v is View => rec(v) && items(v.trash) && items(v.archive) && typeof v.clientScope === 'string';
const receipt = (v: unknown): v is { status: string } => rec(v) && ['applied', 'stale', 'conflict'].includes(String(v.status));
const mutate = (c: Command, scope: string) => postJSON('/api/v2/bloom/purge', c, receipt, scope);
export function BloomTools({ disabled, onChanged }: { disabled: boolean; onChanged: () => void }) {
	const [open, setOpen] = useState(false),
		[include, setInclude] = useState(false),
		[confirmed, setConfirmed] = useState<Item[] | null>(null),
		[notice, setNotice] = useState(''),
		[exporting, setExporting] = useState(false),
		q = useQuery('/api/v2/bloom/purge', decode, open),
		m = useCommandMutation(
			mutate,
			() => {
				q.refresh();
				onChanged();
			},
			q.data?.clientScope ?? null,
			'bloom-purge',
		);
	const current = q.data ? [...q.data.trash, ...(include ? q.data.archive : [])] : [],
		stale =
			!!confirmed &&
			(confirmed.length !== current.length || confirmed.some((i) => !current.some((c) => c.id === i.id && c.token === i.token))),
		blocked = disabled || q.loading || !!q.error || m.saving || !!m.pending || !m.ready;
	async function exportPlaces() {
		if (exporting || disabled) return;
		setExporting(true);
		setNotice('');
		try {
			const r = await fetch('/api/v2/bloom/places', { cache: 'no-store' });
			if (!r.ok) throw Error('Export unavailable');
			const v: unknown = await r.json();
			if (!rec(v) || typeof v.count !== 'number' || typeof v.kml !== 'string') throw Error('Export unavailable');
			if (v.count === 0) {
				setNotice('Nessun luogo valido da esportare.');
				return;
			}
			const url = URL.createObjectURL(new Blob([v.kml], { type: 'application/vnd.google-earth.kml+xml' })),
				a = document.createElement('a');
			a.href = url;
			a.download = 'bloom-luoghi.kml';
			document.body.appendChild(a);
			a.click();
			a.remove();
			setTimeout(() => URL.revokeObjectURL(url), 1000);
			setNotice(`${v.count} luoghi esportati.`);
		} catch {
			setNotice('Esportazione luoghi non disponibile.');
		} finally {
			setExporting(false);
		}
	}
	return (
		<Panel title="Strumenti Bloom">
			<Button
				aria-expanded={open}
				disabled={disabled || m.saving || !!m.pending || exporting}
				onClick={() => {
					setOpen(!open);
					setConfirmed(null);
				}}
			>
				Strumenti
			</Button>
			{open && (
				<div className="nutrition-stack">
					<Button disabled={disabled || exporting} onClick={() => void exportPlaces()}>
						Esporta luoghi KML
					</Button>
					{notice && <p role="status">{notice}</p>}
					<p className="muted">Il file contiene coordinate e titoli di note attive. Nessun servizio esterno viene contattato.</p>
					{q.loading && <p role="status">Controllo archivio.</p>}
					{q.error && (
						<>
							<p role="alert">{q.error}</p>
							<Button onClick={q.refresh}>Riprova strumenti</Button>
						</>
					)}
					{q.data && (
						<>
							<p>
								Cestino: {q.data.trash.length} · Archivio: {q.data.archive.length}
							</p>
							<label className="checkbox-row">
								<input type="checkbox" checked={include} disabled={blocked || !!confirmed} onChange={(e) => setInclude(e.target.checked)} />
								Includi anche archivio nella cancellazione
							</label>
							{confirmed ? (
								<div role="group" aria-label="Conferma eliminazione definitiva">
									<p>
										<strong>
											Eliminazione definitiva di {confirmed.length} note{include ? ' dal cestino e archivio' : ' dal cestino'}.
										</strong>{' '}
										I file locali iPhone non sono presenti nel web.
									</p>
									<ul>
										{confirmed.map((i) => (
											<li key={i.id}>{i.title || 'Senza titolo'}</li>
										))}
									</ul>
									{stale && <p role="alert">Le note sono cambiate. Annulla e verifica.</p>}
									<Button
										variant="primary"
										disabled={blocked || stale}
										onClick={async () => {
											if (
												await m.run({
													requestId: crypto.randomUUID(),
													includeArchive: include,
													items: confirmed.map((i) => ({ id: i.id, expectedToken: i.token })),
												})
											)
												setConfirmed(null);
										}}
									>
										Conferma eliminazione definitiva
									</Button>
									<Button disabled={m.saving || !!m.pending} onClick={() => setConfirmed(null)}>
										Annulla
									</Button>
								</div>
							) : (
								<Button disabled={blocked || !current.length} onClick={() => setConfirmed(current)}>
									Verifica eliminazione di {current.length} note
								</Button>
							)}
						</>
					)}
					{m.notice && <p role="status">{m.notice}</p>}
					{m.pending && (
						<Button
							disabled={m.saving}
							onClick={() =>
								void m.run().then((ok) => {
									if (ok) setConfirmed(null);
								})
							}
						>
							Riprova eliminazione
						</Button>
					)}
				</div>
			)}
		</Panel>
	);
}
