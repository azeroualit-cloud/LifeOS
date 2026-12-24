import { renameCategory, moveCategory, archiveCategory } from '../domain/catalog.mjs';
import { readCatalog } from '../infrastructure/read.mjs';
import { receipt, commitCategory } from '../infrastructure/write.mjs';
const text = (x, max = 120) => typeof x === 'string' && x.trim().length > 0 && x.length <= max;
function validate(input) {
	if (
		!input ||
		!text(input.requestId, 128) ||
		!Number.isSafeInteger(input.expectedRevision) ||
		input.expectedRevision < 0 ||
		input.expectedRevision >= Number.MAX_SAFE_INTEGER
	)
		throw Error('Invalid category request');
	const { command: c } = input;
	if (!c || !text(c.id, 128)) throw Error('Invalid category ID');
	if (c.type === 'rename' && text(c.name) && [true, false, undefined].includes(c.aliasPreviousName))
		return { type: c.type, id: c.id, name: c.name.trim(), aliasPreviousName: c.aliasPreviousName ?? false };
	if (c.type === 'move' && text(c.groupId, 128)) return { type: c.type, id: c.id, groupId: c.groupId };
	if (c.type === 'archive' && (c.redirectTo === undefined || text(c.redirectTo, 128)))
		return { type: c.type, id: c.id, redirectTo: c.redirectTo };
	throw Error('Invalid category command');
}
const result = (r, hash) => (r.request_hash === hash ? { status: 'applied', revision: r.revision } : { status: 'request_conflict' });
export async function changeCatalog(db, principal, input) {
	if (!text(principal, 256)) throw Error('Missing authenticated principal');
	const command = validate(input),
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
	// Reuse pure validated identity rules. Version 1 was the earlier domain model;
	// version 2 is the persisted DTO and provides kind, revision and ordering.
	const model = { ...snapshot, version: 1 };
	const before = model.categories.find((c) => c.id === command.id);
	let candidate;
	switch (command.type) {
		case 'rename':
			candidate = renameCategory(model, command.id, command.name, command);
			break;
		case 'move':
			if (!model.groups.some((g) => g.id === command.groupId && !g.archived)) throw Error('Invalid active group');
			candidate = moveCategory(model, command.id, command.groupId);
			break;
		case 'archive':
			candidate = archiveCategory(model, command.id, command.redirectTo);
			break;
	}
	const after = candidate.categories.find((c) => c.id === command.id);
	const stored = await commitCategory(db, principal, requestId, hash, expectedRevision, before, after);
	if (stored) return result(stored, hash);
	return { status: 'stale', revision: (await readCatalog(db, principal)).revision };
}
