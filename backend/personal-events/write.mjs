import { eventIdentityHash, identityPredicate, identityWrite } from './identity.mjs';
import { scopeQuery, requireSinglePrincipal } from '../common/legacy-scope.mjs';
import { sha256 } from '../common/hash.mjs';
import { civilDay } from '../common/civil-date.mjs';
import { evCleanEntry, evApply } from '../bloom-foods/legacy/personal.mjs';

export const personalToken = (row, principal) => sha256(JSON.stringify([principal, row?.doc ?? '{}', row?.modified ?? 0]));
export const typeToken = async (log, types, principal) =>
	sha256(JSON.stringify([await personalToken(log, principal), types?.doc ?? '{}', types?.modified ?? 0]));
export function personalDocument(row) {
	const doc = row ? JSON.parse(row.doc) : {};
	if (!doc || typeof doc !== 'object' || Array.isArray(doc)) throw Error('Invalid personal event document');
	const all = doc.entries ?? [];
	if (
		!Array.isArray(all) ||
		all.some((e) => !e || typeof e.id !== 'string' || !civilDay(e.day)) ||
		new Set(all.map((e) => e.id)).size !== all.length
	)
		throw Error('Invalid personal event document');
	return { ...doc, entries: all };
}
export async function writePersonalEvent(db, principal, scope, input) {
	if (
		!input ||
		!/^[-\w]{8,80}$/.test(input.requestId ?? '') ||
		!['add', 'update', 'remove'].includes(input.type) ||
		!/^[a-f0-9]{64}$/.test(input.expectedToken ?? '')
	)
		throw Error('Invalid personal event command');
	const id = input.type === 'add' ? input.requestId : input.id;
	if (typeof id !== 'string' || !id || id.length > 80) throw Error('Invalid personal event ID');
	const requestId = input.requestId,
		fp = await sha256(JSON.stringify(input)),
		receipt = db.prepare('SELECT fingerprint,result FROM personal_event_v2_receipts WHERE request_id=?').bind(requestId);
	const [owners, prior, rows, typeRows, identities] = await db.batch([
		db.prepare(scopeQuery),
		receipt,
		db.prepare("SELECT doc,modified FROM web_settings WHERE key='private-log'"),
		db.prepare("SELECT doc,modified FROM web_settings WHERE key='event-types'"),
		db.prepare('SELECT * FROM personal_event_identity WHERE id=?').bind(id),
	]);
	requireSinglePrincipal(scope, owners.results, principal);
	const answer = (r) => (r.fingerprint === fp ? JSON.parse(r.result) : { status: 'conflict' });
	if (prior.results[0]) return answer(prior.results[0]);
	const source = rows.results[0];
	if ((await personalToken(source, principal)) !== input.expectedToken) return { status: 'stale' };
	const typeRow = typeRows.results[0];
	if (input.expectedTypeToken != null && (await typeToken(source, typeRow, principal)) !== input.expectedTypeToken)
		return { status: 'stale' };
	const doc = personalDocument(source),
		entries = [...doc.entries];
	const identity = identities.results[0];
	if (identity?.deleted) return { status: 'stale' };
	let identityNext = null;
	const found = entries.findIndex((e) => e.id === id);
	if (input.type === 'add') {
		if (found >= 0 || !input.entry || (input.entry.id && input.entry.id !== id)) return { status: 'conflict' };
		if (identity) return { status: 'conflict' };
		const clean = { id, ...evCleanEntry(input.entry, false) };
		entries.push(clean);
		identityNext = { id, created_hash: await eventIdentityHash(clean, id), deleted: 0 };
	} else {
		if (found < 0) return { status: 'stale' };
		if (input.type === 'update') {
			if (!input.patch || typeof input.patch !== 'object') throw Error('Invalid personal event patch');
			entries[found] = evApply(entries[found], evCleanEntry(input.patch, true));
		} else {
			entries.splice(found, 1);
			identityNext = { id, created_hash: identity?.created_hash ?? null, deleted: 1 };
		}
	}
	const previousType = found >= 0 ? doc.entries[found].type : null;
	const nextType = input.type === 'remove' ? null : entries.find((e) => e.id === id)?.type;
	const typeChanged = !!nextType && nextType !== previousType;
	if (typeChanged && nextType !== 'incontro') {
		const types = typeRow ? JSON.parse(typeRow.doc) : {};
		if (!Array.isArray(types.types) || !types.types.some((t) => t.id === nextType && !t.archived))
			throw Error('Invalid personal event type');
	}
	const next = JSON.stringify({ ...doc, entries });
	if (next.length > 400000) throw Error('Invalid personal event size');
	const stamp = Math.max(Date.now(), Number(source?.modified ?? 0) + 1),
		gate = crypto.randomUUID(),
		result = { status: 'applied', id };
	let predicate = source
		? "EXISTS(SELECT 1 FROM web_settings WHERE key='private-log' AND doc IS ? AND modified IS ?)"
		: "NOT EXISTS(SELECT 1 FROM web_settings WHERE key='private-log')";
	const args = source ? [source.doc, source.modified] : [];
	if (typeChanged || input.expectedTypeToken != null) {
		predicate += typeRow
			? " AND EXISTS(SELECT 1 FROM web_settings WHERE key='event-types' AND doc IS ? AND modified IS ?)"
			: " AND NOT EXISTS(SELECT 1 FROM web_settings WHERE key='event-types')";
		if (typeRow) args.push(typeRow.doc, typeRow.modified);
	}
	const identityCheck = identityPredicate(id, identity);
	predicate += ' AND ' + identityCheck.sql;
	args.push(...identityCheck.args);
	const guard = 'EXISTS(SELECT 1 FROM personal_event_v2_receipts WHERE request_id=? AND gate=?)';
	const steps = [
		db
			.prepare(
				'INSERT OR IGNORE INTO personal_event_v2_receipts(request_id,fingerprint,result,gate) SELECT ?,?,?,? WHERE (SELECT COUNT(*) FROM finance_catalog_revision)=1 AND EXISTS(SELECT 1 FROM finance_catalog_revision WHERE account_id=?) AND ' +
					predicate,
			)
			.bind(requestId, fp, JSON.stringify(result), gate, principal, ...args),
		db
			.prepare(
				"INSERT INTO web_settings(key,doc,modified) SELECT 'private-log',?,? WHERE " +
					guard +
					' ON CONFLICT(key) DO UPDATE SET doc=excluded.doc,modified=excluded.modified',
			)
			.bind(next, stamp, requestId, gate),
	];
	if (identityNext) steps.push(identityWrite(db, identityNext, guard, requestId, gate));
	await db.batch(steps);
	const saved = await receipt.first();
	return saved ? answer(saved) : { status: 'stale' };
}
