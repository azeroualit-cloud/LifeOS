import { fingerprintSQL, fingerprintJoins } from '../../finance-catalog/infrastructure/movement-fingerprint.mjs';
const safeExtra = `NOT EXISTS(SELECT 1 FROM extraordinary_movement_links e WHERE e.movement_source_row=m.source_row) AND NOT EXISTS(SELECT 1 FROM extraordinary_settlements e WHERE e.movement_source_row=m.source_row)`;
export async function planCashState(db, principal, row) {
	const [r] = await db.batch([
		db
			.prepare(
				`SELECT m.amount,m.movement_type,m.status,m.transfer_id,(${safeExtra}) safe_extra,${fingerprintSQL} fingerprint FROM movements m ${fingerprintJoins} WHERE m.source_row=?`,
			)
			.bind(principal, principal, row),
	]);
	return r.results[0] ?? null;
}
export async function commitPlanPaymentDeletion(db, principal, snap, input, sig, next, payment, cash) {
	const row = payment.movementId,
		path = '$.commands.' + JSON.stringify(input.requestId) + '.signature',
		guard = 'EXISTS(SELECT 1 FROM finance_plans_v2_state WHERE id=1 AND revision=? AND json_extract(document,?)=?)';
	return db.batch([
		db
			.prepare(
				`UPDATE finance_plans_v2_state SET revision=revision+1,document=? WHERE id=1 AND revision=? AND (SELECT COUNT(*) FROM finance_catalog_revision)=1 AND EXISTS(SELECT 1 FROM finance_catalog_revision WHERE account_id=? AND revision=?) AND EXISTS(SELECT 1 FROM movements m ${fingerprintJoins} WHERE m.source_row=? AND ${fingerprintSQL}=? AND ${safeExtra})`,
			)
			.bind(JSON.stringify(next), snap.revision, principal, snap.catalogRevision, principal, principal, row, cash.fingerprint),
		db
			.prepare(
				`INSERT INTO account_balance_events(account,day,delta_cents,movement_source_row) SELECT account,substr(actual_date,1,10),-CAST(ROUND(amount*100) AS INTEGER),source_row FROM movements WHERE source_row=? AND status='Eseguito' AND account IN ('Trade Republic','Revolut') AND ${guard}`,
			)
			.bind(row, snap.revision + 1, path, sig),
		db.prepare(`DELETE FROM movements WHERE source_row=? AND ${guard}`).bind(row, snap.revision + 1, path, sig),
	]);
}
