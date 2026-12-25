import { useState } from 'react';
import { useQuery } from '../../core/useQuery';
import { Button, Panel } from '../../ui/primitives';
import { movementCsv } from './movement-csv';
type Table = { name: string; label: string; rows: number };
type Status = { tables: Table[]; lastMovement: string | null; exportKind: string };
const rec = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v);
const decode = (v: unknown): v is Status =>
	rec(v) &&
	v.exportKind === 'selected-data-snapshot' &&
	(v.lastMovement === null || typeof v.lastMovement === 'string') &&
	Array.isArray(v.tables) &&
	v.tables.every(
		(t) =>
			rec(t) &&
			typeof t.name === 'string' &&
			typeof t.label === 'string' &&
			typeof t.rows === 'number' &&
			Number.isSafeInteger(t.rows) &&
			t.rows >= 0,
	);
export function AdminData() {
	const [open, setOpen] = useState(false),
		[selected, setSelected] = useState(''),
		[downloading, setDownloading] = useState(false),
		[notice, setNotice] = useState('');
	const q = useQuery('/api/v2/admin/status', decode, open),
		table = q.data?.tables.find((t) => t.name === selected);
	async function download(format: 'json' | 'csv' = 'json') {
		if (!table || downloading || (format === 'csv' && table.name !== 'movements')) return;
		setDownloading(true);
		setNotice('');
		try {
			const response = await fetch('/api/v2/admin/export?' + new URLSearchParams({ table: table.name }), { cache: 'no-store' });
			if (!response.ok) throw Error('Export unavailable');
			const data: unknown = await response.json();
			if (
				!rec(data) ||
				data.table !== table.name ||
				data.complete !== true ||
				data.kind !== 'selected-data-snapshot' ||
				!Array.isArray(data.rows) ||
				typeof data.snapshotToken !== 'string'
			)
				throw Error('Invalid export');
			const url = URL.createObjectURL(
				new Blob([format === 'csv' ? movementCsv(data.rows) : JSON.stringify(data, null, 2)], {
					type: format === 'csv' ? 'text/csv;charset=utf-8' : 'application/json',
				}),
			);
			const a = document.createElement('a');
			a.href = url;
			a.download = 'LifeOS-' + table.name + '.' + format;
			document.body.appendChild(a);
			a.click();
			a.remove();
			setTimeout(() => URL.revokeObjectURL(url), 1000);
			setNotice(`${data.rows.length} righe esportate.`);
		} catch {
			setNotice('Esportazione non disponibile. Se la tabella è troppo grande, usa una procedura di backup del database.');
		} finally {
			setDownloading(false);
		}
	}
	return (
		<Panel title="Dati e archivio">
			<Button aria-expanded={open} disabled={downloading} onClick={() => setOpen(!open)}>
				Stato ed esportazione dati
			</Button>
			{open && (
				<div className="nutrition-stack">
					<p className="muted">
						Esportazione privata della tabella selezionata: non è un backup integrale del database. Nessuna credenziale o ricevuta interna.
					</p>
					{q.loading && <p role="status">Lettura archivio.</p>}
					{q.error && <p role="alert">{q.error}</p>}
					{q.data && (
						<>
							<p>Ultimo movimento: {q.data.lastMovement ?? 'Non disponibile'}</p>
							<label>
								Tabella da esportare
								<select
									aria-label="Tabella da esportare"
									value={selected}
									disabled={q.loading || downloading}
									onChange={(e) => {
										setSelected(e.target.value);
										setNotice('');
									}}
								>
									<option value="">Scegli dati</option>
									{q.data.tables.map((t) => (
										<option key={t.name} value={t.name}>
											{t.label} ({t.rows})
										</option>
									))}
								</select>
							</label>
							{table && (
								<p className="muted">
									{table.rows} righe al momento dell'ultimo controllo. Il file contiene lo snapshot rilevato al download.
								</p>
							)}
							<Button variant="primary" disabled={!table || q.loading || downloading} onClick={() => void download()}>
								Scarica JSON
							</Button>
							{table?.name === 'movements' && (
								<Button disabled={q.loading || downloading} onClick={() => void download('csv')}>
									Scarica CSV movimenti
								</Button>
							)}
							<details>
								<summary>Conteggi delle tabelle</summary>
								<ul className="trend-list">
									{q.data.tables.map((t) => (
										<li key={t.name}>
											<span>{t.label}</span>
											<strong className="number">{t.rows}</strong>
										</li>
									))}
								</ul>
							</details>
						</>
					)}
					{notice && <p role="status">{notice}</p>}
					<Button disabled={downloading || q.loading} onClick={q.refresh}>
						Aggiorna archivio
					</Button>
				</div>
			)}
		</Panel>
	);
}
