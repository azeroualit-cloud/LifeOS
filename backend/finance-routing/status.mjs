import { scopeQuery, requireSinglePrincipal } from '../common/legacy-scope.mjs';
import { planSnapshot } from '../finance-plans/infrastructure/state.mjs';
import { requestKey } from './contract.mjs';
export const readReceipt = (db, principal, id) =>
	db
		.prepare('SELECT signature,destination,status FROM finance_legacy_route_v2 WHERE account_id=? AND request_id=?')
		.bind(principal, id)
		.first();
export async function expenseStatus(db, principal, scope, input) {
	const id = requestKey(input?.requestId),
		snap = await planSnapshot(db, principal, scope),
		r = await readReceipt(db, principal, id);
	if (r) return r.status === 'cancelled' ? { started: false, complete: false, cancelled: true } : { started: true, complete: true };
	const command = snap.state.expenseRoutingCommands?.[id],
		payment = snap.state.payments?.[id];
	if (command?.cancelled) return { started: false, complete: false, cancelled: true };
	if (command) return { started: true, complete: !command.pending };
	if (payment || snap.state.commands?.[id]) return { started: true, complete: payment?.status === 'posted' };
	const old = await db.prepare('SELECT id FROM finance_write_requests WHERE id=?').bind(id).first();
	return { started: !!old, complete: !!old };
}
export async function cancelExpense(db, principal, scope, input) {
	const id = requestKey(input?.requestId),
		owners = await db.prepare(scopeQuery).all();
	requireSinglePrincipal(scope, owners.results, principal);
	const paths = ['commands', 'payments', 'expenseRoutingCommands'].map((k) => '$.' + k + '."' + id + '"');
	await db
		.prepare(
			`INSERT OR IGNORE INTO finance_legacy_route_v2(account_id,request_id,signature,destination,status) SELECT ?,?,'','cancel','cancelled' WHERE (SELECT COUNT(*) FROM finance_catalog_revision)=1 AND EXISTS(SELECT 1 FROM finance_catalog_revision WHERE account_id=?) AND NOT EXISTS(SELECT 1 FROM finance_write_requests WHERE id=?) AND NOT EXISTS(SELECT 1 FROM finance_ledger_create_receipts_v2 WHERE account_id=? AND request_id=?) AND NOT EXISTS(SELECT 1 FROM finance_plans_v2_state WHERE json_type(document,?) IS NOT NULL OR json_type(document,?) IS NOT NULL OR json_type(document,?) IS NOT NULL)`,
		)
		.bind(principal, id, principal, id, principal, id, ...paths)
		.run();
	const r = await readReceipt(db, principal, id);
	if (r?.status !== 'cancelled') throw Error('Expense already started');
	return { cancelled: true, started: false, complete: false };
}
