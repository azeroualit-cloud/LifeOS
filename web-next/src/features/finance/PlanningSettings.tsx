import { ReadFeedback } from '../../ui/ReadFeedback';
import { PrivateMoneyInput } from '../../ui/FinancePrivacyToggle';
import { usePrivateMoney } from '../../core/finance-privacy';
import { useState } from 'react';
import { useQuery } from '../../core/useQuery';
import { useVersionedMutation } from '../../core/useVersionedMutation';
import { postJSON } from '../../core/transport';
import { Button, Panel } from '../../ui/primitives';
import { parseMoney } from '../../core/format';
interface Plan {
	goalCents: number | null;
	monthlySavingCents: number | null;
	savingsTargetCents: number | null;
	balanceCents: number | null;
	projectionCents: number | null;
	monthsRemaining: number;
	token: string;
	clientScope: string;
}
type Values = Pick<Plan, 'goalCents' | 'monthlySavingCents' | 'savingsTargetCents'>;
const rec = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v);
const cents = (v: unknown) => v === null || Number.isSafeInteger(v);
const isPlan = (v: unknown): v is Plan =>
	rec(v) &&
	typeof v.token === 'string' &&
	typeof v.clientScope === 'string' &&
	['goalCents', 'monthlySavingCents', 'savingsTargetCents', 'balanceCents', 'projectionCents'].every((k) => cents(v[k])) &&
	Number.isSafeInteger(v.monthsRemaining);
const endpoint = '/api/v2/finance/planning-settings';
const receipt = (v: unknown): v is { status: string } => rec(v) && ['applied', 'stale'].includes(String(v.status));
const mutate = (token: string, values: Values, scope: string) => postJSON(endpoint, { expectedToken: token, ...values }, receipt, scope);
const asInput = (v: number | null) => (v === null ? '' : String(v / 100));
const parse = (s: string) => (s.trim() === '' ? null : /^0(?:[.,]0{1,2})?$/.test(s.trim()) ? 0 : parseMoney(s));
export function PlanningSettings() {
	const money = usePrivateMoney();
	const [open, setOpen] = useState(false),
		[draft, setDraft] = useState<{ goal: string; saving: string; target: string; token: string } | null>(null);
	const q = useQuery(endpoint, isPlan, open);
	const m = useVersionedMutation(mutate, q.refresh, q.data?.clientScope ?? null);
	const form =
		draft ??
		(q.data
			? {
					goal: asInput(q.data.goalCents),
					saving: asInput(q.data.monthlySavingCents),
					target: asInput(q.data.savingsTargetCents),
					token: q.data.token,
				}
			: null);
	const blocked = q.loading || !!q.error || m.saving || m.uncertain || !form,
		stale = !!draft && !!q.data && draft.token !== q.data.token;
	const values: Values = {
		goalCents: parse(form?.goal ?? ''),
		monthlySavingCents: parse(form?.saving ?? ''),
		savingsTargetCents: parse(form?.target ?? ''),
	};
	const valid =
		!!form &&
		(!form.goal.trim() || values.goalCents !== null) &&
		values.monthlySavingCents !== null &&
		(!form.target.trim() || (values.savingsTargetCents !== null && values.savingsTargetCents > 0));
	const set = (key: 'goal' | 'saving' | 'target', value: string) => {
		if (form) setDraft({ ...form, [key]: value });
	};
	async function save() {
		if (!form || !valid || stale) return;
		if (await m.run(form.token, values)) setDraft(null);
	}
	return (
		<Panel title="Pianificazione">
			<Button aria-expanded={open} onClick={() => setOpen(!open)} disabled={m.saving || m.uncertain}>
				Obiettivi risparmio
			</Button>
			{open && (
				<div className="nutrition-stack">
					<ReadFeedback
						loadingText={q.loading ? 'Aggiornamento obiettivi.' : undefined}
						errorText={q.error}
						retryLabel="Riprova"
						onRetry={q.refresh}
					/>
					{q.data && (
						<p className="muted">
							Proiezione di fine anno sui {q.data.monthsRemaining} mesi rimanenti:{' '}
							{q.data.projectionCents === null ? 'non disponibile senza saldo o risparmio impostato' : money(q.data.projectionCents)}
						</p>
					)}
					{form && (
						<>
							<label>
								Obiettivo annuale
								<PrivateMoneyInput
									inputMode="decimal"
									value={form.goal}
									onChange={(e) => set('goal', e.target.value)}
									disabled={blocked || stale}
								/>
							</label>
							<label>
								Risparmio mensile
								<PrivateMoneyInput
									inputMode="decimal"
									value={form.saving}
									onChange={(e) => set('saving', e.target.value)}
									disabled={blocked || stale}
								/>
							</label>
							<label>
								Obiettivo risparmio
								<PrivateMoneyInput
									inputMode="decimal"
									value={form.target}
									onChange={(e) => set('target', e.target.value)}
									disabled={blocked || stale}
								/>
							</label>
						</>
					)}
					{stale && <p role="alert">Obiettivi cambiati altrove. Scarta la bozza prima di salvare.</p>}
					{m.notice && <p role="status" data-state-tone={m.noticeTone}>{m.notice}</p>}
					{m.uncertain ? (
						<Button
							onClick={() =>
								void m.run().then((ok) => {
									if (ok) setDraft(null);
								})
							}
							disabled={m.saving}
						>
							Riprova obiettivi
						</Button>
					) : (
						<div className="actions">
							{draft && (
								<Button onClick={() => setDraft(null)} disabled={m.saving}>
									Annulla
								</Button>
							)}
							<Button variant="primary" disabled={blocked || stale || !draft || !valid} onClick={() => void save()}>
								Salva obiettivi risparmio
							</Button>
						</div>
					)}
				</div>
			)}
		</Panel>
	);
}
