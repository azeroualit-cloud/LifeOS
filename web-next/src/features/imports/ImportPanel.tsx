import { useLayoutEffect, useRef, useState } from 'react';
import { Button, Panel } from '../../ui/primitives';
type Kind = 'foods' | 'bloom';
type Row = Record<string, unknown>;
type Chunk = { payload: unknown; count: number };
type Prepared = { chunks: Chunk[]; total: number; collections: number; attachments: number };
const record = (v: unknown): v is Row => !!v && typeof v === 'object' && !Array.isArray(v);
const bytes = (v: unknown) => new TextEncoder().encode(JSON.stringify(v)).length;
function parse(text: string) {
	const s = text
		.trim()
		.replace(/^```(?:json)?\s*/i, '')
		.replace(/\s*```$/, '');
	try {
		return JSON.parse(s) as unknown;
	} catch {
		const starts = [s.indexOf('['), s.indexOf('{')].filter((n) => n >= 0);
		if (!starts.length) throw Error('JSON non trovato');
		return JSON.parse(s.slice(Math.min(...starts), Math.max(s.lastIndexOf(']'), s.lastIndexOf('}')) + 1)) as unknown;
	}
}
const binary = new Set(['data', 'fileData', 'imageData', 'thumbnailData', 'binary', 'base64', 'fileBytes']);
function prepare(kind: Kind, text: string): Prepared {
	if (text.length > 20_000_000) throw Error('File troppo grande');
	const raw = parse(text);
	let rows: unknown,
		collections: unknown[] = [],
		attachments = 0;
	if (kind === 'foods') rows = Array.isArray(raw) ? raw : record(raw) ? (raw.foods ?? raw.items ?? (raw.name ? [raw] : null)) : null;
	else {
		if (!record(raw) || !Array.isArray(raw.items) || (raw.collections !== undefined && !Array.isArray(raw.collections)))
			throw Error('Copia Bloom non valida');
		rows = raw.items;
		collections = (raw.collections as unknown[] | undefined) ?? [];
	}
	if (!Array.isArray(rows) || !rows.every(record) || !collections.every(record) || (!rows.length && !collections.length))
		throw Error('Nessun elemento valido');
	if (kind === 'bloom')
		rows = rows.map((r: Row) => {
			const clean = Object.fromEntries(Object.entries(r).filter(([k]) => !binary.has(k)));
			if (Array.isArray(r.noteFiles)) {
				attachments += r.noteFiles.length;
				clean.noteFiles = r.noteFiles.map((f) => (record(f) ? { name: f.name ?? f.fileName, type: f.type } : {}));
			} else if (r.fileName) attachments++;
			return clean;
		});
	const list = rows as Row[],
		chunks: Chunk[] = [];
	if (collections.length) {
		for (let i = 0; i < collections.length; i += 100) {
			const payload = { collections: collections.slice(i, i + 100), items: [] };
			if (bytes(payload) > 1_000_000) throw Error('Categorie troppo grandi');
			chunks.push({ payload, count: 0 });
		}
	}
	let batch: Row[] = [];
	const payloadFor = (r: Row[]) => (kind === 'foods' ? r : { collections: [], items: r });
	const flush = () => {
		if (batch.length) {
			chunks.push({ payload: payloadFor(batch), count: batch.length });
			batch = [];
		}
	};
	for (const row of list) {
		if (bytes(payloadFor([row])) > 1_000_000) throw Error('Voce troppo grande');
		const trial = [...batch, row];
		if (trial.length > 50 || bytes(payloadFor(trial)) > 1_000_000) flush();
		batch.push(row);
	}
	flush();
	return { chunks, total: list.length, collections: collections.length, attachments };
}
export function ImportPanel({
	kind,
	scope,
	disabled,
	onImported,
	onInvalidSession,
}: {
	kind: Kind;
	scope: string | null;
	disabled: boolean;
	onImported: () => void;
	onInvalidSession?: () => void;
}) {
	const mounted = useRef(true);
	useLayoutEffect(() => {
		mounted.current = true;
		return () => {
			mounted.current = false;
		};
	}, []);
	const [open, setOpen] = useState(false),
		[text, setText] = useState(''),
		[prepared, setPrepared] = useState<Prepared | null>(null),
		[index, setIndex] = useState(0),
		[done, setDone] = useState(0),
		[busy, setBusy] = useState(false),
		[notice, setNotice] = useState('');
	function draft(next: string) {
		setText(next);
		setPrepared(null);
		setIndex(0);
		setDone(0);
		setNotice('');
	}
	function inspect(value = text) {
		try {
			setPrepared(prepare(kind, value));
			setIndex(0);
			setDone(0);
			setNotice('');
		} catch (e) {
			setPrepared(null);
			setNotice(e instanceof Error ? e.message : 'JSON non valido');
		}
	}
	async function run() {
		if (!prepared || !scope || busy) return;
		setBusy(true);
		setNotice('');
		let completed = done;
		try {
			for (let i = index; i < prepared.chunks.length; i++) {
				const chunk = prepared.chunks[i]!,
					response = await fetch(kind === 'foods' ? '/api/v2/nutrition/import' : '/api/v2/bloom/import', {
						method: 'POST',
						headers: { 'content-type': 'application/json', 'x-lifeos-scope': scope },
						body: JSON.stringify(chunk.payload),
						cache: 'no-store',
					});
				if (!mounted.current && kind === 'bloom') return;
				if (response.status === 401 || response.status === 403) onInvalidSession?.();
				if (!response.ok) throw Error(response.status === 409 ? 'Conflitto: dati esistenti non sovrascritti.' : 'Risposta non confermata.');
				const result: unknown = await response.json();
				if (!mounted.current && kind === 'bloom') return;
				if (
					!record(result) ||
					(kind === 'foods'
						? result.imported !== chunk.count
						: typeof result.added !== 'number' ||
							typeof result.skipped !== 'number' ||
							result.updated !== 0 ||
							result.added + result.skipped !== chunk.count ||
							result.rejectedCount !== 0)
				)
					throw Error('Ricevuta importazione non valida');
				completed += chunk.count;
				setDone(completed);
				setIndex(i + 1);
			}
			setNotice(`Importazione verificata: ${completed} elementi.`);
			if (mounted.current || kind !== 'bloom') onImported();
		} catch (e) {
			setNotice(
				`${completed} elementi confermati. ${e instanceof Error ? e.message : 'Importazione sospesa.'} Puoi riprovare lo stesso blocco.`,
			);
			if (mounted.current || kind !== 'bloom') onImported();
		} finally {
			setBusy(false);
		}
	}
	return (
		<Panel title={kind === 'foods' ? 'Importazione alimenti' : 'Importazione Bloom'}>
			<Button
				aria-expanded={open}
				disabled={disabled || busy}
				onClick={() => {
					setOpen(!open);
					if (open) draft('');
				}}
			>
				{kind === 'foods' ? 'Importa JSON alimenti' : "Importa dall'app"}
			</Button>
			{open && (
				<div className="nutrition-stack">
					<p className="muted">
						Aggiunge elementi nuovi o identici, non sovrascrive i dati esistenti. Ogni blocco è atomico; eventuali blocchi confermati
						restano salvati.
					</p>
					{kind === 'bloom' && (
						<p className="muted">Solo testo, link, categorie e metadati degli allegati. I file allegati restano sul dispositivo.</p>
					)}
					<label>
						File JSON
						<input
							type="file"
							accept=".json,application/json"
							disabled={disabled || busy || index > 0}
							onChange={async (e) => {
								const f = e.target.files?.[0];
								if (!f) return;
								if (f.size > 20_000_000) {
									setNotice('File troppo grande');
									return;
								}
								const value = await f.text();
								draft(value);
								inspect(value);
							}}
						/>
					</label>
					{kind === 'foods' && (
						<label>
							Incolla JSON alimenti
							<textarea rows={4} value={text} onChange={(e) => draft(e.target.value)} disabled={disabled || busy || index > 0} />
						</label>
					)}
					{kind === 'foods' && (
						<Button disabled={disabled || busy || index > 0 || !text.trim()} onClick={() => inspect()}>
							Verifica JSON
						</Button>
					)}
					{prepared && (
						<>
							<p>
								{prepared.total} elementi{prepared.collections ? ` · ${prepared.collections} categorie` : ''}
								{prepared.attachments ? ` · ${prepared.attachments} allegati esclusi` : ''}. {done} confermati.
							</p>
							<Button
								variant="primary"
								disabled={disabled || busy || !scope || index === prepared.chunks.length}
								onClick={() => void run()}
							>
								{index ? 'Riprendi importazione' : 'Conferma importazione'}
							</Button>
						</>
					)}
					{notice && <p role="status">{notice}</p>}
				</div>
			)}
		</Panel>
	);
}
