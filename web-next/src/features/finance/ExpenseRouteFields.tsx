import { PrivateMoneyInput } from '../../ui/FinancePrivacyToggle';
import { usePrivateMoney } from '../../core/finance-privacy';

import { Button } from '../../ui/primitives';
import type { ExpenseQuote, RoutingPlan } from './routing-api';
export type RoutingChoice = 'auto' | 'ordinary' | 'savings' | 'recovery' | 'plan';
export interface BillDraft {
	enabled: boolean;
	start: string;
	end: string;
	savings: string;
	budgetMonths: string;
}
export function ExpenseRouteFields({
	choice,
	onChoice,
	quote,
	loading,
	error,
	refresh,
	planId,
	onPlan,
	selected,
	bill,
	onBill,
	planRecovery,
	onPlanRecovery,
	disabled,
}: {
	choice: RoutingChoice;
	onChoice: (v: RoutingChoice) => void;
	quote: ExpenseQuote | null;
	loading: boolean;
	error: string;
	refresh: () => void;
	planId: string;
	onPlan: (id: string) => void;
	selected: RoutingPlan | undefined;
	bill: BillDraft;
	onBill: (b: BillDraft) => void;
	planRecovery: boolean;
	onPlanRecovery: (b: boolean) => void;
	disabled: boolean;
}) {
	const money = usePrivateMoney();
	const utility = quote?.utilityCategory || bill.enabled;
	return (
		<div className="expense-routing">
			<label htmlFor="movement-treatment">Destinazione</label>
			<select id="movement-treatment" value={choice} disabled={disabled} onChange={(e) => onChoice(e.target.value as RoutingChoice)}>
				<option value="ordinary">Budget ordinario</option>
				{!bill.enabled && (
					<>
						<option value="savings">Risparmi</option>
						<option value="recovery">Recupero su più mesi</option>
					</>
				)}
				{quote?.plans.length !== 0 && (quote?.plans.length || choice === 'plan') ? <option value="plan">Piano o fondo</option> : null}
			</select>
			{loading && <p role="status">Verifica destinazioni.</p>}
			{error && (
				<>
					<p role="alert">Destinazioni non disponibili.</p>
					<Button type="button" onClick={refresh}>
						Riprova destinazioni
					</Button>
				</>
			)}
			{choice === 'plan' && (
				<>
					<label htmlFor="expense-plan">Piano</label>
					<select id="expense-plan" value={selected?.id ?? planId} onChange={(e) => onPlan(e.target.value)} disabled={disabled || loading}>
						<option value="">Seleziona piano</option>
						{quote?.plans.map((p) => (
							<option key={p.id} value={p.id}>
								{p.name}
							</option>
						))}
					</select>
					{selected && (
						<p className="muted">
							Disponibile {money(selected.availableCents)} · dal fondo {money(selected.fromFundCents)} · residuo{' '}
							{money(selected.fromSavingsCents)}
						</p>
					)}
					{selected && selected.fromSavingsCents > 0 && !bill.enabled && (
						<label className="check">
							<input type="checkbox" checked={planRecovery} onChange={(e) => onPlanRecovery(e.target.checked)} disabled={disabled} />
							Ripartisci una parte del residuo sul budget
						</label>
					)}
				</>
			)}
			{utility && (
				<>
					<label className="check">
						<input
							type="checkbox"
							checked={bill.enabled}
							onChange={(e) => onBill({ ...bill, enabled: e.target.checked })}
							disabled={disabled}
						/>
						Bolletta con periodo di competenza
					</label>
					{bill.enabled && (
						<>
							<div className="filter-grid">
								<label>
									Competenza dal mese
									<input
										type="month"
										value={bill.start}
										onChange={(e) => onBill({ ...bill, start: e.target.value })}
										required
										disabled={disabled}
									/>
								</label>
								<label>
									Competenza al mese
									<input
										type="month"
										value={bill.end}
										onChange={(e) => onBill({ ...bill, end: e.target.value })}
										required
										disabled={disabled}
									/>
								</label>
							</div>
							<label>
								Parte dai risparmi
								<PrivateMoneyInput
									inputMode="decimal"
									value={bill.savings}
									onChange={(e) => onBill({ ...bill, savings: e.target.value })}
									disabled={disabled}
								/>
							</label>
							<label>
								Mesi di budget (AAAA-MM, separati da virgola)
								<input value={bill.budgetMonths} onChange={(e) => onBill({ ...bill, budgetMonths: e.target.value })} disabled={disabled} />
							</label>
							<p className="muted">La competenza alimenta le analisi. Il residuo va dal mese corrente in avanti.</p>
						</>
					)}
				</>
			)}
		</div>
	);
}
