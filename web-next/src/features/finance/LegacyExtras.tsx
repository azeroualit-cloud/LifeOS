import { usePrivateMoney } from '../../core/finance-privacy';
import { useState } from 'react';
import { useQuery } from '../../core/useQuery';
import { useCommandMutation } from '../../core/useCommandMutation';
import { postJSON } from '../../core/transport';
import { Button, Panel } from '../../ui/primitives';

type Extra = {
	sourceRow: number;
	name: string;
	status: string;
	cycleStatus: string | null;
	amountCents: number | null;
	endMonth: string | null;
	editable: boolean;
	notAdopted: number;
	token: string;
};
type View = { rows: Extra[]; clientScope: string };
type Change = { requestId: string; sourceRow: number; expectedToken: string; next: string };
const rec = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v);
const view = (v: unknown): v is View =>
	rec(v) &&
	typeof v.clientScope === 'string' &&
	Array.isArray(v.rows) &&
	v.rows.every(
		(r) =>
			rec(r) &&
			Number.isSafeInteger(r.sourceRow) &&
			typeof r.name === 'string' &&
			typeof r.status === 'string' &&
			typeof r.token === 'string' &&
			typeof r.editable === 'boolean',
	);
const receipt = (v: unknown): v is { status: string } => rec(v) && ['applied', 'stale', 'request_conflict'].includes(String(v.status));
const mutate = (c: Change, scope: string) => postJSON('/api/v2/finance/legacy-extras', c, receipt, scope);
export function LegacyExtras() {
	const money = usePrivateMoney();
	const [open, setOpen] = useState(false),
		[editing, setEditing] = useState<Extra | null>(null),
		[next, setNext] = useState('');
	const q = useQuery('/api/v2/finance/legacy-extras', view, open),
		m = useCommandMutation(mutate, q.refresh, q.data?.clientScope ?? null, 'legacy-extras');
	const stale = editing && !q.data?.rows.some((r) => r.sourceRow === editing.sourceRow && r.token === editing.token && r.editable),
		blocked = q.loading || !!q.error || !m.ready || m.saving || !!m.pending;
	return (
		<Panel title="Straordinarie storiche">
			<Button disabled={m.saving || !!m.pending} aria-expanded={open} onClick={() => setOpen(!open)}>
				Gestisci stati storici
			</Button>
			{open && (
				<div className="nutrition-stack">
					<p className="muted">
						Le voci adottate si gestiscono nei piani canonici. Stato Pagato o Anticipato richiede un pagamento collegato.
					</p>
					{q.loading && <p role="status">Caricamento.</p>}
					{q.error && <p role="alert">{q.error}</p>}
					{q.data?.rows.length === 0 && <p>Nessuna voce storica.</p>}
					{q.data?.rows.map((r) => (
						<div key={r.sourceRow} className="category-row">
							<div>
								<strong>{r.name}</strong>
								<p>
									{r.status}
									{r.cycleStatus !== r.status && ` · ciclo: ${r.cycleStatus ?? 'mancante'}`}
								</p>
								{r.amountCents !== null && (
									<small>
										{money(r.amountCents)} · {r.endMonth}
									</small>
								)}
							</div>
							<Button
								disabled={blocked || !r.editable || !!editing}
								onClick={() => {
									setEditing(r);
									setNext(r.status);
								}}
							>
								Modifica stato
							</Button>
						</div>
					))}
					{editing && (
						<div role="group" aria-label="Conferma stato storico">
							<p>{editing.name}</p>
							<label>
								Nuovo stato storico
								<select
									aria-label="Nuovo stato storico"
									value={next}
									onChange={(e) => setNext(e.target.value)}
									disabled={blocked || !!stale}
								>
									{['Previsto', 'Programmato', 'Annullato'].map((s) => (
										<option key={s}>{s}</option>
									))}
								</select>
							</label>
							{stale && <p role="alert">Voce modificata altrove. Annulla e verifica.</p>}
							<div className="actions">
								<Button
									variant="primary"
									disabled={blocked || !!stale || next === editing.status}
									onClick={async () => {
										if (await m.run({ requestId: crypto.randomUUID(), sourceRow: editing.sourceRow, expectedToken: editing.token, next }))
											setEditing(null);
									}}
								>
									Conferma stato storico
								</Button>
								<Button disabled={m.saving || !!m.pending} onClick={() => setEditing(null)}>
									Annulla
								</Button>
							</div>
						</div>
					)}
					{m.notice && (
						<p role="status" data-state-tone={m.noticeTone}>
							{m.notice}
						</p>
					)}
					{m.pending && (
						<Button
							disabled={m.saving || q.loading}
							onClick={() =>
								void m.run().then((ok) => {
									if (ok) setEditing(null);
								})
							}
						>
							Riprova stato storico
						</Button>
					)}
					<Button disabled={q.loading || m.saving} onClick={q.refresh}>
						Aggiorna stati
					</Button>
				</div>
			)}
		</Panel>
	);
}
