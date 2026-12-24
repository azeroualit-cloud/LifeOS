import { sha256 } from '../infrastructure/movement-fingerprint.mjs';
import { classificationReceipt, readClassificationState, commitClassification } from '../infrastructure/classification-write.mjs';
const kindByType = {
	Spesa: 'expense',
	Entrata: 'income',
	Rimborso: 'income',
	Trasferimento: 'transfer',
	Investimento: 'other',
	'Da verificare': 'other',
};
const result = (receipt, hash) =>
	receipt.request_hash === hash
		? { status: 'applied', row: receipt.movement_source_row, version: receipt.version }
		: { status: 'request_conflict' };
export async function classifyMovement(db, principal, command, scope) {
	if (scope !== 'single-principal' || typeof principal !== 'string' || !principal.trim()) throw Error('Unverified ledger scope');
	if (!command || Object.keys(command).some((k) => !['requestId', 'row', 'expectedRevision', 'expectedToken', 'categoryId'].includes(k)))
		throw Error('Invalid classification request');
	const { requestId, row, expectedRevision, expectedToken, categoryId } = command;
	if (
		typeof requestId !== 'string' ||
		!requestId.trim() ||
		requestId.length > 128 ||
		!Number.isSafeInteger(row) ||
		row < 1 ||
		!Number.isSafeInteger(expectedRevision) ||
		expectedRevision < 0 ||
		typeof expectedToken !== 'string' ||
		!/^[a-f0-9]{64}$/.test(expectedToken) ||
		typeof categoryId !== 'string' ||
		!categoryId.trim() ||
		categoryId.length > 128
	)
		throw Error('Invalid classification request');
	const hash = await sha256(JSON.stringify({ row, expectedRevision, expectedToken, categoryId })),
		prior = await classificationReceipt(db, principal, requestId);
	if (prior) return result(prior, hash);
	const state = await readClassificationState(db, principal, row, categoryId, scope);
	if (!state.movement) return { status: 'not_found' };
	if (!state.movement.unlinked) throw Error('Invalid linked or transfer classification');
	if (state.revision !== expectedRevision || (await sha256(state.movement.fingerprint)) !== expectedToken) {
		const concurrent = await classificationReceipt(db, principal, requestId);
		return concurrent ? result(concurrent, hash) : { status: 'stale' };
	}
	if (!state.target || state.target.archived || state.target.group_archived || state.target.kind !== kindByType[state.movement.type])
		throw Error('Invalid active category for movement type');
	const stored = await commitClassification(db, principal, command, hash, state);
	return stored ? result(stored, hash) : { status: 'stale' };
}
