// CAS is inside the atomic D1 batch, not a pre-read check.
export async function receipt(db, principal, id) {
	const [result] = await db.batch([
		db.prepare('SELECT request_hash,revision FROM finance_catalog_receipts_v2 WHERE account_id=? AND request_id=?').bind(principal, id),
	]);
	return result.results[0] ?? null;
}
export async function commitCategory(db, principal, requestId, hash, expected, before, after) {
	const next = expected + 1;
	const guard = `EXISTS (SELECT 1 FROM finance_catalog_receipts_v2 r JOIN finance_catalog_revision v ON v.account_id=r.account_id WHERE r.account_id=? AND r.request_id=? AND r.request_hash=? AND r.revision=? AND v.revision=?)`;
	const token = [principal, requestId, hash, next, expected];
	const norm = (s) => s.normalize('NFC').trim().toLowerCase();
	const statements = [
		db
			.prepare(
				`INSERT INTO finance_catalog_receipts_v2(account_id,request_id,request_hash,revision)
    SELECT ?,?,?,? WHERE EXISTS(SELECT 1 FROM finance_catalog_revision WHERE account_id=? AND revision=?)
    ON CONFLICT(account_id,request_id) DO NOTHING`,
			)
			.bind(principal, requestId, hash, next, principal, expected),
		db
			.prepare(
				`UPDATE finance_categories_v2 SET name=?,normalized_name=?,group_id=?,archived=?,redirect_to=? WHERE account_id=? AND id=? AND ${guard}`,
			)
			.bind(
				after.name,
				norm(after.name),
				after.groupId,
				Number(after.archived ?? false),
				after.redirectTo ?? null,
				principal,
				after.id,
				...token,
			),
	];
	const prior = new Set(before.aliases.map(norm));
	for (const key of new Set(after.aliases.map(norm))) {
		if (prior.has(key)) continue;
		statements.push(
			db
				.prepare(
					`INSERT INTO finance_category_aliases_v2(account_id,category_id,alias_key,alias_type) SELECT ?,?,?,'suggestion' WHERE ${guard}`,
				)
				.bind(principal, after.id, key, ...token),
		);
	}
	statements.push(
		db
			.prepare(`UPDATE finance_catalog_revision SET revision=? WHERE account_id=? AND revision=? AND ${guard}`)
			.bind(next, principal, expected, ...token),
	);
	await db.batch(statements);
	return receipt(db, principal, requestId);
}
