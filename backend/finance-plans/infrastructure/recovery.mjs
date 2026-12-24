import { fingerprintSQL, fingerprintJoins } from '../../finance-catalog/infrastructure/movement-fingerprint.mjs';
import { safeExtra } from '../../common/ledger-link-sql.mjs';
export async function commitRecoveredCash(db, principal, snap, next, payment, cash, command, policyChange) {
	const guard = 'EXISTS(SELECT 1 FROM finance_plans_v2_state WHERE id=1 AND revision=? AND json_extract(document,?)=?)',
		path = '$.commands.' + JSON.stringify(command.id) + '.signature';
	const steps = [
		db
			.prepare(
				`UPDATE finance_plans_v2_state SET revision=revision+1,document=? WHERE id=1 AND revision=? AND document IS ? AND (SELECT COUNT(*) FROM finance_catalog_revision)=1 AND EXISTS(SELECT 1 FROM finance_catalog_revision WHERE account_id=? AND revision=?) AND EXISTS(SELECT 1 FROM movements m ${fingerprintJoins} WHERE m.source_row=? AND ${fingerprintSQL}=? AND ${safeExtra})`,
			)
			.bind(
				JSON.stringify(next),
				snap.revision,
				snap.documentRaw,
				principal,
				snap.catalogRevision,
				principal,
				principal,
				payment.movementId,
				cash.fingerprint,
			),
	];
	if (policyChange)
		steps.push(
			db
				.prepare(
					"INSERT INTO movement_budget_policies(movement_source_row,treatment,recovery_json) SELECT ?,'savings','[]' WHERE " +
						guard +
						' ON CONFLICT(movement_source_row) DO UPDATE SET treatment=excluded.treatment,recovery_json=excluded.recovery_json',
				)
				.bind(payment.movementId, snap.revision + 1, path, command.sig),
		);
	await db.batch(steps);
}
export async function commitRecoveredDeletion(db, principal, snap, next, payment) {
	const proof =
		"(EXISTS(SELECT 1 FROM finance_ledger_edit_receipts_v2 WHERE account_id=? AND action='delete' AND movement_source_row=? AND prior_amount_cents=?) OR EXISTS(SELECT 1 FROM account_balance_events WHERE movement_source_row=? GROUP BY movement_source_row HAVING COUNT(*)=2 AND SUM(delta_cents)=0 AND MIN(delta_cents)=? AND MAX(delta_cents)=? AND MIN(account)='Trade Republic' AND MAX(account)='Trade Republic' AND MIN(day)=? AND MAX(day)=?))";
	return db
		.prepare(
			'UPDATE finance_plans_v2_state SET revision=revision+1,document=? WHERE id=1 AND revision=? AND document IS ? AND (SELECT COUNT(*) FROM finance_catalog_revision)=1 AND EXISTS(SELECT 1 FROM finance_catalog_revision WHERE account_id=? AND revision=?) AND NOT EXISTS(SELECT 1 FROM movements WHERE source_row=?) AND ' +
				proof,
		)
		.bind(
			JSON.stringify(next),
			snap.revision,
			snap.documentRaw,
			principal,
			snap.catalogRevision,
			payment.movementId,
			principal,
			payment.movementId,
			-payment.amountCents,
			payment.movementId,
			-payment.amountCents,
			payment.amountCents,
			payment.date,
			payment.date,
		)
		.run();
}
