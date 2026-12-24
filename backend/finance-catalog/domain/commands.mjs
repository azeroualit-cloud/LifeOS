import { archiveCategory, moveCategory, renameCategory, validateCatalog } from './catalog.mjs';
export const text = (x, max = 120) => typeof x === 'string' && x.trim().length > 0 && x.length <= max;
const norm = (s) => s.normalize('NFC').trim().toLowerCase();
const kinds = ['expense', 'income', 'transfer', 'other'];
export function normalizeCommand(input) {
	if (
		!input ||
		!text(input.requestId, 128) ||
		!Number.isSafeInteger(input.expectedRevision) ||
		input.expectedRevision < 0 ||
		input.expectedRevision >= Number.MAX_SAFE_INTEGER
	)
		throw Error('Invalid category request');
	const c = input.command;
	if (!c || !text(c.id, 128)) throw Error('Invalid category ID');
	if (c.type === 'rename' && text(c.name) && [true, false, undefined].includes(c.aliasPreviousName))
		return { type: c.type, id: c.id, name: c.name.trim(), aliasPreviousName: c.aliasPreviousName ?? false };
	if (c.type === 'move' && text(c.groupId, 128)) return { type: c.type, id: c.id, groupId: c.groupId };
	if (c.type === 'archive' && (c.redirectTo === undefined || text(c.redirectTo, 128)))
		return { type: c.type, id: c.id, redirectTo: c.redirectTo };
	if (c.type === 'create_category' && text(c.name) && text(c.groupId, 128) && kinds.includes(c.kind))
		return { type: c.type, id: c.id, name: c.name.trim(), groupId: c.groupId, kind: c.kind };
	if (['create_group', 'rename_group'].includes(c.type) && text(c.name)) return { type: c.type, id: c.id, name: c.name.trim() };
	if (c.type === 'archive_group') return { type: c.type, id: c.id };
	throw Error('Invalid category command');
}
const order = (rows) => Math.max(0, ...rows.map((r) => r.sortOrder ?? 0)) + 1;
function assertGroupName(groups, id, name) {
	if (groups.some((g) => g.id !== id && norm(g.name) === norm(name))) throw Error('Ambiguous group name');
}
function groupChange(model, c) {
	const before = model.groups.find((g) => g.id === c.id);
	let after;
	if (c.type === 'create_group') {
		if (before) throw Error('Invalid duplicate group ID');
		assertGroupName(model.groups, c.id, c.name);
		after = { id: c.id, name: c.name, archived: false, sortOrder: order(model.groups) };
	} else {
		if (!before || before.archived) throw Error('Unknown or archived group');
		if (c.type === 'rename_group') {
			assertGroupName(model.groups, c.id, c.name);
			after = { ...before, name: c.name };
		} else {
			if (model.categories.some((cat) => cat.groupId === c.id && !cat.archived)) throw Error('Invalid group with active categories');
			after = { ...before, archived: true };
		}
	}
	return { group: { before, after } };
}
function activeGroup(model, id) {
	if (!model.groups.some((g) => g.id === id && !g.archived)) throw Error('Invalid active group');
}
export function applyCommand(snapshot, c) {
	const model = { ...snapshot, version: 1 };
	validateCatalog(model);
	if (['create_group', 'rename_group', 'archive_group'].includes(c.type)) return groupChange(model, c);
	const before = model.categories.find((cat) => cat.id === c.id);
	let candidate;
	switch (c.type) {
		case 'create_category': {
			activeGroup(model, c.groupId);
			if (before) throw Error('Invalid duplicate category ID');
			const after = {
				id: c.id,
				name: c.name,
				groupId: c.groupId,
				kind: c.kind,
				archived: false,
				sortOrder: order(model.categories),
				aliases: [],
				legacyKeys: [c.name],
			};
			validateCatalog({ ...model, categories: [...model.categories, after] });
			return { category: { before, after } };
		}
		case 'rename':
			candidate = renameCategory(model, c.id, c.name, c);
			break;
		case 'move':
			activeGroup(model, c.groupId);
			candidate = moveCategory(model, c.id, c.groupId);
			break;
		case 'archive': {
			if (c.redirectTo && model.categories.find((cat) => cat.id === c.redirectTo)?.kind !== before?.kind)
				throw Error('Invalid redirect between category kinds');
			candidate = archiveCategory(model, c.id, c.redirectTo);
			break;
		}
		default:
			throw Error('Invalid category command');
	}
	let after = candidate.categories.find((cat) => cat.id === c.id);
	// Legacy clients write the current label. Reserve its exact key even after a later rename.
	if (c.type === 'rename' && !after.legacyKeys.includes(after.name)) after = { ...after, legacyKeys: [...after.legacyKeys, after.name] };
	return { category: { before, after } };
}
