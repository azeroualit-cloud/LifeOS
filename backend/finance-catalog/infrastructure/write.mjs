// CAS is inside the atomic D1 batch, not a pre-read check.
export async function receipt(db, principal, id) {
	const [result] = await db.batch([
		db.prepare('SELECT request_hash,revision FROM finance_catalog_receipts_v2 WHERE account_id=? AND request_id=?').bind(principal, id),
	]);
	return result.results[0] ?? null;
}
const norm = (s) => s.normalize('NFC').trim().toLowerCase();
export async function commitMutation(db, principal, requestId, hash, expected, change) {
	const next = expected + 1;
	const guard = `EXISTS (SELECT 1 FROM finance_catalog_receipts_v2 r JOIN finance_catalog_revision v ON v.account_id=r.account_id WHERE r.account_id=? AND r.request_id=? AND r.request_hash=? AND r.revision=? AND v.revision=?)`;
	const token = [principal, requestId, hash, next, expected];
	const statements = [
		db
			.prepare(
				`INSERT INTO finance_catalog_receipts_v2(account_id,request_id,request_hash,revision)
 SELECT ?,?,?,? WHERE EXISTS(SELECT 1 FROM finance_catalog_revision WHERE account_id=? AND revision=?) ON CONFLICT(account_id,request_id) DO NOTHING`,
			)
			.bind(principal, requestId, hash, next, principal, expected),
	];
	const add = (sql, ...args) => statements.push(db.prepare(sql).bind(...args, ...token));
	if (change.group) {
		const { before, after } = change.group;
		if (before)
			add(
				`UPDATE finance_category_groups_v2 SET name=?,archived=? WHERE account_id=? AND id=? AND ${guard}`,
				after.name,
				Number(after.archived),
				principal,
				after.id,
			);
		else
			add(
				`INSERT INTO finance_category_groups_v2(account_id,id,name,sort_order,archived) SELECT ?,?,?,?,? WHERE ${guard}`,
				principal,
				after.id,
				after.name,
				after.sortOrder,
				Number(after.archived),
			);
	}
	if (change.category) {
		const { before, after } = change.category;
		if (before)
			add(
				`UPDATE finance_categories_v2 SET name=?,normalized_name=?,group_id=?,archived=?,redirect_to=? WHERE account_id=? AND id=? AND ${guard}`,
				after.name,
				norm(after.name),
				after.groupId,
				Number(after.archived ?? false),
				after.redirectTo ?? null,
				principal,
				after.id,
			);
		else
			add(
				`INSERT INTO finance_categories_v2(account_id,id,group_id,name,normalized_name,kind,archived,sort_order) SELECT ?,?,?,?,?,?,?,? WHERE ${guard}`,
				principal,
				after.id,
				after.groupId,
				after.name,
				norm(after.name),
				after.kind,
				Number(after.archived),
				after.sortOrder,
			);
		for (const [type, oldKeys, newKeys] of [
			['suggestion', (before?.aliases ?? []).map(norm), after.aliases.map(norm)],
			['historical', before?.legacyKeys ?? [], after.legacyKeys],
		]) {
			const prior = new Set(oldKeys);
			for (const key of new Set(newKeys))
				if (!prior.has(key))
					add(
						`INSERT INTO finance_category_aliases_v2(account_id,category_id,alias_key,alias_type) SELECT ?,?,?,? WHERE ${guard}`,
						principal,
						after.id,
						key,
						type,
					);
		}
	}
	add(`UPDATE finance_catalog_revision SET revision=? WHERE account_id=? AND revision=? AND ${guard}`, next, principal, expected);
	await db.batch(statements);
	return receipt(db, principal, requestId);
}
