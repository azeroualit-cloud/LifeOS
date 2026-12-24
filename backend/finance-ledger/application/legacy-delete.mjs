import { editOrDeleteMovement } from './edit-delete.mjs';
export async function legacyDeleteMovement(db, principal, scope, row, proof, today) {
	if (
		!Number.isSafeInteger(row) ||
		row < 1 ||
		!proof ||
		typeof proof !== 'object' ||
		Array.isArray(proof) ||
		typeof proof.requestId !== 'string' ||
		typeof proof.expectedToken !== 'string' ||
		!Number.isSafeInteger(proof.expectedRevision)
	)
		throw Error('Movement delete needs current revision');
	const r = await editOrDeleteMovement(
		db,
		principal,
		{ action: 'delete', row, requestId: proof.requestId, expectedRevision: proof.expectedRevision, expectedToken: proof.expectedToken },
		scope,
		today,
	);
	if (r.status !== 'applied') throw Error('Movement delete conflict');
	return true;
}
