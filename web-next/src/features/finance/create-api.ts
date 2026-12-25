import { writeScoped, movementCommands } from '../../core/scopedTransport';
export type TransactionType = 'Spesa' | 'Entrata' | 'Rimborso' | 'Trasferimento';
export interface CreateCommand {
	requestId: string;
	expectedRevision: number;
	type: TransactionType;
	account: string;
	counterpart?: string;
	name: string;
	date: string;
	amountCents: number;
	categoryId: string;
	months: number;
	note: string;
	includedInSnapshot: boolean;
	budgetTreatment: 'auto' | 'ordinary' | 'savings' | 'recovery';
	recoveryMonths?: string[];
	recoveryAmountCents?: number;
	expenseRoutingVersion?: 1;
	expenseDestination?: 'ordinary' | 'savings' | 'plan';
	planId?: string;
	expectedAvailableCents?: number;
	competenceStartMonth?: string;
	competenceEndMonth?: string;
	utilitySavingsCents?: number;
	billBudgetMonths?: string[];
}
export type CreateReceipt = { status: 'applied'; rowIds: number[] } | { status: 'stale' | 'request_conflict' | 'legacy_request_exists' };
function validReceipt(x: unknown): x is CreateReceipt {
	if (!x || typeof x !== 'object') return false;
	const b = x as Record<string, unknown>;
	return (
		b.status === 'stale' ||
		b.status === 'request_conflict' ||
		b.status === 'legacy_request_exists' ||
		(b.status === 'applied' && Array.isArray(b.rowIds) && b.rowIds.every(Number.isSafeInteger))
	);
}
export const createTransaction = (c: CreateCommand, scope: string) => writeScoped(movementCommands.create, c, validReceipt, scope);
