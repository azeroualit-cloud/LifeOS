import { movementColumns } from '../domain/create.mjs';
export async function createReceipt(db, principal, id) {
	const [r] = await db.batch([
		db
			.prepare('SELECT request_hash,row_ids_json FROM finance_ledger_create_receipts_v2 WHERE account_id=? AND request_id=?')
			.bind(principal, id),
	]);
	return r.results[0] ?? null;
}
export async function latestSnapshot(db, account) {
	const [r] = await db.batch([
		db.prepare('SELECT id,as_of_day FROM account_balance_snapshots WHERE account=? ORDER BY as_of_day DESC,id DESC LIMIT 1').bind(account),
	]);
	return r.results[0] ?? null;
}
export async function commitCreate(db, principal, input, hash, category, rows, policy, legacyHash, snapshot, planWrite, routeWrite) {
	const attempt = crypto.randomUUID(),
		token = [principal, input.requestId, hash, attempt],
		claim =
			'EXISTS(SELECT 1 FROM finance_ledger_create_receipts_v2 WHERE account_id=? AND request_id=? AND request_hash=? AND attempt_id=?)';
	const snapshotGuard = snapshot
		? 'AND ?=(SELECT id FROM account_balance_snapshots WHERE account=? ORDER BY as_of_day DESC,id DESC LIMIT 1) AND EXISTS(SELECT 1 FROM account_balance_snapshots WHERE id=? AND as_of_day>=?)'
		: '';
	const categoryGuard = planWrite?.paymentId ? '' : 'AND c.archived=0 AND g.archived=0';
	const planGuard = planWrite
		? planWrite.exists === false
			? 'AND NOT EXISTS(SELECT 1 FROM finance_plans_v2_state WHERE id=1)'
			: 'AND EXISTS(SELECT 1 FROM finance_plans_v2_state WHERE id=1 AND revision=?' +
				(planWrite.expectedRaw !== undefined ? ' AND document IS ?' : '') +
				')'
		: '';
	const refundGuard =
		input.type === 'Entrata' && policy.treatment !== 'auto'
			? "AND EXISTS(SELECT 1 FROM finance_budget_roles_v2 WHERE account_id=? AND category_id=? AND role='refund')"
			: '';
	const utilityGuard = routeWrite?.requireUtilityRole
		? "AND EXISTS(SELECT 1 FROM finance_budget_roles_v2 WHERE account_id=? AND category_id=? AND role='utility')"
		: '';
	const args = [
		...token,
		principal,
		input.expectedRevision,
		principal,
		category.id,
		category.name,
		input.requestId,
		rows[0].import_id,
		rows[0].import_id + '-PAIR',
		...(snapshot ? [snapshot.id, input.account, snapshot.id, input.date] : []),
		...(planWrite && planWrite.exists !== false
			? [planWrite.revision, ...(planWrite.expectedRaw !== undefined ? [planWrite.expectedRaw] : [])]
			: []),
		...(refundGuard ? [principal, category.id] : []),
		principal,
		input.requestId,
		...(utilityGuard ? [principal, category.id] : []),
	];
	const statements = [
		db
			.prepare(
				`INSERT INTO finance_ledger_create_receipts_v2(account_id,request_id,request_hash,attempt_id) SELECT ?,?,?,? WHERE (SELECT COUNT(*) FROM finance_catalog_revision)=1 AND EXISTS(SELECT 1 FROM finance_catalog_revision WHERE account_id=? AND revision=?) AND EXISTS(SELECT 1 FROM finance_categories_v2 c JOIN finance_category_groups_v2 g ON g.account_id=c.account_id AND g.id=c.group_id WHERE c.account_id=? AND c.id=? AND c.name=? ${categoryGuard}) AND NOT EXISTS(SELECT 1 FROM finance_write_requests WHERE id=?) AND NOT EXISTS(SELECT 1 FROM movements WHERE import_id IN (?,?)) ${snapshotGuard} ${planGuard} ${refundGuard} AND NOT EXISTS(SELECT 1 FROM finance_legacy_route_v2 WHERE account_id=? AND request_id=?) ${utilityGuard} ON CONFLICT(account_id,request_id) DO NOTHING`,
			)
			.bind(...args),
	];
	const add = (sql, ...params) => statements.push(db.prepare(sql).bind(...params, ...token));
	add(`INSERT INTO finance_write_requests(id,fingerprint) SELECT ?,? WHERE ${claim}`, input.requestId, legacyHash);
	if (routeWrite)
		add(
			`INSERT INTO finance_legacy_route_v2(account_id,request_id,signature,destination,status) SELECT ?,?,?,?,'applied' WHERE ${claim}`,
			principal,
			input.requestId,
			routeWrite.signature,
			routeWrite.destination,
		);
	for (const row of rows) {
		add(
			`INSERT INTO movements(source_row,${movementColumns.join(',')}) SELECT MAX((SELECT COALESCE(MAX(source_row),1) FROM movements),(SELECT COALESCE(MAX(movement_source_row),1) FROM account_balance_events),(SELECT COALESCE(MAX(movement_source_row),1) FROM finance_ledger_edit_receipts_v2))+1,${movementColumns.map(() => '?').join(',')} WHERE ${claim}`,
			...movementColumns.map((key) => row[key] ?? null),
		);
		const absorbed = row.import_id === rows[0].import_id ? (snapshot?.id ?? null) : null;
		add(
			`INSERT INTO account_balance_events(account,day,delta_cents,movement_source_row,absorbed_snapshot_id) SELECT account,substr(actual_date,1,10),CAST(ROUND(amount*100) AS INTEGER),source_row,? FROM movements WHERE import_id=? AND status='Eseguito' AND account IN ('Trade Republic','Revolut') AND ${claim}`,
			absorbed,
			row.import_id,
		);
		add(
			`INSERT OR IGNORE INTO movement_creation_metadata(movement_source_row,created_at) SELECT source_row,strftime('%Y-%m-%dT%H:%M:%fZ','now') FROM movements WHERE import_id=? AND ${claim}`,
			row.import_id,
		);
		add(
			`INSERT INTO finance_movement_category_v2(account_id,movement_source_row,category_id,label_at_write,provenance,catalog_revision) SELECT ?,source_row,?,?,'manual',? FROM movements WHERE import_id=? AND ${claim}`,
			principal,
			category.id,
			row.category,
			input.expectedRevision,
			row.import_id,
		);
	}
	if (input.type !== 'Trasferimento')
		add(
			`INSERT INTO movement_budget_policies(movement_source_row,treatment,recovery_json) SELECT source_row,?,? FROM movements WHERE import_id=? AND ${claim}`,
			policy.treatment,
			JSON.stringify(policy.recovery),
			rows[0].import_id,
		);
	add(
		`UPDATE finance_ledger_create_receipts_v2 SET row_ids_json=(SELECT json_group_array(source_row) FROM (SELECT source_row FROM movements WHERE import_id IN (?,?) ORDER BY source_row)) WHERE account_id=? AND request_id=? AND ${claim}`,
		rows[0].import_id,
		rows[0].import_id + '-PAIR',
		principal,
		input.requestId,
	);
	if (planWrite) {
		const args = [
			JSON.stringify(planWrite.document),
			(planWrite.expenseRoutingId
				? '$.expenseRoutingCommands.' + JSON.stringify(planWrite.expenseRoutingId)
				: '$.payments.' + JSON.stringify(planWrite.paymentId)) + '.movementId',
			rows[0].import_id,
		];
		if (planWrite.exists === false)
			add(
				`INSERT INTO finance_plans_v2_state(id,revision,document) SELECT 1,1,json_set(?,?,(SELECT source_row FROM movements WHERE import_id=?)) WHERE ${claim}`,
				...args,
			);
		else
			add(
				`UPDATE finance_plans_v2_state SET revision=revision+1,document=json_set(?,?,(SELECT source_row FROM movements WHERE import_id=?)) WHERE id=1 AND revision=? AND ${claim}`,
				...args,
				planWrite.revision,
			);
	}

	await db.batch(statements);
	return createReceipt(db, principal, input.requestId);
}
