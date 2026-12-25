import { PrivateMoneyInput } from '../../ui/FinancePrivacyToggle';
import { usePrivateMoney } from '../../core/finance-privacy';
import { useState } from 'react';
import { Panel, Button } from '../../ui/primitives';
import { parseMoney } from '../../core/format';
import { ExpenseRouteFields, type RoutingChoice, type BillDraft } from './ExpenseRouteFields';
import { useExpenseQuote } from './routing-api';
import type { Movement } from './report-types';
import type { DestinationCommand } from './destination-api';
export function RoutingEditor({
	scope,
	authorized,
	row,
	revision,
	disabled,
	onSave,
	onCancel,
}: {
	scope: string;
	authorized: boolean;
	row: Movement;
	revision: number;
	disabled: boolean;
	onSave: (c: DestinationCommand) => void;
	onCancel: () => void;
}) {
	const money = usePrivateMoney();
	const info = row.routing,
		amount = Math.abs(row.amountCents),
		[choice, setChoice] = useState<RoutingChoice>(info.destination),
		[planId, setPlanId] = useState(info.planId ?? ''),
		[months, setMonths] = useState(info.competenceMonths),
		[bill, setBill] = useState<BillDraft>({
			enabled: !!info.period,
			start: info.period?.start ?? row.date.slice(0, 7),
			end: info.period?.end ?? row.date.slice(0, 7),
			savings: info.utilitySavingsCents ? (info.utilitySavingsCents / 100).toFixed(2) : '',
			budgetMonths: info.billBudgetMonths.join(','),
		}),
		[planRecovery, setPlanRecovery] = useState(info.destination === 'plan' && info.recovery.length > 0),
		[recoveryMonths, setRecoveryMonths] = useState(info.recovery.map((r) => r.month).join(',')),
		[recoveryAmount, setRecoveryAmount] = useState(
			info.recovery.length ? (info.recovery.reduce((s, r) => s + r.amount_cents, 0) / 100).toFixed(2) : '',
		);
	const q = useExpenseQuote(
			authorized,
			row.categoryId ?? '',
			row.date,
			amount,
			bill.enabled ? { start: bill.start, end: bill.end } : null,
			scope,
			row.row,
		),
		selected = q.data?.plans.find((p) => p.id === planId) ?? (q.data?.plans.length === 1 ? q.data.plans[0] : undefined),
		split = choice === 'recovery' || (choice === 'plan' && planRecovery && !bill.enabled),
		monthList = recoveryMonths
			.split(',')
			.map((s) => s.trim())
			.filter(Boolean),
		savings = bill.savings.trim() === '' || Number(bill.savings.replace(',', '.')) === 0 ? 0 : parseMoney(bill.savings),
		recoveryCents = recoveryAmount ? parseMoney(recoveryAmount) : choice === 'plan' ? (selected?.fromSavingsCents ?? 0) : amount;
	const invalid =
		disabled ||
		q.loading ||
		!q.data ||
		q.data.catalogRevision !== revision ||
		(choice === 'plan' && !selected) ||
		(split && (!monthList.length || !recoveryCents)) ||
		(bill.enabled &&
			(savings === null ||
				savings > (choice === 'plan' ? (selected?.fromSavingsCents ?? 0) : amount) ||
				!bill.start ||
				!bill.end ||
				bill.start > bill.end));
	function save() {
		if (invalid) return;
		onSave({
			requestId: crypto.randomUUID(),
			movementId: row.row,
			expectedRevision: revision,
			expectedToken: row.versionToken,
			expenseDestination: choice === 'plan' ? 'plan' : choice === 'savings' ? 'savings' : 'ordinary',
			competenceMonths: months,
			budgetTreatment: split ? 'recovery' : choice === 'savings' ? 'savings' : 'ordinary',
			...(choice === 'plan' && selected ? { planId: selected.id, expectedAvailableCents: selected.availableCents } : {}),
			...(split ? { recoveryMonths: monthList, recoveryAmountCents: recoveryCents! } : {}),
			...(bill.enabled
				? {
						competenceStartMonth: bill.start,
						competenceEndMonth: bill.end,
						utilitySavingsCents: savings ?? 0,
						...(bill.budgetMonths.trim()
							? {
									billBudgetMonths: bill.budgetMonths
										.split(',')
										.map((s) => s.trim())
										.filter(Boolean),
								}
							: {}),
					}
				: {}),
		});
	}
	return (
		<Panel title="Cambia destinazione">
			<p className="muted">
				{row.description} · {money(amount)}. Il movimento bancario resta uno solo.
			</p>
			<form
				onSubmit={(e) => {
					e.preventDefault();
					save();
				}}
			>
				<ExpenseRouteFields
					choice={choice}
					onChoice={(v) => {
						setChoice(v);
						setPlanRecovery(false);
						if (v === 'savings' || v === 'recovery') setBill((x) => ({ ...x, enabled: false }));
					}}
					quote={q.data}
					loading={q.loading}
					error={q.error}
					refresh={q.refresh}
					planId={planId}
					onPlan={setPlanId}
					selected={selected}
					bill={bill}
					onBill={(b) => {
						setBill(b);
						if (b.enabled && ['savings', 'recovery'].includes(choice)) setChoice('ordinary');
					}}
					planRecovery={planRecovery}
					onPlanRecovery={setPlanRecovery}
					disabled={disabled}
				/>
				{!bill.enabled && (
					<label>
						Mesi di competenza
						<input type="number" min="1" max="12" value={months} onChange={(e) => setMonths(Number(e.target.value))} disabled={disabled} />
					</label>
				)}
				{split && (
					<>
						<label>
							Mesi di recupero
							<input value={recoveryMonths} onChange={(e) => setRecoveryMonths(e.target.value)} disabled={disabled} />
						</label>
						<label>
							Importo recupero
							<PrivateMoneyInput
								inputMode="decimal"
								value={recoveryAmount}
								onChange={(e) => setRecoveryAmount(e.target.value)}
								disabled={disabled}
							/>
						</label>
					</>
				)}
				<div className="actions">
					<Button type="submit" variant="primary" disabled={invalid}>
						Conferma destinazione
					</Button>
					<Button type="button" onClick={onCancel} disabled={disabled}>
						Annulla
					</Button>
				</div>
			</form>
		</Panel>
	);
}
