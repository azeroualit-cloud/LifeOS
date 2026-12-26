import { ReadFeedback } from '../../ui/ReadFeedback';
import { PrivateMoneyInput } from '../../ui/FinancePrivacyToggle';
import { usePrivateMoney } from '../../core/finance-privacy';
import { useState } from 'react';
import { useQuery } from '../../core/useQuery';
import { useCommandMutation } from '../../core/useCommandMutation';
import { postJSON } from '../../core/transport';
import { Button, Panel } from '../../ui/primitives';
import { parseMoney, monthLabel } from '../../core/format';
interface Category {
	id: string;
	name: string;
	archived: boolean;
	editable: boolean;
	retireOnly: boolean;
	utility: boolean;
	baseCents: number | null;
	currentCents: number | null;
	changes: { month: string; cents: number }[];
}
interface Settings {
	profileRevision: number;
	catalogRevision: number;
	currentMonth: string;
	profileVerified: boolean;
	categories: Category[];
	clientScope: string;
}
interface Command {
	requestId: string;
	expectedRevision: number;
	catalogRevision: number;
	categoryId: string;
	fromMonth: string;
	estimateCents: number;
}
const record = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v);
const cents = (v: unknown) => v === null || (typeof v === 'number' && Number.isSafeInteger(v) && v >= 0);
const isSettings = (v: unknown): v is Settings =>
	record(v) &&
	typeof v.clientScope === 'string' &&
	Number.isSafeInteger(v.profileRevision) &&
	Number.isSafeInteger(v.catalogRevision) &&
	typeof v.currentMonth === 'string' &&
	typeof v.profileVerified === 'boolean' &&
	Array.isArray(v.categories) &&
	v.categories.every(
		(c) =>
			record(c) &&
			typeof c.id === 'string' &&
			typeof c.name === 'string' &&
			typeof c.editable === 'boolean' &&
			typeof c.retireOnly === 'boolean' &&
			cents(c.currentCents) &&
			cents(c.baseCents) &&
			Array.isArray(c.changes) &&
			c.changes.every((x) => record(x) && typeof x.month === 'string' && cents(x.cents)),
	);
const endpoint = '/api/v2/finance/budget-settings';
const receipt = (v: unknown): v is { status: string } => record(v) && ['applied', 'stale', 'conflict'].includes(String(v.status));
const mutate = (c: Command, scope: string) => postJSON(endpoint, c, receipt, scope);
export function BudgetSettings({ onChanged }: { onChanged: () => void }) {
	const money = usePrivateMoney();
	const [open, setOpen] = useState(false),
		[draft, setDraft] = useState<{
			categoryId: string;
			amount: string;
			fromMonth: string;
			profileRevision: number;
			catalogRevision: number;
		} | null>(null);
	const q = useQuery(endpoint, isSettings);
	const mutation = useCommandMutation(
		mutate,
		() => {
			q.refresh();
			onChanged();
		},
		q.data?.clientScope ?? null,
		'budget-settings',
	);
	const stale =
		!!draft && !!q.data && (draft.profileRevision !== q.data.profileRevision || draft.catalogRevision !== q.data.catalogRevision);
	const block = q.loading || !!q.error || !q.data || !mutation.ready || mutation.saving || !!mutation.pending;
	const parsed = draft?.amount.trim().match(/^0(?:[.,]0{1,2})?$/) ? 0 : parseMoney(draft?.amount ?? '');
	function select(id: string) {
		const c = q.data?.categories.find((c) => c.id === id);
		if (!q.data || !c) return;
		setDraft({
			categoryId: id,
			amount: c.retireOnly ? '0' : c.currentCents === null ? '' : String(c.currentCents / 100),
			fromMonth: q.data.currentMonth,
			profileRevision: q.data.profileRevision,
			catalogRevision: q.data.catalogRevision,
		});
	}
	async function save() {
		if (mutation.pending) {
			if (await mutation.run()) setDraft(null);
			return;
		}
		if (!draft || stale || block || parsed === null || parsed > 100000 || (chosen?.retireOnly && parsed !== 0)) return;
		if (
			await mutation.run({
				requestId: crypto.randomUUID(),
				expectedRevision: draft.profileRevision,
				catalogRevision: draft.catalogRevision,
				categoryId: draft.categoryId,
				fromMonth: draft.fromMonth,
				estimateCents: parsed,
			})
		)
			setDraft(null);
	}
	const chosen = q.data?.categories.find((c) => c.id === draft?.categoryId);
	return (
		<Panel title="Stime">
			<Button aria-expanded={open} onClick={() => setOpen(!open)} disabled={mutation.saving}>
				Stime ricorrenti
			</Button>
			{open && (
				<div className="nutrition-stack">
					<p className="muted">
						Imposta una stima per una categoria dal mese scelto. Lo storico non cambia; per le utenze i consumi osservati possono aggiornare
						la previsione.
					</p>
					<ReadFeedback
						loadingText={q.loading ? 'Aggiornamento stime.' : undefined}
						errorText={q.error}
						retryLabel="Riprova"
						onRetry={q.refresh}
					/>
					{mutation.notice && (
						<p role="status" data-state-tone={mutation.noticeTone}>
							{mutation.notice}
						</p>
					)}
					{mutation.pending && (
						<Button disabled={mutation.saving || q.loading} onClick={() => void save()}>
							Riprova stima
						</Button>
					)}
					{q.data && (
						<>
							<label>
								Categoria stima
								<select
									aria-label="Categoria stima"
									value={draft?.categoryId ?? ''}
									onChange={(e) => select(e.target.value)}
									disabled={block || stale}
								>
									<option value="">Seleziona</option>
									{q.data.categories
										.filter((c) => c.editable)
										.map((c) => (
											<option value={c.id} key={c.id}>
												{c.name}
												{c.currentCents !== null ? ' · ' + money(c.currentCents) : ''}
											</option>
										))}
								</select>
							</label>
							{draft && (
								<>
									<label>
										Importo stima
										<PrivateMoneyInput
											inputMode="decimal"
											value={draft.amount}
											onChange={(e) => setDraft((d) => (d ? { ...d, amount: e.target.value } : d))}
											disabled={block || stale}
										/>
									</label>
									<label>
										Dal mese
										<input
											type="month"
											min={q.data.currentMonth}
											value={draft.fromMonth}
											onChange={(e) => setDraft((d) => (d ? { ...d, fromMonth: e.target.value } : d))}
											disabled={block || stale}
										/>
									</label>
									{chosen?.retireOnly && (
										<p className="muted">Categoria archiviata: puoi azzerare la stima futura senza modificare lo storico.</p>
									)}
									{chosen?.utility && <p className="muted">Stima di fallback; non sostituisce le bollette registrate.</p>}
									{chosen?.changes.map((c) => (
										<p className="muted" key={c.month}>
											{monthLabel(c.month)}: {money(c.cents)}
										</p>
									))}
									{stale && <p role="alert">Il profilo è cambiato altrove. Scarta e rileggi prima di salvare.</p>}
									<div className="actions">
										<Button disabled={mutation.saving || !!mutation.pending} onClick={() => setDraft(null)}>
											Annulla stima
										</Button>
										<Button
											variant="primary"
											disabled={
												block ||
												stale ||
												parsed === null ||
												parsed > 100000 ||
												(chosen?.retireOnly && parsed !== 0) ||
												!draft.fromMonth ||
												draft.fromMonth < q.data.currentMonth
											}
											onClick={() => void save()}
										>
											Salva stima
										</Button>
									</div>
								</>
							)}
						</>
					)}
				</div>
			)}
		</Panel>
	);
}
