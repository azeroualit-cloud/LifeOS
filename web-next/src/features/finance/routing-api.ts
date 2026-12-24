import { useQuery } from '../../core/useQuery';
export interface RoutingPlan {
	id: string;
	name: string;
	kind: string;
	availableCents: number;
	fromFundCents: number;
	fromSavingsCents: number;
}
export interface ExpenseQuote {
	version: 1;
	categoryId: string;
	catalogRevision: number;
	planRevision: number;
	utilityCategory: boolean;
	amountCents: number;
	date: string;
	plans: RoutingPlan[];
	billSavingsDestination: boolean;
	billMonthsDestination: boolean;
}
function isQuote(v: unknown): v is ExpenseQuote {
	if (!v || typeof v !== 'object') return false;
	const r = v as Record<string, unknown>;
	return (
		r.version === 1 &&
		typeof r.categoryId === 'string' &&
		Number.isSafeInteger(r.catalogRevision) &&
		Number.isSafeInteger(r.planRevision) &&
		typeof r.utilityCategory === 'boolean' &&
		typeof r.date === 'string' &&
		Number.isSafeInteger(r.amountCents) &&
		Array.isArray(r.plans) &&
		r.plans.every((p) => p && typeof p.id === 'string' && typeof p.name === 'string' && Number.isSafeInteger(p.availableCents))
	);
}
export function useExpenseQuote(
	enabled: boolean,
	categoryId: string,
	date: string,
	amountCents: number | null,
	period: { start: string; end: string } | null,
	movementId?: number,
) {
	const p = new URLSearchParams({ categoryId, date, amountCents: String(amountCents ?? 0) });
	if (movementId) p.set('movementId', String(movementId));
	if (period) {
		p.set('competenceStartMonth', period.start);
		p.set('competenceEndMonth', period.end);
	}
	return useQuery(
		'/api/v2/finance/expense-routing?' + p,
		isQuote,
		enabled && !!categoryId && !!date && amountCents !== null && (!period || (!!period.start && !!period.end)),
	);
}
