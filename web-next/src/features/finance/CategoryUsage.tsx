import { ReadFeedback } from '../../ui/ReadFeedback';
import { useState } from 'react';
import { useQuery } from '../../core/useQuery';
import { Button, Panel } from '../../ui/primitives';
interface UsageRow {
	categoryId: string | null;
	shown: string;
	raw: string;
	type: string;
	n: number;
	first: string;
	last: string;
}
interface Usage {
	rows: UsageRow[];
	from: string;
	catalogRevision: number;
}
const record = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v);
const isUsage = (v: unknown): v is Usage =>
	record(v) &&
	typeof v.from === 'string' &&
	Number.isSafeInteger(v.catalogRevision) &&
	Array.isArray(v.rows) &&
	v.rows.every(
		(r) =>
			record(r) &&
			(r.categoryId === null || typeof r.categoryId === 'string') &&
			typeof r.shown === 'string' &&
			typeof r.raw === 'string' &&
			typeof r.type === 'string' &&
			Number.isSafeInteger(r.n) &&
			typeof r.first === 'string' &&
			typeof r.last === 'string',
	);
export function CategoryUsage() {
	const [open, setOpen] = useState(false),
		[query, setQuery] = useState(''),
		[onlyUnknown, setOnlyUnknown] = useState(false),
		[limit, setLimit] = useState(50);
	const q = useQuery('/api/v2/finance/catalog/usage', isUsage, open);
	const rows =
		q.data?.rows.filter(
			(r) =>
				(!onlyUnknown || r.categoryId === null) &&
				[r.shown, r.raw, r.type].join(' ').toLocaleLowerCase('it').includes(query.toLocaleLowerCase('it').trim()),
		) ?? [];
	return (
		<Panel title="Storico categorie">
			<Button aria-expanded={open} onClick={() => setOpen(!open)}>
				Utilizzo storico
			</Button>
			{open && (
				<div className="nutrition-stack">
					<ReadFeedback
						loadingText={q.loading ? 'Lettura storico.' : undefined}
						errorText={q.error}
						retryLabel="Riprova storico"
						onRetry={q.refresh}
					/>
					{q.data && (
						<>
							<p className="muted">Movimenti dal {q.data.from} · label originale preservata, nessuna riclassificazione automatica.</p>
							<div className="actions field-action-row">
								<label>
									Cerca categoria storica
									<input
										type="search"
										value={query}
										onChange={(e) => {
											setQuery(e.target.value);
											setLimit(50);
										}}
									/>
								</label>
								<Button
									aria-pressed={onlyUnknown}
									variant={onlyUnknown ? 'primary' : 'secondary'}
									onClick={() => {
										setOnlyUnknown(!onlyUnknown);
										setLimit(50);
									}}
								>
									Solo non riconciliate
								</Button>
								<Button onClick={q.refresh}>Aggiorna utilizzo</Button>
							</div>
							{rows.length === 0 && <p>Nessun utilizzo corrispondente.</p>}
							{rows.slice(0, limit).map((r, i) => (
								<div className="category-row" key={r.categoryId + '|' + r.raw + '|' + r.type + '|' + i}>
									<div>
										<strong>{r.shown}</strong>
										<p className="muted">{r.raw === r.shown ? r.type : [r.raw || 'Senza etichetta', r.type].filter(Boolean).join(' · ')}</p>
										<small>
											{r.first} – {r.last}
										</small>
									</div>
									<strong className="number">
										{r.n} {r.n === 1 ? 'voce' : 'voci'}
									</strong>
								</div>
							))}
							{rows.length > limit && <Button onClick={() => setLimit((n) => n + 50)}>Mostra altri ({rows.length - limit})</Button>}
							<a href="#movements">Apri Movimenti per correggere classificazioni</a>
						</>
					)}
				</div>
			)}
		</Panel>
	);
}
