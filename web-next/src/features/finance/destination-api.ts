import { writeScoped, movementCommands } from '../../core/scopedTransport';
export interface DestinationCommand {
	requestId: string;
	movementId: number;
	expectedRevision: number;
	expectedToken: string;
	expenseDestination: 'ordinary' | 'savings' | 'plan';
	planId?: string;
	expectedAvailableCents?: number;
	competenceMonths: number;
	budgetTreatment: 'ordinary' | 'savings' | 'recovery';
	recoveryMonths?: string[];
	recoveryAmountCents?: number;
	competenceStartMonth?: string;
	competenceEndMonth?: string;
	utilitySavingsCents?: number;
	billBudgetMonths?: string[];
}
interface Receipt {
	status: 'applied' | 'stale' | 'request_conflict';
	row?: number;
}
const valid = (v: unknown): v is Receipt =>
	!!v && typeof v === 'object' && ['applied', 'stale', 'request_conflict'].includes(String((v as Receipt).status));
export const changeDestination = (c: DestinationCommand, scope: string) => writeScoped(movementCommands.destination, c, valid, scope);
