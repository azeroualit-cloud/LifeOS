import { writeScoped, movementCommands } from '../../core/scopedTransport';
export interface ClassificationCommand {
	requestId: string;
	row: number;
	expectedRevision: number;
	expectedToken: string;
	categoryId: string;
}
export type ClassificationReceipt =
	{ status: 'applied'; row: number; version: number } | { status: 'stale' | 'request_conflict' | 'not_found' };
function validReceipt(x: unknown): x is ClassificationReceipt {
	if (!x || typeof x !== 'object') return false;
	const b = x as Record<string, unknown>;
	return (
		b.status === 'stale' ||
		b.status === 'request_conflict' ||
		b.status === 'not_found' ||
		(b.status === 'applied' && Number.isSafeInteger(b.row) && Number.isSafeInteger(b.version))
	);
}
export const classify = (c: ClassificationCommand, scope: string) => writeScoped(movementCommands.classify, c, validReceipt, scope);
