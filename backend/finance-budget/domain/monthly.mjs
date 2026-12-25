import { utilityMonthlyCost, hasUtilityBill } from '../../utilities/competence.mjs';
import { contribution, projectPlans } from './plans.mjs';
const sum = (values) =>
	values.reduce((n, x) => {
		if (!Number.isSafeInteger(x) || !Number.isSafeInteger(n + x)) throw Error('Unsafe budget cents');
		return n + x;
	}, 0);
function reconcileAdvance(movements, month, todayDay, gross, cfg) {
	const none = { returnedCents: 0, covered: new Set() };
	if (!cfg || month !== cfg.month || todayDay < cfg.day || gross < cfg.minimumCents) return none;
	const leg = (account, amount) =>
		movements.some(
			(r) =>
				r.date === cfg.day && r.account === account && r.type === 'Trasferimento' && r.status === 'Eseguito' && r.amountCents === amount,
		);
	if (!leg('Revolut', -cfg.returnedCents) || !leg('Trade Republic', cfg.returnedCents)) return none;
	const covered = new Set();
	for (const [date, amount, name] of cfg.reviewed) {
		const row = movements.find(
			(r) =>
				!covered.has(r.row) &&
				r.date === date &&
				r.account === 'Revolut' &&
				r.type === 'Spesa' &&
				r.status === 'Eseguito' &&
				r.amountCents === -amount &&
				String(r.description || '')
					.toLowerCase()
					.includes(name),
		);
		if (row) covered.add(row.row);
	}
	return { returnedCents: cfg.returnedCents, covered };
}
// Only entries explicitly captured during migration retain legacy budget intent.
function legacyTreatment(row, byRow) {
	const entry = byRow.get(row.row);
	if (!entry || (row.policy?.treatment ?? 'auto') !== 'auto') return null;
	if (!['ordinary', 'refund'].includes(entry.treatment)) throw Error('Invalid historical budget treatment');
	for (const key of ['categoryId', 'historicalCategory', 'amountCents', 'type', 'account', 'date'])
		if (entry[key] !== row[key]) return null;
	return entry.treatment;
}
// Pure monthly budget, following monthlyBudgetAmounts/augmentFinance from the
// frozen Worker. Roles are explicitly bound to stable IDs; labels are display only.
export function computeMonthlyBudget({
	salary,
	month,
	todayDay,
	roles,
	fixed,
	movements,
	allocations,
	links,
	planState,
	utilityContext,
	privateRules = {},
}) {
	const costs = new Map(fixed.filter((r) => !roles.fuel.has(r.categoryId)).map((r) => [r.categoryId, r.estimateCents]));
	for (const categoryId of new Set([
		...(utilityContext?.bills ?? []).map((b) => b.category),
		...(utilityContext?.profiles ?? []).map((p) => p.category),
	]))
		costs.set(categoryId, utilityMonthlyCost(utilityContext, categoryId, month, costs.get(categoryId) ?? 0, contribution).amountCents);
	const activeAllocations = allocations.filter((a) => a.month === month && a.status !== 'Annullato'),
		expenseAllocations = activeAllocations.filter((a) => a.kind === 'expense');
	const extraCommitted = sum(expenseAllocations.map((a) => a.amount_cents)),
		gross = sum(activeAllocations.filter((a) => a.kind === 'budget_advance' && a.status === 'Anticipato').map((a) => a.amount_cents));
	const reconciliation = reconcileAdvance(movements, month, todayDay, gross, privateRules.reconciliation),
		advances = gross - reconciliation.returnedCents;
	const legacyByRow = new Map((privateRules.legacyBudget ?? []).map((r) => [r.row, r]));
	const linkMap = new Map();
	for (const l of links)
		if (l.role === 'payment')
			linkMap.set(Number(l.movement_source_row), (linkMap.get(Number(l.movement_source_row)) ?? 0) + l.attributed_cents);
	let free = 0,
		unknown = 0,
		unknownCount = 0;
	const settlements = new Map(),
		spending = new Map(),
		recoveries = [];
	for (const row of movements) {
		if (!['Revolut', 'Trade Republic'].includes(row.account) || row.status !== 'Eseguito' || row.date > todayDay) continue;
		const inherited = legacyTreatment(row, legacyByRow);
		if (row.type !== 'Spesa' && !(row.type === 'Entrata' && (roles.refund.has(row.categoryId) || inherited === 'refund'))) continue;
		if (row.policy?.treatment === 'recovery')
			for (const q of row.policy.recovery ?? [])
				if (q.month === month) recoveries.push({ row: row.row, name: row.description ?? '', cents: q.amountCents });
		if (reconciliation.covered.has(row.row) || hasUtilityBill(utilityContext, row.row)) continue;
		const mode = inherited ? 'ordinary' : (row.policy?.treatment ?? 'auto'),
			inMonth = row.date.slice(0, 7) === month;
		if (inMonth && !row.categoryId && mode === 'auto') {
			unknown += -row.amountCents;
			unknownCount++;
			continue;
		}
		if (mode === 'planned' || (mode === 'auto' && costs.has(row.categoryId))) {
			if (inMonth) settlements.set(row.categoryId, (settlements.get(row.categoryId) ?? 0) - row.amountCents);
			continue;
		}
		if (['savings', 'recovery'].includes(mode) || (mode === 'auto' && roles.savings.has(row.categoryId))) continue;
		if (inMonth) {
			// One signed budget contribution feeds both the unchanged total and its allocation.
			const delta = -(row.amountCents + (row.amountCents < 0 ? Math.min(-row.amountCents, linkMap.get(row.row) ?? 0) : 0));
			free += delta;
			const kind = row.type === 'Entrata' ? 'refund' : 'ordinary',
				categoryId = row.categoryId ?? null,
				key = JSON.stringify([kind, categoryId]),
				prior = spending.get(key);
			spending.set(key, { kind, categoryId, cents: (prior?.cents ?? 0) + delta });
		}
	}
	const recoveryCents = sum(recoveries.map((r) => r.cents)),
		view = projectPlans(planState, month, roles.utility);
	const adopted = view.plans.filter((p) => p.legacy && !p.utilityCostFund && view.month >= p.legacy.fromMonth),
		replacedCategories = new Set(adopted.filter((p) => p.legacy.type === 'recurring').map((p) => p.legacy.categoryId)),
		replacedSources = new Set(adopted.filter((p) => p.legacy.type === 'extra').map((p) => Number(p.legacy.sourceRow)));
	const replacedFixed = sum([...costs].filter(([id]) => replacedCategories.has(id)).map(([, cents]) => cents)),
		replacedExtras = sum(
			expenseAllocations.filter((a) => replacedSources.has(Number(a.extraordinary_source_row))).map((a) => a.amount_cents),
		);
	const committed = sum([
		...costs.values(),
		extraCommitted,
		advances,
		recoveryCents,
		-view.adjustmentCents,
		-replacedFixed,
		-replacedExtras,
	]);
	const complete = salary.known && unknownCount === 0;
	return {
		version: 2,
		month,
		complete,
		salaryCents: salary.known ? salary.averageCents : null,
		salaryWindow: salary,
		committedCents: committed,
		spentCents: free,
		spendingBreakdown: [...spending.values()].filter((row) => row.cents !== 0),
		remainingCents: complete ? salary.averageCents - committed - free : null,
		recoveryCents,
		advanceCents: advances,
		unknownCents: unknown,
		unknownCount,
		breakdown: [
			...[...costs]
				.filter(([id, cents]) => cents !== 0 && !replacedCategories.has(id))
				.map(([categoryId, cents]) => ({ kind: 'fixed', categoryId, cents })),
			{ kind: 'extra', cents: extraCommitted - replacedExtras },
			{ kind: 'advance', cents: advances },
			...recoveries.map((r) => ({ kind: 'recovery', ...r })),
			...view.plans
				.filter((p) => !p.utilityCostFund && p.contributionCents !== 0)
				.map((p) => ({ kind: 'plan', planId: p.id, categoryId: p.categoryId, name: p.name, cents: p.contributionCents })),
		],
		fixedSettlements: [...settlements].map(([categoryId, paidCents]) => ({
			categoryId,
			paidCents,
			estimateCents: costs.get(categoryId) ?? 0,
			differenceCents: paidCents - (costs.get(categoryId) ?? 0),
		})),
		planView: view,
	};
}
