import { PrivateMoneyInput } from '../../ui/FinancePrivacyToggle';
import { usePrivateMoney } from '../../core/finance-privacy';
import { useId, useState } from 'react';
import { currentMonth, parseMoney } from '../../core/format';
import type { PlanView, Plan, Kind, PlanCommand, Payment } from './plans-api';
import { Panel, Button } from '../../ui/primitives';
export type PlanEditing =
	| { mode: 'create' }
	| { mode: 'rename' | 'edit' | 'pay' | 'stop' | 'fund_end'; plan: Plan }
	| { mode: 'delete_payment'; plan: Plan; payment: Payment };
export const kinds: Record<Kind, string> = {
	fund: 'Fondo',
	fixed: 'Ricorrente fisso',
	estimated: 'Ricorrente stimato',
	goal: 'Obiettivo',
	advance: 'Anticipo',
	recovery: 'Recupero',
};
const nextMonth = (month: string) => {
	const [y, n] = month.split('-').map(Number);
	return new Date(Date.UTC(y!, n!, 1)).toISOString().slice(0, 7);
};
function dayNow() {
	const p = new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Rome', year: 'numeric', month: '2-digit', day: '2-digit' }).formatToParts(
		new Date(),
	);
	return ['year', 'month', 'day'].map((k) => p.find((x) => x.type === k)?.value).join('-');
}
export type PlanEditorView = Pick<PlanView, 'month' | 'catalog' | 'payments'>;
export function availablePlanCategories(view: Pick<PlanView, 'catalog'>) {
	return view.catalog.categories.filter(
		(c) => c.kind === 'expense' && !c.archived && view.catalog.groups.some((g) => g.id === c.groupId && !g.archived),
	);
}
export function PlanEditor({
	editor,
	view,
	disabled,
	submitDisabled = false,
	freshSaveDisabled = false,
	catalogChanged = false,
	onConfirmCatalog,
	onSave,
	onCancel,
}: {
	editor: PlanEditing;
	view: PlanEditorView;
	disabled: boolean;
	submitDisabled?: boolean;
	freshSaveDisabled?: boolean;
	catalogChanged?: boolean;
	onConfirmCatalog?: (categoryId: string) => void;
	onSave: (c: PlanCommand) => void;
	onCancel: () => void;
}) {
	const money = usePrivateMoney();
	const amountErrorId = useId(),
		nameErrorId = useId(),
		savingsErrorId = useId();
	const plan = editor.mode === 'create' ? null : editor.plan,
		[kind, setKind] = useState<Kind>('fund'),
		[name, setName] = useState(plan?.name ?? ''),
		[nameTouched, setNameTouched] = useState(false),
		[amountTouched, setAmountTouched] = useState(false),
		[amount, setAmount] = useState(editor.mode === 'edit' ? (plan!.amountCents / 100).toFixed(2) : ''),
		[category, setCategory] = useState(() => availablePlanCategories(view)[0]?.id ?? ''),
		[start, setStart] = useState(editor.mode === 'edit' ? nextMonth(currentMonth()) : currentMonth()),
		[end, setEnd] = useState(plan?.endMonth ?? nextMonth(currentMonth())),
		[hasEnd, setHasEnd] = useState(!!plan?.endMonth),
		[interval, setInterval] = useState(1),
		[beneficiary, setBeneficiary] = useState(currentMonth),
		[date, setDate] = useState(view.month === currentMonth() ? dayNow() : view.month + '-01'),
		[months, setMonths] = useState(1),
		[bill, setBill] = useState(false),
		[billStart, setBillStart] = useState(view.month),
		[billEnd, setBillEnd] = useState(view.month),
		[savings, setSavings] = useState(''),
		[budgetMonths, setBudgetMonths] = useState(currentMonth);
	const availableCategories = availablePlanCategories(view),
		chosen = availableCategories.some((c) => c.id === category) ? category : '',
		cents = parseMoney(amount),
		validAmount = cents !== null || (editor.mode === 'edit' && amount === '0'),
		amountError =
			amountTouched && !validAmount
				? editor.mode === 'edit'
					? 'Inserisci 0 (senza decimali) oppure un importo da 0,01 a 1.000.000 € con al massimo due decimali.'
					: 'Inserisci un importo da 0,01 a 1.000.000 € con al massimo due decimali.'
				: null,
		nameError = nameTouched && !name.trim() ? 'Inserisci il nome del piano.' : null,
		// Empty savings means no contribution; only explicit, valid decimal zero
		// may also mean zero. Never silently turn malformed money into zero.
		savingsCents = !savings.trim() || /^0+(?:[.,]0{1,2})?$/.test(savings.trim()) ? 0 : parseMoney(savings),
		savingsError = bill && savingsCents === null ? 'Inserisci 0 o un importo valido con al massimo due decimali.' : null,
		available =
			editor.mode === 'pay' && plan
				? Math.max(
						0,
						plan.fundCents -
							view.payments
								.filter((p) => p.planId === plan.id && p.status === 'pending' && p.date.slice(0, 7) <= view.month)
								.reduce((n, p) => n + p.amountCents, 0),
					)
				: 0,
		finite = ['goal', 'advance', 'recovery'].includes(kind);
	function submit() {
		if (disabled || submitDisabled || freshSaveDisabled || catalogChanged) return;
		if (editor.mode === 'create' || editor.mode === 'rename') setNameTouched(true);
		if (editor.mode === 'create' || editor.mode === 'edit' || editor.mode === 'pay') setAmountTouched(true);
		switch (editor.mode) {
			case 'create':
				if (cents && chosen && name.trim())
					onSave({
						type: 'create',
						kind,
						name,
						categoryId: chosen,
						amountCents: cents,
						startMonth: start,
						intervalMonths: interval,
						...(finite || (kind === 'fund' && hasEnd) ? { endMonth: end } : {}),
						...(kind === 'advance' ? { beneficiaryMonth: beneficiary } : {}),
						...(kind === 'recovery' ? { paymentDate: date } : {}),
					});
				break;
			case 'rename':
				if (plan && name.trim()) onSave({ type: 'rename', planId: plan.id, name });
				break;
			case 'fund_end':
				if (plan && (!hasEnd || (end >= currentMonth() && end >= plan.startMonth)))
					onSave({ type: 'fund_end', planId: plan.id, endMonth: hasEnd ? end : null });
				break;
			case 'edit':
				if (plan && (cents || amount === '0'))
					onSave({
						type: 'edit',
						planId: plan.id,
						amountCents: cents ?? 0,
						fromMonth: start,
						...(plan.kind === 'goal' ? { endMonth: end } : {}),
					});
				break;
			case 'pay':
				if (plan && cents && date.slice(0, 7) === view.month && (!bill || savingsCents !== null))
					onSave({
						type: 'pay',
						planId: plan.id,
						amountCents: cents,
						date,
						cycleMonth: date.slice(0, 7),
						competenceMonths: months,
						expectedAvailableCents: available,
						...(bill
							? {
									competenceStartMonth: billStart,
									competenceEndMonth: billEnd,
									utilitySavingsCents: savingsCents ?? 0,
									billBudgetMonths: budgetMonths
										.split(',')
										.map((s) => s.trim())
										.filter(Boolean),
								}
							: {}),
					});
				break;
			case 'stop':
				if (plan) onSave({ type: 'stop', planId: plan.id });
				break;
			case 'delete_payment':
				onSave({ type: 'delete_payment', planId: editor.plan.id, paymentId: editor.payment.id });
				break;
		}
	}
	const action =
		editor.mode === 'fund_end'
			? 'Salva fine fondo'
			: editor.mode === 'create'
				? 'Crea piano'
				: editor.mode === 'rename'
					? 'Salva nome piano'
					: editor.mode === 'edit'
						? 'Salva quota'
						: editor.mode === 'pay'
							? 'Conferma pagamento'
							: editor.mode === 'stop'
								? 'Conferma interruzione'
								: 'Conferma eliminazione pagamento';
	const title =
		editor.mode === 'fund_end'
			? 'Fine del fondo'
			: editor.mode === 'create'
				? 'Nuovo piano'
				: editor.mode === 'pay'
					? `Pagamento · ${plan?.name}`
					: editor.mode === 'delete_payment'
						? 'Elimina pagamento'
						: editor.mode === 'stop'
							? 'Interrompi piano'
							: `Modifica · ${plan?.name}`;
	return (
		<Panel title={title}>
			<form
				onSubmit={(e) => {
					e.preventDefault();
					submit();
				}}
			>
				{(editor.mode === 'create' || editor.mode === 'rename') && (
					<label>
						Nome piano
						<input
							aria-label="Nome piano"
							aria-invalid={nameError ? true : undefined}
							aria-describedby={nameError ? nameErrorId : undefined}
							value={name}
							onChange={(e) => {
								setNameTouched(true);
								setName(e.target.value);
							}}
							onInvalid={() => setNameTouched(true)}
							required
							disabled={disabled}
						/>
						{nameError && <small id={nameErrorId}>{nameError}</small>}
					</label>
				)}
				{editor.mode === 'create' && (
					<div className="filter-grid">
						<div>
							<label htmlFor="plan-kind">Tipo piano</label>
							<select id="plan-kind" value={kind} onChange={(e) => setKind(e.target.value as Kind)} disabled={disabled}>
								{Object.entries(kinds).map(([k, label]) => (
									<option key={k} value={k}>
										{label}
									</option>
								))}
							</select>
						</div>
						<div>
							<label htmlFor="plan-category">Categoria piano</label>
							<select id="plan-category" value={category} onChange={(e) => setCategory(e.target.value)} disabled={disabled}>
								{!chosen && (
									<option value={category} disabled>
										{category ? 'Categoria non disponibile' : 'Scegli categoria'}
									</option>
								)}
								{availableCategories.map((c) => (
									<option key={c.id} value={c.id}>
										{c.name}
									</option>
								))}
							</select>
							{!disabled && !chosen && category && <p role="status">Categoria non più disponibile. Scegline una.</p>}
							{catalogChanged && (
								<>
									<p role="status">Categorie aggiornate altrove. Verifica la categoria scelta prima di salvare.</p>
									<Button type="button" disabled={disabled || !chosen || !onConfirmCatalog} onClick={() => onConfirmCatalog?.(chosen)}>
										Conferma categorie aggiornate
									</Button>
								</>
							)}
						</div>
					</div>
				)}
				{['create', 'edit', 'pay'].includes(editor.mode) && (
					<label>
						{editor.mode === 'pay' ? 'Importo pagamento' : 'Importo piano'}
						<PrivateMoneyInput
							inputMode="decimal"
							aria-label={editor.mode === 'pay' ? 'Importo pagamento' : 'Importo piano'}
							aria-invalid={amountError ? true : undefined}
							aria-describedby={amountError ? amountErrorId : undefined}
							value={amount}
							onChange={(e) => {
								setAmountTouched(true);
								setAmount(e.target.value);
							}}
							onInvalid={() => setAmountTouched(true)}
							required
							disabled={disabled}
						/>
						{amountError && <small id={amountErrorId}>{amountError}</small>}
					</label>
				)}
				{(editor.mode === 'create' || editor.mode === 'edit') && (
					<div className="filter-grid">
						<label>
							Da mese
							<input type="month" value={start} onChange={(e) => setStart(e.target.value)} required disabled={disabled} />
						</label>
						{((editor.mode === 'create' && finite) || (editor.mode === 'edit' && plan?.kind === 'goal')) && (
							<label>
								Fino a mese
								<input type="month" value={end} onChange={(e) => setEnd(e.target.value)} required disabled={disabled} />
							</label>
						)}
						{editor.mode === 'create' && kind === 'fixed' && (
							<label>
								Periodicità (mesi)
								<input
									type="number"
									min="1"
									max="12"
									value={interval}
									onChange={(e) => setInterval(Number(e.target.value))}
									disabled={disabled}
								/>
							</label>
						)}
						{editor.mode === 'create' && kind === 'advance' && (
							<label>
								Mese beneficiario
								<input type="month" value={beneficiary} onChange={(e) => setBeneficiary(e.target.value)} required disabled={disabled} />
							</label>
						)}
						{editor.mode === 'create' && kind === 'recovery' && (
							<label>
								Data pagamento
								<input type="date" value={date} onChange={(e) => setDate(e.target.value)} required disabled={disabled} />
							</label>
						)}
					</div>
				)}
				{editor.mode === 'pay' && (
					<>
						{submitDisabled ? <p>Disponibilit� da verificare. Riapri il piano.</p> : <p>Disponibile nel fondo: {money(available)}</p>}
						<div className="filter-grid">
							<label>
								Data pagamento
								<input type="date" value={date} onChange={(e) => setDate(e.target.value)} required disabled={disabled} />
							</label>
							<label>
								Mesi coperti
								<input
									type="number"
									value={months}
									min="1"
									max="12"
									onChange={(e) => setMonths(Number(e.target.value))}
									disabled={disabled}
								/>
							</label>
						</div>
						{plan?.utilityCostFund && (
							<label className="check">
								<input type="checkbox" checked={bill} onChange={(e) => setBill(e.target.checked)} disabled={disabled} />
								Bolletta con periodo di competenza
							</label>
						)}
						{bill && (
							<>
								<div className="filter-grid">
									<label>
										Competenza dal
										<input type="month" value={billStart} onChange={(e) => setBillStart(e.target.value)} disabled={disabled} />
									</label>
									<label>
										Competenza al
										<input type="month" value={billEnd} onChange={(e) => setBillEnd(e.target.value)} disabled={disabled} />
									</label>
								</div>
								<label>
									Parte dai risparmi
									<PrivateMoneyInput
										aria-label="Parte dai risparmi"
										aria-invalid={savingsError ? true : undefined}
										aria-describedby={savingsError ? savingsErrorId : undefined}
										inputMode="decimal"
										value={savings}
										onChange={(e) => setSavings(e.target.value)}
										disabled={disabled}
									/>
									{savingsError && <small id={savingsErrorId}>{savingsError}</small>}
								</label>
								<label>
									Mesi dal budget, separati da virgola
									<input value={budgetMonths} onChange={(e) => setBudgetMonths(e.target.value)} disabled={disabled} />
								</label>
							</>
						)}
						{date.slice(0, 7) !== view.month && <p role="alert">Seleziona il mese del pagamento per avere la disponibilità corretta.</p>}
					</>
				)}
				{(editor.mode === 'fund_end' || (editor.mode === 'create' && kind === 'fund')) && (
					<>
						<label className="check">
							<input type="checkbox" checked={hasEnd} onChange={(e) => setHasEnd(e.target.checked)} disabled={disabled} />
							Con una fine
						</label>
						{hasEnd && (
							<label>
								Ultimo mese
								<input
									type="month"
									min={editor.mode === 'create' ? start : currentMonth()}
									value={end}
									onChange={(e) => setEnd(e.target.value)}
									required
									disabled={disabled}
								/>
							</label>
						)}
						<p className="muted">I mesi passati restano invariati.</p>
					</>
				)}
				{editor.mode === 'stop' && <p>Le quote dei mesi successivi saranno interrotte. Lo storico resta disponibile.</p>}
				{editor.mode === 'delete_payment' && (
					<p>Eliminare il pagamento di {money(editor.payment.amountCents)} e il relativo movimento? Il saldo verrà ricalcolato.</p>
				)}
				<div className="actions">
					<Button
						type="submit"
						variant="primary"
						disabled={
							disabled ||
							submitDisabled ||
							freshSaveDisabled ||
							catalogChanged ||
							!!amountError ||
							!!nameError ||
							!!savingsError ||
							(editor.mode === 'create' && !chosen) ||
							(editor.mode === 'pay' && date.slice(0, 7) !== view.month)
						}
					>
						{action}
					</Button>
					<Button type="button" disabled={disabled} onClick={onCancel}>
						Annulla
					</Button>
				</div>
			</form>
		</Panel>
	);
}
