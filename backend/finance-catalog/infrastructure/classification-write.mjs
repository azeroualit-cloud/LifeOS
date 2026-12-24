import { unlinked } from '../../common/ledger-link-sql.mjs';
import { fingerprintSQL, fingerprintJoins } from './movement-fingerprint.mjs';
import { scopeQuery, requireSinglePrincipal } from './ledger-scope.mjs';
export async function classificationReceipt(db, principal, id) {
	const [r] = await db.batch([
		db
			.prepare(
				'SELECT request_hash,movement_source_row,version FROM finance_classification_receipts_v2 WHERE account_id=? AND request_id=?',
			)
			.bind(principal, id),
	]);
	return r.results[0] ?? null;
}
export async function readClassificationState(db, principal, row, categoryId, scope) {
	if (scope !== 'single-principal') throw Error('Unverified ledger scope');
	const [owners, rows, targets] = await db.batch([
		db.prepare(scopeQuery),
		db
			.prepare(
				`SELECT m.movement_type type,m.amount,${fingerprintSQL} fingerprint,(${unlinked}) unlinked,COALESCE(v.version,0) version,link.category_id prior_category_id,COALESCE(link.label_at_write,m.category,'') prior_label FROM movements m ${fingerprintJoins} WHERE m.source_row=?`,
			)
			.bind(principal, principal, row),
		db
			.prepare(
				'SELECT c.id,c.name,c.kind,c.archived,g.archived group_archived FROM finance_categories_v2 c JOIN finance_category_groups_v2 g ON g.account_id=c.account_id AND g.id=c.group_id WHERE c.account_id=? AND c.id=?',
			)
			.bind(principal, categoryId),
	]);
	requireSinglePrincipal(scope, owners.results, principal);
	return { revision: owners.results[0].revision, movement: rows.results[0] ?? null, target: targets.results[0] ?? null };
}
export async function commitClassification(db, principal, command, hash, state) {
	const { row, requestId, expectedRevision, categoryId } = command,
		{ movement, target } = state,
		attempt = crypto.randomUUID(),
		version = movement.version + 1;
	const claim =
			'EXISTS(SELECT 1 FROM finance_classification_receipts_v2 WHERE account_id=? AND request_id=? AND request_hash=? AND attempt_id=?)',
		token = [principal, requestId, hash, attempt];
	const stmts = [
		db
			.prepare(
				`INSERT INTO finance_classification_receipts_v2(account_id,request_id,request_hash,attempt_id,movement_source_row,prior_category_id,prior_label,new_category_id,new_label,version)
 SELECT ?,?,?,?,?,?,?,?,?,? WHERE (SELECT COUNT(*) FROM finance_catalog_revision)=1 AND EXISTS(SELECT 1 FROM finance_catalog_revision WHERE account_id=? AND revision=?) AND EXISTS(SELECT 1 FROM movements m ${fingerprintJoins} WHERE m.source_row=? AND ${fingerprintSQL}=? AND ${unlinked}) AND EXISTS(SELECT 1 FROM finance_categories_v2 c JOIN finance_category_groups_v2 g ON g.account_id=c.account_id AND g.id=c.group_id WHERE c.account_id=? AND c.id=? AND c.archived=0 AND g.archived=0 AND c.name=? AND c.kind=?) ON CONFLICT(account_id,request_id) DO NOTHING`,
			)
			.bind(
				...token,
				row,
				movement.prior_category_id,
				movement.prior_label,
				categoryId,
				target.name,
				version,
				principal,
				expectedRevision,
				principal,
				principal,
				row,
				movement.fingerprint,
				principal,
				categoryId,
				target.name,
				target.kind,
			),
		db
			.prepare(
				`UPDATE movements SET category=?,notes=CASE WHEN instr(COALESCE(notes,''),'[Categoria manuale]')>0 THEN notes ELSE COALESCE(notes,'')||' [Categoria manuale]' END WHERE source_row=? AND ${claim}`,
			)
			.bind(target.name, row, ...token),
		db
			.prepare(
				`INSERT INTO finance_movement_category_v2(account_id,movement_source_row,category_id,label_at_write,provenance,catalog_revision) SELECT ?,?,?,?,'manual',? WHERE ${claim} ON CONFLICT(account_id,movement_source_row) DO UPDATE SET category_id=excluded.category_id,label_at_write=excluded.label_at_write,provenance='manual',catalog_revision=excluded.catalog_revision`,
			)
			.bind(principal, row, categoryId, target.name, expectedRevision, ...token),
		db
			.prepare(
				`INSERT INTO finance_movement_classification_versions_v2(account_id,movement_source_row,version) SELECT ?,?,? WHERE ${claim} ON CONFLICT(account_id,movement_source_row) DO UPDATE SET version=excluded.version`,
			)
			.bind(principal, row, version, ...token),
	];
	await db.batch(stmts);
	return classificationReceipt(db, principal, requestId);
}
