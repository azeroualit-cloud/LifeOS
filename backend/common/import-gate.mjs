// A temporary proof row gates every statement in one D1 batch. It is removed
// before commit. No receipt claims success if the source snapshot changed.
export async function guardedImport(db, principal, checks, args, make) {
	const gate = crypto.randomUUID(),
		guard = 'EXISTS(SELECT 1 FROM lifeos_import_gates WHERE account_id=? AND gate=?)',
		proof = [principal, gate],
		owner = '(SELECT COUNT(*) FROM finance_catalog_revision)=1 AND EXISTS(SELECT 1 FROM finance_catalog_revision WHERE account_id=?)';
	const result = await db.batch([
		db
			.prepare(`INSERT INTO lifeos_import_gates(account_id,gate) SELECT ?,? WHERE ${owner} AND ${checks}`)
			.bind(...proof, principal, ...args),
		...make(guard, proof),
		db.prepare('DELETE FROM lifeos_import_gates WHERE account_id=? AND gate=?').bind(...proof),
	]);
	if (result[0].meta.changes !== 1) throw Error('Import snapshot changed');
}
// Raw rows are represented as arrays to preserve NULL versus empty string.
export function snapshotMatch(from, alias, fields, rows, extra = null) {
	const checks = fields.map((k, i) => `${alias}.${k} IS NOT json_extract(j.value,'$[${i}]')`);
	if (extra) checks.push(`${extra.column} IS NOT json_extract(j.value,'$[${fields.length}]')`);
	const args = JSON.stringify(rows.map((r) => [...fields.map((k) => r[k] ?? null), ...(extra ? [r[extra.key] ?? null] : [])]));
	return {
		sql: `NOT EXISTS(SELECT 1 FROM json_each(?) j LEFT JOIN ${from} ON ${alias}.${fields[0]}=json_extract(j.value,'$[0]') ${extra?.join ?? ''} WHERE ${alias}.${fields[0]} IS NULL OR ${checks.join(' OR ')})`,
		args,
	};
}
