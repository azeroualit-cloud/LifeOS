import { createTransaction } from '../finance-ledger/application/create.mjs';
import { saveOrdinaryBill } from './ordinary-bill.mjs';
import { recordLegacyTransaction } from '../finance-ledger/application/legacy-record.mjs';
import { planSnapshot } from '../finance-plans/infrastructure/state.mjs';
import { canonicalPlanState } from '../finance-budget/application/legacy-plan-adapter.mjs';
import { normalizePay } from '../finance-plans/domain/payment.mjs';
import { payPlan } from '../finance-plans/application/pay.mjs';
import { expenseTerms, requestKey, resolveCategory, routeSignature, validateText, recovery, categoryByID } from './contract.mjs';
import { available, eligiblePlans } from './quote.mjs';
import { readReceipt } from './status.mjs';
function accepted(r, signature) {
	if (r?.status === 'applied' && r.signature === signature) return true;
	throw Error('Expense request already used or cancelled');
}
export async function saveRoutedExpense(db, principal, scope, input, today, canonical = false) {
	const id = requestKey(input?.requestId);
	validateText(input);
	const terms = expenseTerms(input, today),
		signature = await routeSignature(input),
		snap = await planSnapshot(db, principal, scope),
		prior = await readReceipt(db, principal, id);
	if (prior) return accepted(prior, signature);
	const stableNative = !canonical && input.type === 'Spesa' && (input.categoryId != null || input.expectedRevision != null);
	const stable = canonical || stableNative ? categoryByID(snap, input.categoryId) : null;
	if (stableNative && (input.expectedRevision !== snap.catalogRevision || resolveCategory(snap, input.category).id !== stable.id))
		throw Error('Stale or mismatched category revision');
	if (canonical && (input.type !== 'Spesa' || input.expectedRevision !== snap.catalogRevision)) throw Error('Stale catalog revision');
	if (snap.state.commands?.[id] || snap.state.payments?.[id] || snap.state.expenseRoutingCommands?.[id])
		throw Error('Legacy expense already started; reconcile before retry');
	const explicit = input.expenseRoutingVersion === 1,
		expense = input.type === 'Spesa';
	if (explicit && (!expense || input.account !== 'Trade Republic' || !['ordinary', 'savings', 'plan'].includes(input.expenseDestination)))
		throw Error('Invalid expense destination');
	const destination = explicit
		? input.expenseDestination
		: expense
			? input.budgetTreatment === 'savings'
				? 'savings'
				: 'ordinary'
			: 'direct';
	const routeWrite = { signature, destination };
	if (destination === 'plan') {
		const category = stable ?? resolveCategory(snap, input.category),
			state = canonicalPlanState(snap.state, snap.catalog, snap.aliases),
			plan = eligiblePlans(state, category.id, terms, snap.utilityIds).find((p) => p.id === input.planId);
		if (!plan) throw Error('Invalid plan for category');
		const expected = input.expectedAvailableCents,
			funds = available(state, plan, terms.date.slice(0, 7));
		if (!Number.isSafeInteger(expected) || expected < 0 || expected !== funds) throw Error('Stale plan quote');
		const split =
			input.budgetTreatment === 'recovery'
				? recovery(
						canonical
							? {
									...input,
									recoveryAmount:
										input.recoveryAmountCents == null ? Math.max(0, terms.amount - funds) / 100 : input.recoveryAmountCents / 100,
								}
							: input,
						Math.max(0, terms.amount - funds),
					)
				: null;
		const raw = {
			type: 'pay',
			planId: plan.id,
			amountCents: terms.amount,
			date: terms.date,
			cycleMonth: terms.date.slice(0, 7),
			competenceMonths: terms.months,
			expectedAvailableCents: expected,
			originalName: input.name,
			originalNote: input.note ?? '',
			originalIncludedInSnapshot: input.includedInSnapshot === true,
			...(terms.period
				? {
						competenceStartMonth: terms.period.start,
						competenceEndMonth: terms.period.end,
						utilitySavingsCents: input.utilitySavingsCents ?? 0,
						billBudgetMonths: input.billBudgetMonths ?? [
							today.slice(0, 7) > terms.date.slice(0, 7) ? today.slice(0, 7) : terms.date.slice(0, 7),
						],
					}
				: {}),
			...(split ? { recoveryMonths: split.months, recoveryAmountCents: split.amountCents } : {}),
		};
		const command = normalizePay(raw),
			req = { requestId: id, expectedRevision: snap.revision, catalogRevision: snap.catalogRevision, command: raw };
		await payPlan(db, principal, snap, req, command, 'legacy-v2:' + signature, today, routeWrite);
	} else if (terms.period) {
		if (destination !== 'ordinary' || !explicit) throw Error('Invalid utility destination');
		await saveOrdinaryBill(db, principal, snap, input, terms, today, routeWrite, stable);
	} else {
		if (input.planId) throw Error('Invalid plan routing');
		if (
			expense &&
			!explicit &&
			(!['auto', 'ordinary', 'savings'].includes(input.budgetTreatment ?? 'auto') || (terms.months !== 1 && destination !== 'savings'))
		)
			throw Error('Invalid legacy direct expense');
		let treatment = input.budgetTreatment ?? 'auto';
		if (destination === 'savings') treatment = 'savings';
		if (destination === 'ordinary') {
			if (explicit && treatment === 'recovery') {
				recovery(
					canonical
						? { ...input, recoveryAmount: input.recoveryAmountCents == null ? terms.amount / 100 : input.recoveryAmountCents / 100 }
						: input,
					terms.amount,
				);
			} else treatment = 'ordinary';
		}
		if (canonical) {
			const request = {
				requestId: id,
				expectedRevision: input.expectedRevision,
				type: 'Spesa',
				account: 'Trade Republic',
				name: input.name,
				date: terms.date,
				amountCents: terms.amount,
				categoryId: stable.id,
				months: terms.months,
				note: input.note ?? '',
				includedInSnapshot: input.includedInSnapshot === true,
				budgetTreatment: treatment,
				...(treatment === 'recovery' ? { recoveryMonths: input.recoveryMonths, recoveryAmountCents: input.recoveryAmountCents } : {}),
			};
			const result = await createTransaction(db, principal, request, scope, today, undefined, routeWrite);
			if (result.status !== 'applied') throw Error('Stale expense request');
		} else
			await recordLegacyTransaction(
				db,
				principal,
				{ ...input, amount: terms.amount / 100, months: terms.months, budgetTreatment: treatment },
				scope,
				today,
				routeWrite,
			);
	}
	return accepted(await readReceipt(db, principal, id), signature);
}
