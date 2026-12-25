import { writeScoped, movementCommands } from '../../core/scopedTransport';
export interface EditBase {
	requestId: string;
	row: number;
	expectedRevision: number;
	expectedToken: string;
}
export type EditCommand = EditBase &
	({ action: 'delete' } | { action: 'edit'; name: string; amountCents: number; date: string; categoryId: string });
export type EditReceipt = { status: 'applied'; row: number } | { status: 'stale' | 'request_conflict' | 'not_found' };
function validReceipt(x: unknown): x is EditReceipt {
	if (!x || typeof x !== 'object') return false;
	const b = x as Record<string, unknown>;
	return (
		b.status === 'stale' ||
		b.status === 'request_conflict' ||
		b.status === 'not_found' ||
		(b.status === 'applied' && Number.isSafeInteger(b.row))
	);
}
export const editLedger = (c: EditCommand, scope: string) => writeScoped(movementCommands.edit, c, validReceipt, scope);
