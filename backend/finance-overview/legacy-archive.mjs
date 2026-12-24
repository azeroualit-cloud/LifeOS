import { scopeQuery, requireSinglePrincipal } from '../common/legacy-scope.mjs';
// Export is a raw historical representation; never rewrite labels from the
// current catalog. The UI read model separately joins stable category IDs.
export async function financeRaw(db, principal, scope, offset) {
	const n = Number(offset);
	if (!Number.isInteger(n) || n < 0 || n > 100000 || n % 50 !== 0) throw Error('Invalid archive page');
	const [owners, rows] = await db.batch([
		db.prepare(scopeQuery),
		db.prepare('SELECT * FROM movements ORDER BY source_row LIMIT 50 OFFSET ?').bind(n),
	]);
	requireSinglePrincipal(scope, owners.results, principal);
	return { movements: rows.results };
}
export async function financeMeta(db, principal, scope) {
	const [owners, count, extras, config, snapshots, events] = await db.batch([
		db.prepare(scopeQuery),
		db.prepare('SELECT COUNT(*) AS total FROM movements'),
		db.prepare('SELECT * FROM extraordinary ORDER BY source_row'),
		db.prepare('SELECT sheet,row_number,values_json FROM source_rows ORDER BY sheet,row_number'),
		db.prepare('SELECT * FROM account_balance_snapshots ORDER BY id'),
		db.prepare('SELECT * FROM account_balance_events ORDER BY id'),
	]);
	requireSinglePrincipal(scope, owners.results, principal);
	return {
		total: count.results[0].total,
		extras: extras.results,
		config: config.results,
		bankSnapshots: snapshots.results,
		bankEvents: events.results,
	};
}
