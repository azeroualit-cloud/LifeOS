import { fingerprintSQL, fingerprintJoins } from '../../finance-catalog/infrastructure/movement-fingerprint.mjs';
import { scopeQuery, requireSinglePrincipal } from '../../finance-catalog/infrastructure/ledger-scope.mjs';
// Only standalone rows. Plan payments and transfer mirrors have separate domain invariants.
import { unlinked, safeExtra } from '../../common/ledger-link-sql.mjs';
export async function editReceipt(db, principal, id) {
	const [r] = await db.batch([
		db
			.prepare('SELECT request_hash,movement_source_row FROM finance_ledger_edit_receipts_v2 WHERE account_id=? AND request_id=?')
			.bind(principal, id),
	]);
	return r.results[0] ?? null;
}
export async function readEditState(db, principal, row, scope) {
	const [owner, r] = await db.batch([
		db.prepare(scopeQuery),
		db
			.prepare(
				`SELECT m.*,${fingerprintSQL} fingerprint,(${unlinked}) unlinked,(${safeExtra}) safe_extra,link.category_id prior_category_id,COALESCE(v.version,0) version,COALESCE(policy.treatment,'auto') treatment,COALESCE(policy.recovery_json,'[]') recovery_json FROM movements m ${fingerprintJoins} WHERE m.source_row=?`,
			)
			.bind(principal, principal, row),
	]);
	requireSinglePrincipal(scope, owner.results, principal);
	return { revision: owner.results[0].revision, movement: r.results[0] ?? null };
}
export async function commitEdit(db, principal, input, hash, movement, edited) {
	const attempt = crypto.randomUUID(),
		token = [principal, input.requestId, hash, attempt],
		claim = 'EXISTS(SELECT 1 FROM finance_ledger_edit_receipts_v2 WHERE account_id=? AND request_id=? AND request_hash=? AND attempt_id=?)';
	const active = edited?.categoryChanged
		? 'AND EXISTS(SELECT 1 FROM finance_categories_v2 c JOIN finance_category_groups_v2 g ON g.account_id=c.account_id AND g.id=c.group_id WHERE c.account_id=? AND c.id=? AND c.name=? AND c.archived=0 AND g.archived=0)'
		: '';
	const refundGuard = edited?.requiresRefundRole
		? "AND EXISTS(SELECT 1 FROM finance_budget_roles_v2 WHERE account_id=? AND category_id=? AND role='refund')"
		: '';
	const args = [
		...token,
		input.row,
		input.action,
		input.expectedToken,
		Math.round(movement.amount * 100),
		edited ? Math.round(edited.row.amount * 100) : null,
		movement.prior_category_id ?? null,
		edited?.category.id ?? null,
		principal,
		input.expectedRevision,
		principal,
		principal,
		input.row,
		movement.fingerprint,
		...(edited?.categoryChanged ? [principal, edited.category.id, edited.category.name] : []),
		...(refundGuard ? [principal, edited.category.id] : []),
	];
	const statements = [
		db
			.prepare(
				`INSERT INTO finance_ledger_edit_receipts_v2(account_id,request_id,request_hash,attempt_id,movement_source_row,action,prior_token,prior_amount_cents,new_amount_cents,prior_category_id,new_category_id) SELECT ?,?,?,?,?,?,?,?,?,?,? WHERE (SELECT COUNT(*) FROM finance_catalog_revision)=1 AND EXISTS(SELECT 1 FROM finance_catalog_revision WHERE account_id=? AND revision=?) AND EXISTS(SELECT 1 FROM movements m ${fingerprintJoins} WHERE m.source_row=? AND ${fingerprintSQL}=? AND ${unlinked}) ${active} ${refundGuard} ON CONFLICT(account_id,request_id) DO NOTHING`,
			)
			.bind(...args),
	];
	const add = (sql, ...params) => statements.push(db.prepare(sql).bind(...params, ...token));
	const cashChanged =
		input.action === 'delete' ||
		Math.round(edited.row.amount * 100) !== Math.round(movement.amount * 100) ||
		edited.row.actual_date?.slice(0, 10) !== movement.actual_date?.slice(0, 10);
	if (cashChanged)
		add(
			`INSERT INTO account_balance_events(account,day,delta_cents,movement_source_row) SELECT account,substr(actual_date,1,10),-CAST(ROUND(amount*100) AS INTEGER),source_row FROM movements WHERE source_row=? AND status='Eseguito' AND account IN ('Revolut','Trade Republic') AND ${claim}`,
			input.row,
		);
	if (input.action === 'delete') {
		add(`DELETE FROM movements WHERE source_row=? AND ${claim}`, input.row);
	} else {
		const { row, policy, category } = edited;
		if (cashChanged)
			add(
				`INSERT INTO account_balance_events(account,day,delta_cents,movement_source_row) SELECT account,?,?,source_row FROM movements WHERE source_row=? AND status='Eseguito' AND account IN ('Revolut','Trade Republic') AND ${claim}`,
				row.actual_date.slice(0, 10),
				Math.round(row.amount * 100),
				input.row,
			);
		add(
			`UPDATE movements SET actual_date=?,budget_date=?,description=?,amount=?,movement_type=?,category=?,merchant=?,competence_months=?,budget_month=?,competence_end=?,monthly_share=?,actual_month=?,notes=? WHERE source_row=? AND ${claim}`,
			row.actual_date,
			row.budget_date,
			row.description,
			row.amount,
			row.movement_type,
			edited.categoryChanged ? category.name : movement.category,
			row.merchant,
			row.competence_months,
			row.budget_month,
			row.competence_end,
			row.monthly_share,
			row.actual_month,
			row.notes,
			input.row,
		);
		add(
			`INSERT INTO movement_budget_policies(movement_source_row,treatment,recovery_json) SELECT ?,?,? WHERE ${claim} ON CONFLICT(movement_source_row) DO UPDATE SET treatment=excluded.treatment,recovery_json=excluded.recovery_json`,
			input.row,
			policy.treatment,
			JSON.stringify(policy.recovery),
		);
		if (edited.categoryChanged)
			add(
				`INSERT INTO finance_movement_category_v2(account_id,movement_source_row,category_id,label_at_write,provenance,catalog_revision) SELECT ?,?,?,?,'manual',? WHERE ${claim} ON CONFLICT(account_id,movement_source_row) DO UPDATE SET category_id=excluded.category_id,label_at_write=excluded.label_at_write,provenance='manual',catalog_revision=excluded.catalog_revision`,
				principal,
				input.row,
				category.id,
				category.name,
				input.expectedRevision,
			);
		add(
			`INSERT INTO finance_movement_classification_versions_v2(account_id,movement_source_row,version) SELECT ?,?,? WHERE ${claim} ON CONFLICT(account_id,movement_source_row) DO UPDATE SET version=excluded.version`,
			principal,
			input.row,
			movement.version + 1,
		);
	}
	await db.batch(statements);
	return editReceipt(db, principal, input.requestId);
}
