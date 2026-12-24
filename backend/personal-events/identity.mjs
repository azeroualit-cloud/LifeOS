import { sha256 } from '../common/hash.mjs';
import { evCleanEntry, evApply, evStr } from '../bloom-foods/legacy/personal.mjs';
export const eventIdentityHash = (entry, id) => sha256(JSON.stringify({ id, ...evCleanEntry(entry, false) }));
export const identityPredicate = (id, row) =>
	row
		? {
				sql: 'EXISTS(SELECT 1 FROM personal_event_identity WHERE id=? AND created_hash IS ? AND deleted IS ?)',
				args: [id, row.created_hash, row.deleted],
			}
		: { sql: 'NOT EXISTS(SELECT 1 FROM personal_event_identity WHERE id=?)', args: [id] };
export const identityWrite = (db, row, guard, rid, token) =>
	db
		.prepare(
			'INSERT INTO personal_event_identity(id,created_hash,deleted) SELECT ?,?,? WHERE ' +
				guard +
				' ON CONFLICT(id) DO UPDATE SET created_hash=COALESCE(personal_event_identity.created_hash,excluded.created_hash),deleted=excluded.deleted',
		)
		.bind(row.id, row.created_hash ?? null, row.deleted, rid, token);
export async function legacyEntryOps(doc, identities, ops) {
	if (!Array.isArray(ops) || !ops.length || ops.length > 100) throw Error('Invalid personal event operations');
	const entries = structuredClone(doc.entries),
		states = new Map(identities),
		changes = new Map(),
		missing = [],
		touched = new Set();
	const update = (id, row) => {
		states.set(id, row);
		changes.set(id, row);
	};
	for (const o of ops) {
		const id = evStr(o?.op === 'add' ? o.entry?.id : o?.id, 80);
		if (!id || !['add', 'update', 'remove'].includes(o?.op)) throw Error('Invalid personal event operation');
		touched.add(id);
		const index = entries.findIndex((e) => e.id === id),
			identity = states.get(id);
		if (o.op === 'add') {
			if (identity?.deleted) throw Error('Personal event was deleted');
			const clean = { id, ...evCleanEntry(o.entry, false) },
				hash = await eventIdentityHash(clean, id);
			if (index >= 0) {
				if (identity?.created_hash && identity.created_hash !== hash) throw Error('Conflicting add');
				if (!identity?.created_hash) {
					if ((await eventIdentityHash(entries[index], id)) !== hash) throw Error('Conflicting add');
					update(id, { id, created_hash: hash, deleted: 0 });
				}
			} else {
				if (identity) throw Error('Personal event identity is unavailable');
				entries.push(clean);
				update(id, { id, created_hash: hash, deleted: 0 });
			}
		} else if (o.op === 'update') {
			if (index < 0 || identity?.deleted) {
				missing.push(id);
				continue;
			}
			entries[index] = evApply(entries[index], evCleanEntry(o.patch ?? {}, true));
		} else {
			if (index < 0) missing.push(id);
			else entries.splice(index, 1);
			if (!identity?.deleted) update(id, { id, created_hash: identity?.created_hash ?? null, deleted: 1 });
		}
	}
	return { doc: { ...doc, entries }, changes: [...changes.values()], touched: [...touched], missing };
}
