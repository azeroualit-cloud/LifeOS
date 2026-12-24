import { requireSinglePrincipal, scopeQuery } from '../common/legacy-scope.mjs';
const text = (v, max, required = false) => {
	if (typeof v !== 'string' || v.length > max || (required && !v.trim())) throw Error('Invalid alert log field');
	return v;
};
function normalize(v) {
	if (
		!v ||
		typeof v !== 'object' ||
		Array.isArray(v) ||
		typeof v.at !== 'string' ||
		!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d{3})?Z$/.test(v.at)
	)
		throw Error('Invalid alert log entry');
	const d = new Date(v.at);
	if (!Number.isFinite(d.getTime()) || d.toISOString().slice(0, 19) !== v.at.slice(0, 19)) throw Error('Invalid alert log date');
	return [text(v.id, 80, true), text(v.rule, 80), d.toISOString(), text(v.title, 160), text(v.body, 600)];
}
export async function writeAlertLog(db, principal, scope, list) {
	if (!Array.isArray(list) || list.length > 100) throw Error('Invalid alert log');
	const rows = list.map(normalize);
	const owner = await db.prepare(scopeQuery).all();
	requireSinglePrincipal(scope, owner.results, principal);
	// The NOT NULL constraint aborts the entire batch if a retry uses the same ID with different content.
	const sql =
		'INSERT INTO web_alert_log(id,rule,at,title,body) VALUES(?,?,?,?,?) ON CONFLICT(id) DO UPDATE SET title=CASE WHEN web_alert_log.rule=excluded.rule AND web_alert_log.at=excluded.at AND web_alert_log.title=excluded.title AND web_alert_log.body=excluded.body THEN web_alert_log.title ELSE NULL END';
	await db.batch([
		...rows.map((r) => db.prepare(sql).bind(...r)),
		db.prepare('DELETE FROM web_alert_log WHERE id NOT IN (SELECT id FROM web_alert_log ORDER BY at DESC,id DESC LIMIT 500)'),
	]);
	return { saved: rows.length };
}
export async function legacyAlertLog(db, principal, scope, rawLimit) {
	const n = Number(rawLimit ?? 100);
	if (!Number.isFinite(n)) throw Error('Invalid alert limit');
	const [owners, rows] = await db.batch([
		db.prepare(scopeQuery),
		db
			.prepare('SELECT id,rule,at,title,body FROM web_alert_log ORDER BY at DESC,id DESC LIMIT ?')
			.bind(Math.min(500, Math.max(1, Math.floor(n)))),
	]);
	requireSinglePrincipal(scope, owners.results, principal);
	return { entries: rows.results };
}
