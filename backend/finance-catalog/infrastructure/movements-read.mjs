import { readTransferContexts, editToken } from '../../finance-ledger/infrastructure/transfer-context.mjs';
import { storedCivilDay } from '../../common/civil-date.mjs';
import { destinationView } from '../../finance-routing/view.mjs';
import { semanticMovementType, allowedCategoryKinds } from '../../finance-ledger/domain/movement-kind.mjs';
import { unlinked, safeExtra, referenceSafe } from '../../common/ledger-link-sql.mjs';
import { fingerprintSQL, fingerprintJoins, sha256 } from './movement-fingerprint.mjs';
import { summaryQueries, catalogSummary } from './catalog-summary.mjs';
import { civilDay, requireSinglePrincipal, scopeQuery } from './ledger-scope.mjs';
function parseCursor(cursor) {
	if (cursor == null) return null;
	const m = /^(20\d\d-\d\d-\d\d):(\d+)$/.exec(cursor);
	if (!m) throw Error('Invalid cursor');
	const row = Number(m[2]);
	if (!Number.isSafeInteger(row) || row < 1) throw Error('Invalid cursor');
	return { date: civilDay(m[1]), row };
}
// The existing ledger read is keyset-paginated. Apply every filter in SQL
// before LIMIT, otherwise a first-page-only search hides valid older rows.
const semanticTypes = new Set(['Spesa', 'Entrata', 'Rimborso', 'Trasferimento', 'Investimento', 'Da verificare']);
const semanticTypeSQL = `CASE WHEN m.movement_type='Spesa' AND ROUND(m.amount*100)>0 THEN 'Rimborso' ELSE m.movement_type END`;
// SQLite lower() is ASCII-only. Cover the accented Italian letters supported
// by the previous web search; keep accent significance and literal %, _ etc.
const searchText = `COALESCE(m.description,'') || ' ' || COALESCE(m.merchant,'') || ' ' || COALESCE(c.name,'') || ' ' || COALESCE(link.label_at_write,m.category,'')`;
const searchSQL = [...'ÀÈÉÌÒÓÙ'].reduce((sql, c) => `replace(${sql},'${c}','${c.toLowerCase()}')`, `lower(${searchText})`);
export async function listMovements(
	db,
	principal,
	{ from, to, categoryId = null, cursor = null, limit = 50, q = null, type = null },
	scope,
) {
	if (scope !== 'single-principal') throw Error('Unverified ledger scope');
	civilDay(from);
	civilDay(to);
	if (from >= to) throw Error('Invalid period');
	if (!Number.isSafeInteger(limit) || limit < 1 || limit > 100) throw Error('Invalid limit');
	if (categoryId !== null && (typeof categoryId !== 'string' || !categoryId.trim() || categoryId.length > 128))
		throw Error('Invalid category ID');
	if (q !== null && (typeof q !== 'string' || q.length > 256)) throw Error('Invalid search');
	if (type !== null && !semanticTypes.has(type)) throw Error('Invalid movement type');
	const search = q?.trim().toLocaleLowerCase('it-IT');
	const after = parseCursor(cursor),
		args = [principal, principal, from, to];
	let conditions = 'm.actual_date>=? AND m.actual_date<?';
	if (categoryId !== null) {
		conditions += ' AND link.category_id=?';
		args.push(categoryId);
	}
	if (search) {
		conditions += ` AND instr(${searchSQL},?)>0`;
		args.push(search);
	}
	if (type !== null) {
		conditions += ` AND (${semanticTypeSQL})=?`;
		args.push(type);
	}
	if (after) {
		conditions += ' AND (substr(m.actual_date,1,10)<? OR (substr(m.actual_date,1,10)=? AND m.source_row<?))';
		args.push(after.date, after.date, after.row);
	}
	const [owners, result, groups, categories, planState] = await db.batch([
		db.prepare(scopeQuery),
		db
			.prepare(
				`SELECT m.source_row,m.actual_date,m.account,m.status,m.movement_type,m.category,m.transfer_id,m.counterparty_account,m.source_name,m.amount,m.competence_months,COALESCE(policy.treatment,'auto') treatment,COALESCE(policy.recovery_json,'[]') recovery_json,COALESCE(m.description,'') description,COALESCE(m.merchant,'') merchant,
 CASE WHEN typeof(m.amount) IN ('integer','real') THEN CAST(ROUND(m.amount*100) AS INTEGER) ELSE NULL END cents,
 link.category_id,link.label_at_write,link.provenance,c.name,c.archived,${fingerprintSQL} fingerprint,(${unlinked}) unlinked,(${referenceSafe}) reference_safe,(${safeExtra}) safe_extra FROM movements m ${fingerprintJoins} LEFT JOIN finance_categories_v2 c ON c.account_id=link.account_id AND c.id=link.category_id WHERE ${conditions} ORDER BY substr(m.actual_date,1,10) DESC,m.source_row DESC LIMIT ?`,
			)
			.bind(...args, limit + 1),
		...summaryQueries(db, principal),
		db.prepare('SELECT document FROM finance_plans_v2_state WHERE id=1'),
	]);
	requireSinglePrincipal(scope, owners.results, principal);
	const slice = result.results.slice(0, limit),
		state = planState.results[0] ? JSON.parse(planState.results[0].document) : {};
	const transfers = await readTransferContexts(
		db,
		principal,
		slice.filter((r) => r.movement_type === 'Trasferimento'),
	);
	const rows = await Promise.all(
		slice.map(async (r) => {
			if (!Number.isSafeInteger(r.cents) || !Number.isSafeInteger(r.source_row)) throw Error('Invalid ledger values');
			return {
				row: r.source_row,
				date: storedCivilDay(r.actual_date),
				account: r.account,
				status: r.status,
				type: semanticMovementType(r.movement_type, r.cents),
				storageType: r.movement_type,
				allowedCategoryKinds: allowedCategoryKinds(r.movement_type, r.cents),
				amountCents: r.cents,
				description: r.description,
				merchant: r.merchant,
				categoryId: r.category_id ?? null,
				categoryName: r.name ?? r.category ?? '',
				historicalCategory: r.label_at_write ?? r.category ?? '',
				archived: Boolean(r.archived),
				provenance: r.provenance ?? null,
				versionToken: await editToken(r, transfers.get(r.source_row)),
				pairedTransfer: !!transfers.get(r.source_row)?.mirror,
				routing: destinationView(state, r),
				editable:
					r.movement_type === 'Trasferimento'
						? Boolean(transfers.get(r.source_row)?.valid)
						: Boolean(r.unlinked) && ['Spesa', 'Entrata', 'Rimborso', 'Investimento', 'Da verificare'].includes(r.movement_type),
			};
		}),
	);
	const last = rows.at(-1);
	return {
		version: 2,
		revision: owners.results[0].revision,
		catalog: catalogSummary(groups, categories),
		rows,
		nextCursor: result.results.length > limit && last ? `${last.date}:${last.row}` : null,
	};
}
