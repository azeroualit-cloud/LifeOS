export interface BudgetRow {
	kind: string;
	categoryId?: string;
	name?: string;
	cents: number;
	planId?: string;
	row?: number;
}
interface Plan {
	id: string;
	name: string;
	kind: string;
	status: string;
	contributionCents: number;
	fundCents: number;
	paidCents: number;
	utilityCostFund: boolean;
}
export interface Budget {
	version: 2;
	month: string;
	revision: number;
	clientScope: string;
	complete: boolean;
	salaryCents: number | null;
	committedCents: number;
	spentCents: number;
	remainingCents: number | null;
	recoveryCents: number;
	advanceCents: number;
	unknownCents: number;
	unknownCount: number;
	salaryWindow: { months: number; requested: number; missing: string[] };
	breakdown: BudgetRow[];
	catalog: { categories: { id: string; name: string }[] };
	planView: { plans: Plan[] };
	coverage: { profileVerified: boolean; unknownIncome: boolean };
}
const obj = (x: unknown): x is Record<string, unknown> => x !== null && typeof x === 'object' && !Array.isArray(x);
const int = (x: unknown): x is number => typeof x === 'number' && Number.isSafeInteger(x);
const str = (x: unknown): x is string => typeof x === 'string';
const nullableInt = (x: unknown) => x === null || int(x);
function budgetRow(x: unknown): x is BudgetRow {
	return (
		obj(x) && str(x.kind) && int(x.cents) && (x.categoryId === undefined || str(x.categoryId)) && (x.name === undefined || str(x.name))
	);
}
function plan(x: unknown): x is Plan {
	return (
		obj(x) &&
		str(x.id) &&
		str(x.name) &&
		str(x.kind) &&
		str(x.status) &&
		int(x.contributionCents) &&
		int(x.fundCents) &&
		int(x.paidCents) &&
		typeof x.utilityCostFund === 'boolean'
	);
}
export function isBudget(x: unknown): x is Budget {
	return (
		obj(x) &&
		x.version === 2 &&
		str(x.month) &&
		int(x.revision) &&
		str(x.clientScope) &&
		typeof x.complete === 'boolean' &&
		nullableInt(x.salaryCents) &&
		nullableInt(x.remainingCents) &&
		int(x.committedCents) &&
		int(x.spentCents) &&
		int(x.recoveryCents) &&
		int(x.advanceCents) &&
		int(x.unknownCents) &&
		int(x.unknownCount) &&
		obj(x.salaryWindow) &&
		int(x.salaryWindow.months) &&
		int(x.salaryWindow.requested) &&
		Array.isArray(x.salaryWindow.missing) &&
		x.salaryWindow.missing.every(str) &&
		Array.isArray(x.breakdown) &&
		x.breakdown.every(budgetRow) &&
		obj(x.catalog) &&
		Array.isArray(x.catalog.categories) &&
		x.catalog.categories.every((c) => obj(c) && str(c.id) && str(c.name)) &&
		obj(x.planView) &&
		Array.isArray(x.planView.plans) &&
		x.planView.plans.every(plan) &&
		obj(x.coverage) &&
		typeof x.coverage.profileVerified === 'boolean' &&
		typeof x.coverage.unknownIncome === 'boolean'
	);
}
