import { requireSinglePrincipal, scopeQuery } from '../../common/legacy-scope.mjs';
import { sha256 } from '../../common/hash.mjs';
import { normalizeStackDocument, mergeStacks } from '../domain/stacks.mjs';
const key = 'supplement-stacks';
const stable = (v) =>
	Array.isArray(v)
		? v.map(stable)
		: v && typeof v === 'object'
			? Object.fromEntries(
					Object.keys(v)
						.sort()
						.map((k) => [k, stable(v[k])]),
				)
			: v;
const equal = (a, b) => JSON.stringify(stable(a)) === JSON.stringify(stable(b));
export async function snapshot(db, principal, scope) {
	const [owner, rows] = await db.batch([db.prepare(scopeQuery), db.prepare('SELECT doc,modified FROM web_settings WHERE key=?').bind(key)]);
	requireSinglePrincipal(scope, owner.results, principal);
	const row = rows.results[0];
	const modified = row?.modified ?? 0;
	if (!Number.isFinite(modified) || modified < 0) throw Error('Invalid stored stack revision');
	const raw = row?.doc ?? null,
		doc = normalizeStackDocument(raw === null ? {} : JSON.parse(raw));
	return { raw, modified, doc, token: await sha256(JSON.stringify([key, raw, modified])) };
}
async function cas(db, principal, old, doc, modified) {
	const result = await db
		.prepare(
			'INSERT INTO web_settings(key,doc,modified) SELECT ?,?,? WHERE (SELECT COUNT(*) FROM finance_catalog_revision)=1 AND EXISTS(SELECT 1 FROM finance_catalog_revision WHERE account_id=?) AND ((? IS NULL AND NOT EXISTS(SELECT 1 FROM web_settings WHERE key=?)) OR EXISTS(SELECT 1 FROM web_settings WHERE key=? AND doc=? AND modified=?)) ON CONFLICT(key) DO UPDATE SET doc=excluded.doc,modified=excluded.modified WHERE web_settings.doc=? AND web_settings.modified=?',
		)
		.bind(key, JSON.stringify(doc), modified, principal, old.raw, key, key, old.raw, old.modified, old.raw, old.modified)
		.run();
	return result.meta.changes === 1;
}
const legacyDTO = (s) => ({ key, doc: s.doc, modified: s.modified, token: s.token });
export async function readStacks(db, principal, scope) {
	const s = await snapshot(db, principal, scope);
	return { stacks: s.doc.stacks, modified: s.modified, token: s.token };
}
export async function readLegacyStacks(db, principal, scope) {
	return legacyDTO(await snapshot(db, principal, scope));
}
export async function writeStacks(db, principal, scope, input) {
	if (!input || typeof input.expectedToken !== 'string') throw Error('Invalid supplement stacks');
	const old = await snapshot(db, principal, scope);
	const doc = { ...old.doc, stacks: mergeStacks(old.doc, input.stacks) };
	if (equal(old.doc, doc)) return { status: 'applied', modified: old.modified };
	if (input.expectedToken !== old.token) return { status: 'stale' };
	const modified = Math.max(Date.now(), Math.floor(old.modified) + 1);
	return (await cas(db, principal, old, doc, modified)) ? { status: 'applied', modified } : { status: 'stale' };
}
export async function writeLegacyStacks(db, principal, scope, input, modified, expected) {
	if (typeof modified !== 'number' || !Number.isFinite(modified) || modified <= 0 || modified > Date.now() + 86400000)
		throw Error('Invalid supplement stacks');
	if (!Array.isArray(input?.stacks)) throw Error('Invalid supplement stacks');
	const incoming = normalizeStackDocument(input),
		old = await snapshot(db, principal, scope);
	const doc = { ...old.doc, ...incoming, stacks: mergeStacks(old.doc, incoming.stacks) };
	if (equal(old.doc, doc)) return { saved: true, ...legacyDTO(old) };
	// Legacy initial import is safe; updates require the exact read token, not wall-clock ordering.
	if ((old.raw !== null && expected !== old.token) || modified <= old.modified) throw Error('Stack revision required');
	if (!(await cas(db, principal, old, doc, modified))) throw Error('Stack revision conflict');
	return { saved: true, ...legacyDTO(await snapshot(db, principal, scope)) };
}
