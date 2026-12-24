import { requireSinglePrincipal, scopeQuery } from './legacy-scope.mjs';
import { sha256 } from './hash.mjs';
import { stableJSON } from './canonical-json.mjs';
export const settingEqual = (a, b) => stableJSON(a) === stableJSON(b);
export async function readVersionedSetting(db, principal, scope, key, { catalogBound = false } = {}) {
	const [owner, rows] = await db.batch([db.prepare(scopeQuery), db.prepare('SELECT doc,modified FROM web_settings WHERE key=?').bind(key)]);
	requireSinglePrincipal(scope, owner.results, principal);
	const r = rows.results[0],
		modified = r?.modified ?? 0,
		raw = r?.doc ?? null;
	if (!Number.isFinite(modified) || modified < 0) throw Error('Invalid settings revision');
	const doc = raw === null ? {} : JSON.parse(raw);
	if (!doc || typeof doc !== 'object' || Array.isArray(doc)) throw Error('Invalid settings document');
	const catalogRevision = owner.results[0].revision;
	return {
		key,
		doc,
		modified,
		raw,
		catalogRevision,
		token: await sha256(JSON.stringify([principal, key, raw, modified, ...(catalogBound ? [catalogRevision] : [])])),
	};
}
export async function compareAndSetSetting(db, principal, old, doc, modified, { catalogBound = false } = {}) {
	const guard =
		'(SELECT COUNT(*) FROM finance_catalog_revision)=1 AND EXISTS(SELECT 1 FROM finance_catalog_revision WHERE account_id=?' +
		(catalogBound ? ' AND revision=?' : '') +
		')';
	const result = await db
		.prepare(
			'INSERT INTO web_settings(key,doc,modified) SELECT ?,?,? WHERE ' +
				guard +
				' AND ((? IS NULL AND NOT EXISTS(SELECT 1 FROM web_settings WHERE key=?)) OR EXISTS(SELECT 1 FROM web_settings WHERE key=? AND doc=? AND modified=?)) ON CONFLICT(key) DO UPDATE SET doc=excluded.doc,modified=excluded.modified WHERE web_settings.doc=? AND web_settings.modified=?',
		)
		.bind(
			old.key,
			JSON.stringify(doc),
			modified,
			principal,
			...(catalogBound ? [old.catalogRevision] : []),
			old.raw,
			old.key,
			old.key,
			old.raw,
			old.modified,
			old.raw,
			old.modified,
		)
		.run();
	return result.meta.changes === 1;
}
