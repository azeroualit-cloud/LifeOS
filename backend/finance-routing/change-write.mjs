import { fingerprintSQL, fingerprintJoins } from '../finance-catalog/infrastructure/movement-fingerprint.mjs';
import { safeExtra } from '../common/ledger-link-sql.mjs';
export async function commitDestinationChange(
	db,
	principal,
	snap,
	m,
	id,
	signature,
	destination,
	next,
	policy,
	fields,
	requireUtilityRole = false,
) {
	const attempt = crypto.randomUUID(),
		claim = "EXISTS(SELECT 1 FROM finance_legacy_route_v2 WHERE account_id=? AND request_id=? AND attempt_id=? AND status='applied')",
		scope =
			'(SELECT COUNT(*) FROM finance_catalog_revision)=1 AND EXISTS(SELECT 1 FROM finance_catalog_revision WHERE account_id=? AND revision=?)',
		stateGuard = snap.exists
			? 'EXISTS(SELECT 1 FROM finance_plans_v2_state WHERE id=1 AND revision=?)'
			: 'NOT EXISTS(SELECT 1 FROM finance_plans_v2_state WHERE id=1)',
		movementGuard = `EXISTS(SELECT 1 FROM movements m ${fingerprintJoins} WHERE m.source_row=? AND ${fingerprintSQL}=? AND ${safeExtra} AND m.movement_type='Spesa' AND COALESCE(m.transfer_id,'')='')`,
		utilityGuard = requireUtilityRole
			? "AND EXISTS(SELECT 1 FROM finance_budget_roles_v2 WHERE account_id=? AND category_id=? AND role='utility')"
			: '';
	const args = [
		principal,
		id,
		signature,
		'change:' + destination,
		attempt,
		m.source_row,
		principal,
		snap.catalogRevision,
		...(snap.exists ? [snap.revision] : []),
		principal,
		principal,
		m.source_row,
		m.fingerprint,
		...(requireUtilityRole ? [principal, m.prior_category_id] : []),
	];
	const steps = [
		db
			.prepare(
				`INSERT OR IGNORE INTO finance_legacy_route_v2(account_id,request_id,signature,destination,attempt_id,movement_row,status) SELECT ?,?,?,?,?,?,'applied' WHERE ${scope} AND ${stateGuard} AND ${movementGuard} ${utilityGuard}`,
			)
			.bind(...args),
	];
	const add = (sql, ...p) => steps.push(db.prepare(sql).bind(...p, principal, id, attempt));
	if (snap.exists)
		add(
			`UPDATE finance_plans_v2_state SET revision=revision+1,document=? WHERE id=1 AND revision=? AND ${claim}`,
			JSON.stringify(next),
			snap.revision,
		);
	else add(`INSERT INTO finance_plans_v2_state(id,revision,document) SELECT 1,1,? WHERE ${claim}`, JSON.stringify(next));
	add(
		`INSERT INTO movement_budget_policies(movement_source_row,treatment,recovery_json) SELECT ?,?,? WHERE ${claim} ON CONFLICT(movement_source_row) DO UPDATE SET treatment=excluded.treatment,recovery_json=excluded.recovery_json`,
		m.source_row,
		policy.treatment,
		JSON.stringify(policy.recovery),
	);
	add(
		`UPDATE movements SET competence_months=?,budget_date=?,budget_month=?,competence_end=?,monthly_share=? WHERE source_row=? AND ${claim}`,
		fields.months,
		fields.budgetDate,
		fields.budgetMonth,
		fields.competenceEnd,
		fields.monthlyShare,
		m.source_row,
	);
	add(
		`INSERT INTO finance_movement_classification_versions_v2(account_id,movement_source_row,version) SELECT ?,?,1 WHERE ${claim} ON CONFLICT(account_id,movement_source_row) DO UPDATE SET version=version+1`,
		principal,
		m.source_row,
	);
	await db.batch(steps);
}
