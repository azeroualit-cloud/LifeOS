import { normalizeCreate, policyFor, movementRows, legacyFingerprint } from '../finance-ledger/domain/create.mjs';
import { commitCreate, latestSnapshot } from '../finance-ledger/infrastructure/create-write.mjs';
import { resolveCategory } from './contract.mjs';
function billMonths(input, first) {
	if (input.billBudgetMonths == null) return [first];
	const list = Array.isArray(input.billBudgetMonths)
		? input.billBudgetMonths
		: String(input.billBudgetMonths)
				.split(',')
				.map((v) => v.trim())
				.filter(Boolean);
	if (
		!list.length ||
		list.length > 12 ||
		new Set(list).size !== list.length ||
		list.some((m) => typeof m !== 'string' || !/^20\d\d-(0[1-9]|1[0-2])$/.test(m) || m < first)
	)
		throw Error('Invalid bill budget months');
	return [...list].sort();
}
export async function saveOrdinaryBill(db, principal, snap, input, terms, today, routeWrite, canonicalCategory) {
	const category = canonicalCategory ?? resolveCategory(snap, input.category);
	if (
		category.archived ||
		!snap.catalog.groups.some((g) => g.id === category.groupId && !g.archived) ||
		!snap.utilityIds.has(category.id) ||
		!terms.period ||
		input.planId ||
		input.expenseDestination !== 'ordinary' ||
		input.budgetTreatment === 'recovery'
	)
		throw Error('Invalid ordinary utility bill');
	const savings = input.utilitySavingsCents ?? 0;
	if (!Number.isSafeInteger(savings) || savings < 0 || savings > terms.amount) throw Error('Invalid bill savings');
	const first = today.slice(0, 7) > terms.date.slice(0, 7) ? today.slice(0, 7) : terms.date.slice(0, 7),
		months = billMonths(input, first),
		id = input.requestId,
		document = structuredClone(snap.state);
	document.expenseRoutingCommands ??= {};
	document.expenseRoutingCommands[id] = {
		signature: routeWrite.signature,
		kind: 'ordinary',
		pending: false,
		active: true,
		movementId: null,
		utilityPeriod: terms.period,
		utilitySavingsCents: savings,
		billRule: 2,
		billBudgetMonths: months,
		amountCents: terms.amount,
		date: terms.date,
		category: category.name,
		categoryId: category.id,
	};
	const request = normalizeCreate(
			{
				requestId: id,
				expectedRevision: snap.catalogRevision,
				type: 'Spesa',
				account: 'Trade Republic',
				name: input.name,
				date: terms.date,
				amountCents: terms.amount,
				categoryId: category.id,
				months: terms.months,
				note: input.note ?? '',
				includedInSnapshot: input.includedInSnapshot === true,
				budgetTreatment: 'ordinary',
			},
			today,
		),
		policy = policyFor(request);
	let anchor = null;
	if (request.includedInSnapshot) {
		anchor = await latestSnapshot(db, request.account);
		if (!anchor || request.date > anchor.as_of_day) throw Error('Invalid snapshot date');
	}
	return commitCreate(
		db,
		principal,
		request,
		'legacy-v2:' + routeWrite.signature,
		category,
		movementRows(request, category.name, null),
		policy,
		legacyFingerprint(request, input.category ?? category.name, policy),
		anchor,
		{ revision: snap.revision, exists: snap.exists, document, expenseRoutingId: id },
		{ ...routeWrite, requireUtilityRole: true },
	);
}
