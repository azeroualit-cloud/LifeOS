import { fingerprintSQL, fingerprintJoins, sha256 } from '../infrastructure/movement-fingerprint.mjs';
import { requireSinglePrincipal, scopeQuery } from '../infrastructure/ledger-scope.mjs';
import { unlinked } from '../../common/ledger-link-sql.mjs';
import { allowedCategoryKinds } from '../../finance-ledger/domain/movement-kind.mjs';
const receipt = (db, principal, id) =>
	db
		.prepare('SELECT request_hash,row_count FROM finance_classification_batches_v2 WHERE account_id=? AND request_id=?')
		.bind(principal, id);
const result = (r, hash) => (r.request_hash === hash ? { status: 'applied', count: r.row_count } : { status: 'request_conflict' });
const extract = (key) => `json_extract(j.value,'$.${key}')`;
const stateSQL = `FROM json_each(?) j JOIN movements m ON m.source_row=${extract('row')} ${fingerprintJoins} JOIN finance_categories_v2 c ON c.account_id=? AND c.id=${extract('categoryId')} JOIN finance_category_groups_v2 g ON g.account_id=c.account_id AND g.id=c.group_id`;
export async function classifyDesk(db, principal, scope, input) {
	if (
		!input ||
		typeof input.requestId !== 'string' ||
		!/^[-\w]{8,80}$/.test(input.requestId) ||
		!Number.isSafeInteger(input.expectedRevision) ||
		input.expectedRevision < 0 ||
		!Array.isArray(input.items) ||
		!input.items.length ||
		input.items.length > 100 ||
		input.items.some(
			(r) =>
				!Number.isSafeInteger(r?.row) ||
				r.row < 1 ||
				typeof r.categoryId !== 'string' ||
				!r.categoryId ||
				typeof r.expectedToken !== 'string' ||
				!/^[a-f0-9]{64}$/.test(r.expectedToken),
		) ||
		new Set(input.items.map((r) => r.row)).size !== input.items.length
	)
		throw Error('Invalid Desk batch');
	const items = input.items.map(({ row, categoryId, expectedToken }) => ({ row, categoryId, expectedToken })).sort((a, b) => a.row - b.row),
		hash = await sha256(JSON.stringify([input.expectedRevision, items]));
	const [owner, prior, rows] = await db.batch([
		db.prepare(scopeQuery),
		receipt(db, principal, input.requestId),
		db
			.prepare(
				`SELECT m.source_row row,m.movement_type type,m.amount,${fingerprintSQL} fingerprint,(${unlinked}) unlinked,COALESCE(v.version,0) version,link.category_id priorCategoryId,COALESCE(link.label_at_write,m.category,'') priorLabel,c.id categoryId,c.name label,c.kind,c.archived,g.archived groupArchived ${stateSQL} ORDER BY m.source_row`,
			)
			.bind(JSON.stringify(items), principal, principal, principal),
	]);
	requireSinglePrincipal(scope, owner.results, principal);
	if (prior.results[0]) return result(prior.results[0], hash);
	if (owner.results[0].revision !== input.expectedRevision || rows.results.length !== items.length) return { status: 'stale' };
	for (let i = 0; i < items.length; i++) {
		const r = rows.results[i],
			item = items[i];
		if (r.row !== item.row || (await sha256(r.fingerprint)) !== item.expectedToken) return { status: 'stale' };
		if (!r.unlinked || r.type !== 'Spesa' || r.archived || r.groupArchived || !allowedCategoryKinds(r.type, r.amount).includes(r.kind))
			throw Error('Invalid Desk category or linked movement');
	}
	const batch = JSON.stringify(rows.results.map((r) => ({ ...r, version: r.version + 1, receiptId: `desk:${input.requestId}:${r.row}` }))),
		attempt = crypto.randomUUID(),
		guard =
			'EXISTS(SELECT 1 FROM finance_classification_batches_v2 WHERE account_id=? AND request_id=? AND request_hash=? AND attempt_id=?)',
		proof = [principal, input.requestId, hash, attempt];
	const exact = `${fingerprintSQL}=${extract('fingerprint')} AND ${unlinked} AND c.archived=0 AND g.archived=0 AND c.name=${extract('label')} AND c.kind=${extract('kind')}`;
	await db.batch([
		db
			.prepare(
				`INSERT INTO finance_classification_batches_v2(account_id,request_id,request_hash,attempt_id,row_count) SELECT ?,?,?,?,? WHERE (SELECT COUNT(*) FROM finance_catalog_revision)=1 AND EXISTS(SELECT 1 FROM finance_catalog_revision WHERE account_id=? AND revision=?) AND (SELECT COUNT(*) ${stateSQL} WHERE ${exact})=? ON CONFLICT(account_id,request_id) DO NOTHING`,
			)
			.bind(...proof, items.length, principal, input.expectedRevision, batch, principal, principal, principal, items.length),
		db
			.prepare(
				`INSERT INTO finance_classification_receipts_v2(account_id,request_id,request_hash,attempt_id,movement_source_row,prior_category_id,prior_label,new_category_id,new_label,version) SELECT ?,${extract('receiptId')},?,?||':'||${extract('row')},${extract('row')},${extract('priorCategoryId')},${extract('priorLabel')},${extract('categoryId')},${extract('label')},${extract('version')} FROM json_each(?) j WHERE ${guard}`,
			)
			.bind(principal, hash, attempt, batch, ...proof),
		db
			.prepare(
				`UPDATE movements SET category=(SELECT ${extract('label')} FROM json_each(?) j WHERE ${extract('row')}=movements.source_row),notes=CASE WHEN instr(COALESCE(notes,''),'[Categoria manuale]')>0 THEN notes ELSE COALESCE(notes,'')||' [Categoria manuale]' END WHERE source_row IN (SELECT ${extract('row')} FROM json_each(?) j) AND ${guard}`,
			)
			.bind(batch, batch, ...proof),
		db
			.prepare(
				`INSERT INTO finance_movement_category_v2(account_id,movement_source_row,category_id,label_at_write,provenance,catalog_revision) SELECT ?,${extract('row')},${extract('categoryId')},${extract('label')},'manual',? FROM json_each(?) j WHERE ${guard} ON CONFLICT(account_id,movement_source_row) DO UPDATE SET category_id=excluded.category_id,label_at_write=excluded.label_at_write,provenance='manual',catalog_revision=excluded.catalog_revision`,
			)
			.bind(principal, input.expectedRevision, batch, ...proof),
		db
			.prepare(
				`INSERT INTO finance_movement_classification_versions_v2(account_id,movement_source_row,version) SELECT ?,${extract('row')},${extract('version')} FROM json_each(?) j WHERE ${guard} ON CONFLICT(account_id,movement_source_row) DO UPDATE SET version=excluded.version`,
			)
			.bind(principal, batch, ...proof),
	]);
	const stored = await receipt(db, principal, input.requestId).first();
	return stored ? result(stored, hash) : { status: 'stale' };
}
