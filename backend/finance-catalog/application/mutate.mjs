import { normalizeCommand, applyCommand, text } from '../domain/commands.mjs';
import { readCatalog } from '../infrastructure/read.mjs';
import { receipt, commitMutation } from '../infrastructure/write.mjs';
const result = (r, hash) => (r.request_hash === hash ? { status: 'applied', revision: r.revision } : { status: 'request_conflict' });
export async function changeCatalog(db, principal, input) {
	if (!text(principal, 256)) throw Error('Missing authenticated principal');
	const command = normalizeCommand(input),
		{ requestId, expectedRevision } = input;
	const bytes = new TextEncoder().encode(JSON.stringify({ expectedRevision, command }));
	const hash = Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256', bytes)), (b) => b.toString(16).padStart(2, '0')).join('');
	const prior = await receipt(db, principal, requestId);
	if (prior) return result(prior, hash);
	const snapshot = await readCatalog(db, principal);
	if (!snapshot) return { status: 'not_initialized' };
	if (snapshot.revision !== expectedRevision) {
		const concurrent = await receipt(db, principal, requestId);
		return concurrent ? result(concurrent, hash) : { status: 'stale', revision: snapshot.revision };
	}
	const change = applyCommand(snapshot, command);
	const stored = await commitMutation(db, principal, requestId, hash, expectedRevision, change);
	if (stored) return result(stored, hash);
	return { status: 'stale', revision: (await readCatalog(db, principal)).revision };
}
