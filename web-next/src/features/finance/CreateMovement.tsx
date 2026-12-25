import { PrivateMoneyInput } from '../../ui/FinancePrivacyToggle';
import { useCategorySuggestion } from './suggestion-api';
import { useExpenseQuote } from './routing-api';
import { ExpenseRouteFields, type RoutingChoice, type BillDraft } from './ExpenseRouteFields';
import { parseMoney, todayRome } from '../../core/format';
import { civilDay } from '../../core/dto';
import { useId, useState } from 'react';
import type { Summary } from './report-types';
import type { CreateCommand, TransactionType } from './create-api';
import { Button, Panel } from '../../ui/primitives';
const kinds: Record<TransactionType, string[]> = {
	Spesa: ['expense'],
	Entrata: ['income'],
	Rimborso: ['expense', 'income'],
	Trasferimento: ['transfer'],
};
export function CreateMovement({
	scope,
	authorized,
	catalog,
	revision,
	disabled,
	submitDisabled,
	onSave,
	onCancel,
}: {
	scope: string;
	authorized: boolean;
	catalog: Summary;
	revision: number;
	disabled: boolean;
	submitDisabled: boolean;
	onSave: (command: CreateCommand) => void;
	onCancel: () => void;
}) {
	const amountErrorId = useId(),
		dateErrorId = useId();
	const [type, setType] = useState<TransactionType>('Spesa'),
		[name, setName] = useState(''),
		[amount, setAmount] = useState(''),
		[amountTouched, setAmountTouched] = useState(false),
		[date, setDate] = useState(todayRome),
		[category, setCategory] = useState(''),
		[categoryTouched, setCategoryTouched] = useState(false),
		[note, setNote] = useState(''),
		[treatment, setTreatment] = useState<RoutingChoice>('ordinary'),
		[months, setMonths] = useState(1),
		[recovery, setRecovery] = useState(''),
		[recoveryAmount, setRecoveryAmount] = useState(''),
		[snapshot, setSnapshot] = useState(false),
		[planId, setPlanId] = useState(''),
		[planRecovery, setPlanRecovery] = useState(false),
		[bill, setBill] = useState<BillDraft>({
			enabled: false,
			start: todayRome().slice(0, 7),
			end: todayRome().slice(0, 7),
			savings: '',
			budgetMonths: '',
		});
	const suggested = useCategorySuggestion(name, authorized && type === 'Spesa' && !categoryTouched, revision, scope);
	const available = catalog.categories.filter(
			(c) => !c.archived && kinds[type].includes(c.kind) && catalog.groups.some((g) => g.id === c.groupId && !g.archived),
		),
		chosen = available.some((c) => c.id === category)
			? category
			: !categoryTouched && suggested && available.some((c) => c.id === suggested.id)
				? suggested.id
				: available.length === 1
					? (available[0]?.id ?? '')
					: '',
		cents = parseMoney(amount),
		recoverCents = recoveryAmount ? parseMoney(recoveryAmount) : null;
	const maxDate = todayRome(),
		amountError = amountTouched && cents === null ? 'Inserisci un importo da 0,01 a 1.000.000 € con al massimo due decimali.' : null,
		dateError = !civilDay(date) ? 'Seleziona una data valida.' : date > maxDate ? 'La data non può essere successiva a oggi.' : null;
	const quote = useExpenseQuote(
		authorized && type === 'Spesa' && !!chosen,
		chosen,
		date,
		cents,
		bill.enabled ? { start: bill.start, end: bill.end } : null,
		scope,
	);
	const selectedPlan = quote.data?.plans.find((p) => p.id === planId) ?? (quote.data?.plans.length === 1 ? quote.data.plans[0] : undefined);
	const split = treatment === 'recovery' || (treatment === 'plan' && planRecovery && !bill.enabled);
	const savingCents = bill.savings.trim() == '' || Number(bill.savings.replace(',', '.')) === 0 ? 0 : parseMoney(bill.savings);
	const recoveryMonths = recovery
		.split(',')
		.map((s) => s.trim())
		.filter(Boolean);
	const invalid =
		!name.trim() ||
		!!dateError ||
		!chosen ||
		!cents ||
		(split && (!recoveryMonths.length || (recoveryAmount.length > 0 && recoverCents === null))) ||
		(type === 'Spesa' &&
			(quote.loading ||
				!quote.data ||
				quote.data.catalogRevision !== revision ||
				(treatment === 'plan' && !selectedPlan) ||
				(bill.enabled &&
					(savingCents === null ||
						savingCents > (treatment === 'plan' ? (selectedPlan?.fromSavingsCents ?? 0) : (cents ?? 0)) ||
						!bill.start ||
						!bill.end ||
						bill.start > bill.end))));
	function submit() {
		if (disabled || submitDisabled || invalid || !cents || date > todayRome()) return;
		onSave({
			requestId: crypto.randomUUID(),
			expectedRevision: revision,
			type,
			account: type === 'Trasferimento' ? 'Revolut' : 'Trade Republic',
			...(type === 'Trasferimento' ? { counterpart: 'Trade Republic' } : {}),
			name,
			date,
			amountCents: cents,
			categoryId: chosen,
			months,
			note,
			includedInSnapshot: snapshot,
			budgetTreatment: split ? 'recovery' : treatment === 'plan' ? 'ordinary' : treatment,
			...(type === 'Spesa'
				? {
						expenseRoutingVersion: 1 as const,
						expenseDestination:
							treatment === 'plan' ? ('plan' as const) : treatment === 'savings' ? ('savings' as const) : ('ordinary' as const),
						...(treatment === 'plan' && selectedPlan
							? { planId: selectedPlan.id, expectedAvailableCents: selectedPlan.availableCents }
							: {}),
						...(bill.enabled
							? {
									competenceStartMonth: bill.start,
									competenceEndMonth: bill.end,
									utilitySavingsCents: savingCents ?? 0,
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
					}
				: {}),
			...(split ? { recoveryMonths, ...(recoverCents ? { recoveryAmountCents: recoverCents } : {}) } : {}),
		});
	}
	return (
		<Panel title="Nuovo movimento">
			<form
				onSubmit={(e) => {
					e.preventDefault();
					submit();
				}}
			>
				<div className="filter-grid">
					<div>
						<label htmlFor="movement-type">Tipo</label>
						<select
							id="movement-type"
							value={type}
							disabled={disabled}
							onChange={(e) => {
								const t = e.target.value as TransactionType;
								setType(t);
								setCategory('');
								setCategoryTouched(false);
								setTreatment(t === 'Spesa' ? 'ordinary' : 'auto');
								setSnapshot(false);
								setPlanId('');
								setPlanRecovery(false);
								setBill((x) => ({ ...x, enabled: false }));
							}}
						>
							{Object.keys(kinds).map((k) => (
								<option key={k} value={k}>
									{k}
								</option>
							))}
						</select>
					</div>
					<label>
						Descrizione
						<input value={name} onChange={(e) => setName(e.target.value)} disabled={disabled} maxLength={120} required />
					</label>
					<label>
						Importo
						<PrivateMoneyInput
							aria-label="Importo"
							aria-invalid={amountError ? true : undefined}
							aria-describedby={amountError ? amountErrorId : undefined}
							inputMode="decimal"
							value={amount}
							onChange={(e) => {
								setAmountTouched(true);
								setAmount(e.target.value);
							}}
							disabled={disabled}
							required
						/>
						{amountError && <small id={amountErrorId}>{amountError}</small>}
					</label>
					<label>
						Data movimento
						<input
							aria-label="Data movimento"
							aria-invalid={dateError ? true : undefined}
							aria-describedby={dateError ? dateErrorId : undefined}
							type="date"
							value={date}
							max={maxDate}
							onChange={(e) => setDate(e.target.value)}
							disabled={disabled}
							required
						/>
						{dateError && <small id={dateErrorId}>{dateError}</small>}
					</label>
					<div>
						<label htmlFor="create-category">Categoria movimento</label>
						<select
							id="create-category"
							value={chosen}
							disabled={disabled}
							onChange={(e) => {
								setCategory(e.target.value);
								setCategoryTouched(true);
								setPlanId('');
								setPlanRecovery(false);
								setBill((x) => ({ ...x, enabled: false }));
								if (type === 'Spesa') setTreatment('ordinary');
							}}
						>
							<option value="">{available.length === 0 ? 'Nessuna categoria disponibile' : 'Scegli categoria'}</option>
							{available.map((c) => (
								<option key={c.id} value={c.id}>
									{c.name}
								</option>
							))}
						</select>
						{!categoryTouched && suggested?.id === chosen && <small className="muted">Suggerita dalle tue regole</small>}
					</div>
				</div>
				<p className="muted">Conto: {type === 'Trasferimento' ? 'Revolut → Trade Republic' : 'Trade Republic'}</p>
				<label>
					Note
					<input value={note} onChange={(e) => setNote(e.target.value)} maxLength={200} disabled={disabled} />
				</label>
				{type === 'Spesa' && (
					<ExpenseRouteFields
						choice={treatment}
						onChoice={(v) => {
							setTreatment(v);
							setPlanRecovery(false);
							if (v === 'savings' || v === 'recovery') setBill((x) => ({ ...x, enabled: false }));
						}}
						quote={quote.data}
						loading={quote.loading}
						error={quote.error}
						refresh={quote.refresh}
						planId={planId}
						onPlan={setPlanId}
						selected={selectedPlan}
						bill={bill}
						onBill={(b) => {
							setBill(b);
							if (b.enabled) {
								if (treatment === 'savings' || treatment === 'recovery') setTreatment('ordinary');
								setPlanRecovery(false);
							}
						}}
						planRecovery={planRecovery}
						onPlanRecovery={setPlanRecovery}
						disabled={disabled}
					/>
				)}
				{type === 'Rimborso' && (
					<>
						<label htmlFor="movement-treatment">Destinazione</label>
						<select
							id="movement-treatment"
							value={treatment}
							disabled={disabled}
							onChange={(e) => setTreatment(e.target.value as CreateCommand['budgetTreatment'])}
						>
							<option value="auto">Automatica</option>
							<option value="ordinary">Budget ordinario</option>
							<option value="savings">Risparmi</option>
						</select>
					</>
				)}
				{type === 'Spesa' && !bill.enabled && (
					<label>
						Mesi di competenza
						<input type="number" min="1" max="12" value={months} onChange={(e) => setMonths(Number(e.target.value))} disabled={disabled} />
					</label>
				)}
				{split && (
					<>
						<label>
							Mesi di recupero (AAAA-MM, separati da virgola)
							<input value={recovery} onChange={(e) => setRecovery(e.target.value)} disabled={disabled} />
						</label>
						<label>
							Importo da recuperare (facoltativo)
							<PrivateMoneyInput
								value={recoveryAmount}
								onChange={(e) => setRecoveryAmount(e.target.value)}
								disabled={disabled}
								inputMode="decimal"
							/>
						</label>
					</>
				)}
				{type !== 'Trasferimento' && (
					<label className="check">
						<input type="checkbox" checked={snapshot} onChange={(e) => setSnapshot(e.target.checked)} disabled={disabled} />
						Già incluso nel saldo rilevato
					</label>
				)}
				<div className="actions">
					<Button type="submit" variant="primary" disabled={disabled || submitDisabled || invalid}>
						Registra movimento
					</Button>
					<Button type="button" disabled={disabled} onClick={onCancel}>
						Annulla
					</Button>
				</div>
			</form>
		</Panel>
	);
}
