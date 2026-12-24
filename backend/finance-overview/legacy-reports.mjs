import { scopeQuery, requireSinglePrincipal } from '../common/legacy-scope.mjs';
import { unlinked } from '../common/ledger-link-sql.mjs';
const validMonth = (m) => typeof m === 'string' && /^20\d\d-(0[1-9]|1[0-2])$/.test(m);
const index = (m) => Number(m.slice(0, 4)) * 12 + Number(m.slice(5));
const next = (m) => new Date(Date.UTC(Number(m.slice(0, 4)), Number(m.slice(5)), 1)).toISOString().slice(0, 10);
export async function nativeSpending(db, principal, scope, first, last) {
	if (!validMonth(first) || !validMonth(last) || first > last || index(last) - index(first) >= 60) throw Error('Invalid period');
	const [owners, rows] = await db.batch([
		db.prepare(scopeQuery),
		db
			.prepare(
				`SELECT m.actual_date date,m.amount,m.movement_type type,COALESCE(c.name,NULLIF(m.category,''),'Da classificare') displayCategory FROM movements m LEFT JOIN finance_movement_category_v2 link ON link.movement_source_row=m.source_row AND link.account_id=? LEFT JOIN finance_categories_v2 c ON c.account_id=link.account_id AND c.id=link.category_id WHERE m.status='Eseguito' AND m.amount<0 AND m.movement_type IS NOT 'Entrata' AND m.description IS NOT NULL AND m.description<>'' AND m.actual_date>=? AND m.actual_date<? ORDER BY m.source_row`,
			)
			.bind(principal, first + '-01', next(last)),
	]);
	requireSinglePrincipal(scope, owners.results, principal);
	return { transactions: rows.results };
}
export async function nativeMovementIdentity(db, principal, scope, input) {
	const id = input?.id,
		row = input?.row;
	let query;
	if (typeof id === 'string' && /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i.test(id))
		query = db.prepare('SELECT source_row FROM movements WHERE import_id=? LIMIT 2').bind('APP-' + id);
	else if (Number.isSafeInteger(row) && row >= 2) query = db.prepare('SELECT source_row FROM movements WHERE source_row=?').bind(row);
	else throw Error('Invalid movement identity');
	const [owners, rows] = await db.batch([db.prepare(scopeQuery), query]);
	requireSinglePrincipal(scope, owners.results, principal);
	if (rows.results.length > 1) throw Error('Ambiguous movement identity');
	return { row: rows.results[0]?.source_row ?? 0 };
}
export async function nativePlanMovements(db, principal, scope, month, today) {
	if (!validMonth(month)) throw Error('Invalid period');
	const [owners, rows] = await db.batch([
		db.prepare(scopeQuery),
		db
			.prepare(
				`SELECT m.source_row row,m.description name,m.actual_date date,CAST(ROUND(-m.amount*100) AS INTEGER) amountCents FROM movements m LEFT JOIN finance_movement_category_v2 link ON link.movement_source_row=m.source_row AND link.account_id=? LEFT JOIN movement_budget_policies p ON p.movement_source_row=m.source_row WHERE m.account='Trade Republic' AND m.status='Eseguito' AND m.movement_type='Spesa' AND m.amount<0 AND m.actual_date>=? AND m.actual_date<? AND m.actual_date<=? AND link.category_id IS NOT NULL AND COALESCE(p.treatment,'auto')<>'recovery' AND ${unlinked} AND (? >= ? OR p.treatment='savings' OR COALESCE(p.treatment,'auto')='auto' AND EXISTS(SELECT 1 FROM finance_budget_roles_v2 r WHERE r.account_id=link.account_id AND r.category_id=link.category_id AND r.role='savings')) ORDER BY m.actual_date DESC,m.source_row DESC LIMIT 100`,
			)
			.bind(principal, month + '-01', next(month), today, month, today.slice(0, 7)),
	]);
	requireSinglePrincipal(scope, owners.results, principal);
	if (rows.results.some((r) => !Number.isSafeInteger(r.amountCents) || !r.name)) throw Error('Invalid movement');
	return { movements: rows.results };
}
