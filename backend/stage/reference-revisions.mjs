import { sha256 } from '../common/hash.mjs';
import { romeDay } from '../common/civil-date.mjs';
import { scopeQuery, requireSinglePrincipal } from '../common/legacy-scope.mjs';
// Same areas as the deployed revision-read110 contract. DB triggers cover
// both the new services and older writers, and roll back with their transaction.
const groups = { food: ['web_food_diary'], bloom: ['web_bloom_collections', 'web_bloom_items', 'web_bloom_app'] };
export function referenceRevisionStatements() {
	const sql = ['CREATE TABLE IF NOT EXISTS lo_revision110 (area TEXT PRIMARY KEY, rev INTEGER NOT NULL)'];
	for (const [area, tables] of Object.entries(groups)) {
		sql.push("INSERT OR IGNORE INTO lo_revision110(area,rev) VALUES('" + area + "',1)");
		for (const table of tables)
			for (const event of ['INSERT', 'DELETE', 'UPDATE'])
				sql.push(
					`CREATE TRIGGER IF NOT EXISTS lo110_${table}_${event} AFTER ${event} ON ${table} BEGIN UPDATE lo_revision110 SET rev=rev+1 WHERE area='${area}'; END;`,
				);
	}
	return sql;
}
export async function legacyReferenceRevisions(db, principal, scope, origin) {
	const [owners, rows] = await db.batch([
		db.prepare(scopeQuery),
		db.prepare("SELECT area,rev FROM lo_revision110 WHERE area IN ('food','bloom')"),
	]);
	requireSinglePrincipal(scope, owners.results, principal);
	if (rows.results.length !== 2 || rows.results.some((r) => !Number.isSafeInteger(r.rev) || r.rev < 1))
		throw Error('Reference revision unavailable');
	return {
		...Object.fromEntries(rows.results.map((r) => [r.area, r.rev])),
		day: romeDay(),
		scope: await sha256('lifeos-references-110|synthetic-stage|' + origin + '|' + principal),
	};
}
