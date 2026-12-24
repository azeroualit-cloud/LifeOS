import { fingerprintSQL, fingerprintJoins, sha256 } from '../../finance-catalog/infrastructure/movement-fingerprint.mjs';
import { referenceSafe } from '../../common/ledger-link-sql.mjs';
// Transfer lineage is explicit when an ID exists. Only old app-created rows
// without an ID may use the exact legacy reciprocal matching rule. Imported
// history is a single recorded row; we never fabricate a counterpart.
export function transferMatch(row) {
	if (row.transfer_id) return { where: 'm.transfer_id=?', args: [row.transfer_id], count: 2 };
	if (row.source_name === 'App 4.0' && row.counterparty_account)
		return {
			where:
				"m.source_row<>? AND COALESCE(m.transfer_id,'')='' AND m.movement_type='Trasferimento' AND m.source_name='App 4.0' AND m.account=? AND m.counterparty_account=? AND m.actual_date=? AND ABS(m.amount+?)<0.005",
			args: [row.source_row, row.counterparty_account, row.account, row.actual_date, row.amount],
			count: 1,
		};
	return null;
}
export function validPair(row, other) {
	return (
		!!other &&
		other.source_row !== row.source_row &&
		other.movement_type === 'Trasferimento' &&
		row.account !== other.account &&
		row.counterparty_account === other.account &&
		other.counterparty_account === row.account &&
		Number.isFinite(other.amount) &&
		Math.abs(other.amount + row.amount) < 0.005 &&
		other.actual_date?.slice(0, 10) === row.actual_date?.slice(0, 10) &&
		other.status === row.status &&
		Boolean(other.reference_safe)
	);
}
const invalid = (match = null) => ({ valid: false, mirror: null, match });
function context(row, match, rows) {
	if (row.movement_type !== 'Trasferimento') return { valid: !row.transfer_id, mirror: null, match: null };
	if (!row.reference_safe || !Number.isFinite(row.amount) || row.amount === 0) return invalid();
	if (!match) return { valid: true, mirror: null, match: null };
	const mirror = rows.find((x) => x.source_row !== row.source_row);
	if (rows.length !== match.count || !validPair(row, mirror)) return invalid(match);
	return { valid: true, mirror, match };
}
function candidates(db, principal, match) {
	return db
		.prepare(
			`SELECT m.*,${fingerprintSQL} fingerprint,(${referenceSafe}) reference_safe,link.category_id prior_category_id,COALESCE(v.version,0) version,COALESCE(policy.treatment,'auto') treatment,COALESCE(policy.recovery_json,'[]') recovery_json FROM movements m ${fingerprintJoins} WHERE ${match.where}`,
		)
		.bind(principal, principal, ...match.args);
}
export async function readTransferContexts(db, principal, rows) {
	const lookup = new Map(),
		queries = [],
		contexts = new Map();
	for (const row of rows) {
		const match = row.movement_type === 'Trasferimento' && row.reference_safe ? transferMatch(row) : null;
		if (!match) {
			contexts.set(row.source_row, context(row, null, []));
			continue;
		}
		const key = JSON.stringify([match.where, match.args]);
		if (!lookup.has(key)) {
			lookup.set(key, { index: queries.length, rows: [], match });
			queries.push(candidates(db, principal, match));
		}
		lookup.get(key).rows.push(row);
	}
	const results = queries.length ? await db.batch(queries) : [];
	for (const { index, rows, match } of lookup.values())
		for (const row of rows) contexts.set(row.source_row, context(row, match, results[index].results));
	return contexts;
}
export async function readTransferContext(db, principal, row) {
	return (await readTransferContexts(db, principal, [row])).get(row.source_row);
}
export const editToken = (row, transfer) =>
	sha256(transfer?.mirror ? JSON.stringify([row.fingerprint, transfer.mirror.fingerprint]) : row.fingerprint);
