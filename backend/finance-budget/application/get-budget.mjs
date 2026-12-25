import { effectiveFixedEstimates } from '../domain/utility-estimates.mjs';
import { readBudgetInputs } from '../infrastructure/read.mjs';
import { salaryByReceipt } from '../domain/salary.mjs';
import { computeMonthlyBudget } from '../domain/monthly.mjs';
import { canonicalPlanState } from './legacy-plan-adapter.mjs';
import { utilityCompetenceContext } from '../../utilities/competence.mjs';
import { isUtilityPlan } from '../domain/plans.mjs';
import { projectSalaryAllocation } from './salary-allocation.mjs';
export async function getBudget(db, principal, month, scope, todayDay) {
	const data = await readBudgetInputs(db, principal, month, scope);
	return calculateBudget(data, month, todayDay);
}
export function calculateBudget(data, month, todayDay) {
	if (!data) return null;
	const salary = salaryByReceipt({
		movements: data.movements,
		receipts: data.receipts,
		slips: data.slips,
		month,
		todayDay,
		salaryIds: data.roles.salary,
	});
	const state = canonicalPlanState(data.planState, data.catalog, data.aliases);
	// Reuse the production utility-period calculation with canonical role IDs.
	const utilityRows = data.rawMovements.map((r) => ({ ...r, category: r.category_id ?? null }));
	const utilityContext = utilityCompetenceContext(state, utilityRows, (p) => isUtilityPlan(p, data.roles.utility));
	const fixed = effectiveFixedEstimates({ ...data, month, todayDay, utilityContext });
	const result = computeMonthlyBudget({ ...data, fixed, salary, month, todayDay, planState: state, utilityContext });
	const unknownIncome = data.movements.some(
		(r) =>
			r.account === 'Trade Republic' &&
			r.status === 'Eseguito' &&
			r.type === 'Entrata' &&
			r.amountCents > 0 &&
			!r.categoryId &&
			r.date <= todayDay &&
			r.date.slice(0, 7) >= (salary.missing[0] ?? salary.from ?? month) &&
			r.date.slice(0, 7) <= month,
	);
	const complete = data.sourceComplete && result.complete && !unknownIncome;
	const { spendingBreakdown, ...totals } = result;
	const budget = {
		...totals,
		revision: data.revision,
		profileRevision: data.profileRevision,
		complete,
		remainingCents: complete ? result.remainingCents : null,
		catalog: data.catalog,
		coverage: { profileVerified: data.sourceComplete, unknownIncome },
	};
	return { ...budget, salaryAllocation: projectSalaryAllocation(budget, spendingBreakdown, todayDay) };
}
