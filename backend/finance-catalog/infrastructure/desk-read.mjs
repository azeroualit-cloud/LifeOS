import { civilDay } from '../../common/civil-date.mjs';
import { unlinked } from '../../common/ledger-link-sql.mjs';
import { requireSinglePrincipal, scopeQuery } from './ledger-scope.mjs';
import { fingerprintSQL, fingerprintJoins, sha256 } from './movement-fingerprint.mjs';
export async function readDesk(db, principal, scope, from, to, after = 0, shifts = false) {
	civilDay(from);
	civilDay(to);
	if (from > to || !Number.isSafeInteger(after) || after < 0) throw Error('Invalid Desk range');
	const query = shifts
		? db.prepare('SELECT day,kind FROM os_shifts WHERE day BETWEEN ? AND ? ORDER BY day').bind(from, to)
		: db
				.prepare(
					`SELECT m.source_row,m.actual_date,m.budget_date,m.description,m.amount,m.account,m.category historicalCategory,m.movement_type,m.counterparty_account,m.merchant,m.competence_months,m.budget_month,m.competence_end,m.monthly_share,m.status,m.notes,link.category_id categoryId,COALESCE(c.name,m.category) category,(${unlinked}) editable,${fingerprintSQL} fingerprint FROM movements m ${fingerprintJoins} LEFT JOIN finance_categories_v2 c ON c.account_id=link.account_id AND c.id=link.category_id WHERE m.actual_date BETWEEN ? AND ? AND m.source_row>? ORDER BY m.source_row LIMIT 1001`,
				)
				.bind(principal, principal, from, to, after);
	const [owner, result] = await db.batch([db.prepare(scopeQuery), query]);
	requireSinglePrincipal(scope, owner.results, principal);
	const more = !shifts && result.results.length > 1000;
	const rows = shifts
		? result.results
		: await Promise.all(
				result.results
					.slice(0, 1000)
					.map(async ({ fingerprint, editable, ...r }) => ({
						...r,
						editable: !!editable && r.movement_type === 'Spesa',
						versionToken: await sha256(fingerprint),
					})),
			);
	return { rows, more, revision: owner.results[0].revision };
}
