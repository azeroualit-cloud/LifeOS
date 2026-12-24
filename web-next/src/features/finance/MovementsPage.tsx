import { useEffect, useState } from 'react';
import { currentMonth, monthBounds, money } from '../../core/format';
import { useQuery } from '../../core/useQuery';
import { useCommandMutation } from '../../core/useCommandMutation';
import { isMovementPage } from './report-types';
import { CategorySelect } from './CategorySelect';
import { classify } from './classification-api';
import { Button, Panel } from '../../ui/primitives';
const kindByType: Record<string, string> = {
	Spesa: 'expense',
	Entrata: 'income',
	Rimborso: 'income',
	Trasferimento: 'transfer',
	Investimento: 'other',
	'Da verificare': 'other',
};
export default function MovementsPage() {
	const [month, setMonth] = useState(currentMonth),
		[category, setCategory] = useState(''),
		[cursors, setCursors] = useState<string[]>([]),
		[editing, setEditing] = useState<number | null>(null),
		[newCategory, setNewCategory] = useState('');
	const p = new URLSearchParams({ ...monthBounds(month), limit: '50' });
	if (category) p.set('categoryId', category);
	const cursor = cursors.at(-1);
	if (cursor) p.set('cursor', cursor);
	const { data, loading, error, refresh } = useQuery('/api/v2/finance/movements?' + p, isMovementPage);
	const [summary, setSummary] = useState(data?.catalog);
	useEffect(() => {
		if (data) setSummary(data.catalog);
	}, [data]);
	const { pending, saving, notice, run } = useCommandMutation(classify, refresh),
		blocked = saving || !!pending || loading;
	const row = data?.rows.find((r) => r.row === editing);
	async function submit() {
		if (!data || !row || !newCategory) return;
		if (
			await run({
				requestId: crypto.randomUUID(),
				row: row.row,
				expectedRevision: data.revision,
				expectedToken: row.versionToken,
				categoryId: newCategory,
			})
		)
			setEditing(null);
	}
	function changeMonth(value: string) {
		if (value) {
			setMonth(value);
			setCursors([]);
			setEditing(null);
		}
	}
	return (
		<main className="page">
			<header className="page-header">
				<div>
					<p className="eyebrow">Finanza</p>
					<h1>Movimenti</h1>
				</div>
				<Button onClick={refresh} disabled={loading || saving}>
					Aggiorna
				</Button>
			</header>
			<Panel title="Filtri">
				<div className="filter-grid">
					<label>
						Mese
						<input type="month" value={month} disabled={saving || !!pending} onChange={(e) => changeMonth(e.target.value)} />
					</label>
					{summary && (
						<div>
							{saving || pending ? (
								<p className="muted">Filtro bloccato durante il salvataggio.</p>
							) : (
								<CategorySelect
									catalog={summary}
									value={category}
									onChange={(v) => {
										setCategory(v);
										setCursors([]);
										setEditing(null);
									}}
								/>
							)}
						</div>
					)}
				</div>
			</Panel>
			{loading && <p role="status">Caricamento…</p>}
			{error && <p role="alert">{error}</p>}
			{notice && <p role="status">{notice}</p>}
			{pending && (
				<Button
					disabled={saving || loading}
					onClick={async () => {
						if (await run()) setEditing(null);
					}}
				>
					Riprova
				</Button>
			)}
			{row && data && (
				<Panel title="Cambia categoria">
					<form
						onSubmit={(e) => {
							e.preventDefault();
							void submit();
						}}
					>
						<label htmlFor="new-movement-category">Nuova categoria</label>
						<select id="new-movement-category" value={newCategory} disabled={blocked} onChange={(e) => setNewCategory(e.target.value)}>
							<option value="">Seleziona</option>
							{data.catalog.categories
								.filter(
									(c) =>
										!c.archived && c.kind === kindByType[row.type] && data.catalog.groups.some((g) => g.id === c.groupId && !g.archived),
								)
								.map((c) => (
									<option key={c.id} value={c.id}>
										{c.name}
									</option>
								))}
						</select>
						<div className="actions">
							<Button type="submit" variant="primary" disabled={blocked || !newCategory}>
								Salva categoria
							</Button>
							<Button type="button" disabled={blocked} onClick={() => setEditing(null)}>
								Annulla
							</Button>
						</div>
					</form>
				</Panel>
			)}
			{data && (
				<Panel title="Registro">
					{data.rows.length === 0 ? (
						<p className="muted">Nessun movimento registrato nel periodo.</p>
					) : (
						<ul className="movement-list">
							{data.rows.map((r) => (
								<li key={r.row}>
									<div>
										<strong>{r.description || r.merchant || r.categoryName || 'Movimento'}</strong>
										<p className="muted">
											{r.date} · {r.account}
										</p>
										<p>
											{r.categoryId ? r.categoryName : 'Non classificato'}
											{r.historicalCategory && r.categoryName !== r.historicalCategory && <small> · Storico: {r.historicalCategory}</small>}
										</p>
										<Button
											disabled={blocked || !kindByType[r.type]}
											onClick={() => {
												setEditing(r.row);
												setNewCategory(r.categoryId ?? '');
											}}
										>
											Cambia categoria
										</Button>
									</div>
									<span className="number">{money(r.amountCents)}</span>
								</li>
							))}
						</ul>
					)}
					<div className="actions">
						<Button
							disabled={!cursors.length || blocked}
							onClick={() => {
								setCursors((c) => c.slice(0, -1));
								setEditing(null);
							}}
						>
							Precedente
						</Button>
						<Button
							disabled={!data.nextCursor || blocked}
							onClick={() => {
								if (data.nextCursor) setCursors((c) => [...c, data.nextCursor!]);
								setEditing(null);
							}}
						>
							Successivo
						</Button>
					</div>
				</Panel>
			)}
		</main>
	);
}
