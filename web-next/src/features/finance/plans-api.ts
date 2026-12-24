import type { Summary } from './report-types';
import { postJSON } from '../../core/transport';
export type Kind = 'fixed' | 'estimated' | 'fund' | 'goal' | 'advance' | 'recovery';
export interface Plan {
	id: string;
	name: string;
	categoryId: string | null;
	categoryName: string;
	kind: Kind;
	status: string;
	amountCents: number;
	startMonth: string;
	endMonth: string | null;
	intervalMonths: number;
	contributionCents: number;
	fundCents: number;
	paidCents: number;
	utilityCostFund: boolean;
}
export interface Payment {
	id: string;
	planId: string;
	status: string;
	amountCents: number;
	date: string;
	movementId?: number | null;
}
export interface PlanView {
	version: 2;
	month: string;
	revision: number;
	catalogRevision: number;
	clientScope: string;
	catalog: Summary;
	plans: Plan[];
	payments: Payment[];
}
export type PlanCommand =
	| {
			type: 'create';
			kind: Kind;
			name: string;
			categoryId: string;
			amountCents: number;
			startMonth: string;
			endMonth?: string;
			intervalMonths: number;
			beneficiaryMonth?: string;
			paymentDate?: string;
	  }
	| { type: 'edit'; planId: string; amountCents: number; fromMonth: string; endMonth?: string }
	| { type: 'fund_end'; planId: string; endMonth: string | null }
	| { type: 'rename'; planId: string; name: string }
	| { type: 'stop'; planId: string }
	| { type: 'delete_payment' | 'resume_payment'; planId: string; paymentId: string }
	| {
			type: 'pay';
			planId: string;
			amountCents: number;
			date: string;
			cycleMonth: string;
			competenceMonths: number;
			expectedAvailableCents: number;
			competenceStartMonth?: string;
			competenceEndMonth?: string;
			utilitySavingsCents?: number;
			billBudgetMonths?: string[];
	  };
export interface PlanRequest {
	requestId: string;
	expectedRevision: number;
	catalogRevision: number;
	command: PlanCommand;
}
export type PlanReceipt =
	| { status: 'applied'; revision: number; planId: string; paymentId?: string }
	| { status: 'stale'; revision: number }
	| { status: 'request_conflict' };
const obj = (x: unknown): x is Record<string, unknown> => x !== null && typeof x === 'object' && !Array.isArray(x);
const str = (x: unknown): x is string => typeof x === 'string';
const int = (x: unknown): x is number => typeof x === 'number' && Number.isSafeInteger(x);
function plan(x: unknown): x is Plan {
	return (
		obj(x) &&
		str(x.id) &&
		str(x.name) &&
		(x.categoryId === null || str(x.categoryId)) &&
		str(x.categoryName) &&
		['fixed', 'estimated', 'fund', 'goal', 'advance', 'recovery'].includes(String(x.kind)) &&
		str(x.status) &&
		int(x.amountCents) &&
		str(x.startMonth) &&
		(x.endMonth === null || str(x.endMonth)) &&
		int(x.intervalMonths) &&
		int(x.contributionCents) &&
		int(x.fundCents) &&
		int(x.paidCents) &&
		typeof x.utilityCostFund === 'boolean'
	);
}
function payment(x: unknown): x is Payment {
	return obj(x) && str(x.id) && str(x.planId) && str(x.status) && int(x.amountCents) && str(x.date);
}
export function isPlanView(x: unknown): x is PlanView {
	return (
		obj(x) &&
		x.version === 2 &&
		str(x.month) &&
		int(x.revision) &&
		int(x.catalogRevision) &&
		str(x.clientScope) &&
		obj(x.catalog) &&
		Array.isArray(x.catalog.categories) &&
		x.catalog.categories.every(
			(c) => obj(c) && str(c.id) && str(c.name) && str(c.groupId) && str(c.kind) && typeof c.archived === 'boolean',
		) &&
		Array.isArray(x.catalog.groups) &&
		x.catalog.groups.every((g) => obj(g) && str(g.id) && str(g.name) && typeof g.archived === 'boolean') &&
		Array.isArray(x.plans) &&
		x.plans.every(plan) &&
		Array.isArray(x.payments) &&
		x.payments.every(payment)
	);
}
function isReceipt(x: unknown): x is PlanReceipt {
	return (
		obj(x) &&
		(x.status === 'request_conflict' ||
			(x.status === 'stale' && int(x.revision)) ||
			(x.status === 'applied' && int(x.revision) && str(x.planId)))
	);
}
export const mutatePlan = (r: PlanRequest, scope: string) => postJSON('/api/v2/finance/plans', r, isReceipt, scope);
