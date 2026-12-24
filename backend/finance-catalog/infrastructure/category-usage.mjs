import { requireSinglePrincipal, scopeQuery } from '../../common/legacy-scope.mjs';
import { romeDay } from '../../common/civil-date.mjs';
export async function readCategoryUsage(db, principal, scope, today = romeDay()) {
	const d = new Date(today + 'T12:00:00Z');
	d.setUTCFullYear(d.getUTCFullYear() - 3);
	const from = d.toISOString().slice(0, 10);
	const [owners, rows] = await db.batch([
		db.prepare(scopeQuery),
		db
			.prepare(
				`SELECT c.id categoryId,COALESCE(c.name,'Non riconciliata') shown,COALESCE(m.category,'') raw,COALESCE(m.movement_type,'') type,COUNT(*) n,MIN(m.actual_date) first,MAX(m.actual_date) last
  FROM movements m LEFT JOIN finance_movement_category_v2 link ON link.account_id=? AND link.movement_source_row=m.source_row LEFT JOIN finance_categories_v2 c ON c.account_id=link.account_id AND c.id=link.category_id
  WHERE m.actual_date>=? GROUP BY c.id,c.name,m.category,m.movement_type ORDER BY (c.id IS NULL) DESC,n DESC,shown,raw,type LIMIT 5001`,
			)
			.bind(principal, from),
	]);
	requireSinglePrincipal(scope, owners.results, principal);
	if (rows.results.length > 5000) throw Error('Category usage capacity');
	return { rows: rows.results, from, catalogRevision: owners.results[0].revision };
}
