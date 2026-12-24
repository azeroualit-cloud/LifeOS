import { legacyAttachPlan } from './legacy-attach.mjs';
import { readPlans, mutatePlan } from './service.mjs';
import { planSnapshot } from '../infrastructure/state.mjs';
import { resolveCategory, routeSignature, requestKey } from '../../finance-routing/contract.mjs';
const methods = new Set([
	'saveFinancePlan',
	'editFinancePlan',
	'renameFinancePlan',
	'setFinanceFundEnd',
	'stopFinancePlan',
	'recordFinancePlanPayment',
	'recordUtilityPlanPayment',
	'deleteFinancePlanPayment',
]);
export const isLegacyPlanMethod = (m) => methods.has(m);
export async function legacyPlanView(db, principal, scope, month) {
	const view = await readPlans(db, principal, month, scope);
	return { ...view, plans: view.plans.map((p) => ({ ...p, category: p.categoryName })) };
}
export async function legacyPlanWrite(db, principal, scope, method, input, today) {
	if (!methods.has(method) || !input || typeof input !== 'object' || Array.isArray(input)) throw Error('Invalid plan request');
	const id = requestKey(input.requestId),
		sig = 'legacy-plan:v1:' + (await routeSignature({ method, input })),
		snap = await planSnapshot(db, principal, scope);
	const prior = Object.hasOwn(snap.state.commands ?? {}, id) ? snap.state.commands[id] : null;
	if (prior) {
		if (prior.signature !== sig) throw Error('Plan request conflict');
		return { ok: true };
	}
	if (input.movementId != null) return legacyAttachPlan(db, principal, scope, method, input, today, sig);
	let command;
	switch (method) {
		case 'saveFinancePlan': {
			const category = resolveCategory(snap, input.category);
			command = {
				type: 'create',
				kind: input.kind,
				name: input.name,
				categoryId: category.id,
				amountCents: input.amountCents,
				startMonth: input.startMonth,
				endMonth: input.endMonth,
				intervalMonths: input.intervalMonths,
				beneficiaryMonth: input.beneficiaryMonth,
				paymentDate: input.paymentDate,
			};
			break;
		}
		case 'editFinancePlan':
			command = {
				type: 'edit',
				planId: input.planId,
				amountCents: input.amountCents,
				fromMonth: input.fromMonth,
				endMonth: input.endMonth,
			};
			break;
		case 'setFinanceFundEnd':
			command = { type: 'fund_end', planId: input.planId, endMonth: input.endMonth };
			break;
		case 'renameFinancePlan':
			command = { type: 'rename', planId: input.planId, name: input.name };
			break;
		case 'stopFinancePlan':
			command = { type: 'stop', planId: input.planId };
			break;
		case 'deleteFinancePlanPayment':
			command = { type: 'delete_payment', planId: input.planId, paymentId: input.paymentId };
			break;
		case 'recordFinancePlanPayment':
		case 'recordUtilityPlanPayment': {
			const { requestId, utilityCompetenceVersion, ...fields } = input;
			if (method === 'recordUtilityPlanPayment' && utilityCompetenceVersion !== 1) throw Error('Invalid utility contract');
			command = { ...fields, type: 'pay' };
			break;
		}
	}
	const result = await mutatePlan(
		db,
		principal,
		{ requestId: id, expectedRevision: snap.revision, catalogRevision: snap.catalogRevision, command },
		scope,
		today,
		sig,
	);
	if (result.status !== 'applied') throw Error('Plan request rejected');
	return { ok: true };
}

export async function legacyPlanPositional(db, principal, scope, method, args, today) {
	if (!['renameFinancePlan', 'setFinanceFundEnd'].includes(method) || typeof args[0] !== 'string' || args.length !== 2)
		throw Error('Invalid positional plan command');
	const input = {
		requestId: crypto.randomUUID(),
		planId: args[0],
		...(method === 'renameFinancePlan' ? { name: args[1] } : { endMonth: args[1] }),
	};
	return legacyPlanWrite(db, principal, scope, method, input, today);
}
