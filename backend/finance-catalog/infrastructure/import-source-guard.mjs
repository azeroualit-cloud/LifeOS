// A source consistency check executed INSIDE the D1 write batch, not a TOCTOU pre-read.
// Compare ordered category-relevant facts from the same five legacy tables.
import { legacyQueries } from './legacy-source.mjs';
const snapshots = [
	{
		sql: `SELECT json_group_array(json_array(id,name,sort_order)) FROM (${legacyQueries.groups})`,
		values: (s) => s.groups.map((g) => [g.id, g.name, g.sortOrder]),
	},
	{
		sql: `SELECT json_group_array(json_array(key,group_name)) FROM (${legacyQueries.mappings})`,
		values: (s) => s.mappings.map((m) => [m.key, m.group]),
	},
	{
		sql: `SELECT json_group_array(json_array(CAST(id AS TEXT),pattern,detail_category,priority)) FROM (${legacyQueries.rules})`,
		values: (s) => s.rules.map((r) => [r.id, r.pattern, r.targetKey, r.priority]),
	},
	{
		sql: `SELECT json_group_array(json_array(source_row,raw_key,detail_key,movement_type,manual,projection_current,cents)) FROM (${legacyQueries.rows})`,
		values: (s) => s.rows.map((r) => [r.sourceRow, r.rawKey, r.detailKey, r.type, Number(r.manual), Number(r.projectionCurrent), r.cents]),
	},
];
export function sourceGuard(source) {
	const args = [source.pickerRevision, JSON.stringify(source.picker), ...snapshots.map((x) => JSON.stringify(x.values(source)))];
	let planGuard = '1=1';
	if (source.planSnapshot) {
		if (!source.planSnapshot.table)
			planGuard = "NOT EXISTS(SELECT 1 FROM sqlite_schema WHERE type='table' AND name='finance_plans_v2_state')";
		else if (!source.planSnapshot.row) planGuard = 'NOT EXISTS(SELECT 1 FROM finance_plans_v2_state WHERE id=1)';
		else {
			planGuard = 'EXISTS(SELECT 1 FROM finance_plans_v2_state WHERE id=1 AND revision=? AND document=?)';
			args.push(source.planSnapshot.row.revision, source.planSnapshot.row.document);
		}
	}
	// Fail closed rather than exceed D1's bound-value/row size. Large imports need a separately tested offline partition strategy.
	if (args.some((v) => typeof v === 'string' && new TextEncoder().encode(v).byteLength > 1_500_000))
		throw Error('Legacy snapshot exceeds bounded atomic import limit');
	const sql = `EXISTS (SELECT 1 FROM web_settings WHERE key='finance-categories' AND modified=? AND json(doc)=json(?)) AND ${snapshots.map((x) => `(${x.sql})=?`).join(' AND ')} AND ${planGuard}`;
	return { sql, args };
}
