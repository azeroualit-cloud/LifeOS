import { requireSinglePrincipal, scopeQuery } from '../common/legacy-scope.mjs';
import { sha256 } from '../common/hash.mjs';
import { json, problem, writeGuard, boundedJSON } from '../common/http.mjs';
import { clientScope } from '../common/hash.mjs';
const statuses = ['Previsto', 'Programmato', 'Annullato'];
const fingerprint = `json_array(e.source_row,e.name,e.total,e.start_month,e.end_month,e.status,e.repeat_rule,e.payment_account,e.paid_date,c.id,c.start_month,c.end_month,c.total_cents,c.kind,c.status,(SELECT COUNT(*) FROM finance_legacy_extra_status_receipts rr WHERE rr.source_row=e.source_row))`;
const join = `FROM extraordinary e LEFT JOIN extraordinary_cycles c ON c.id=(SELECT MAX(id) FROM extraordinary_cycles WHERE extraordinary_source_row=e.source_row)`;
const noLinks = `NOT EXISTS(SELECT 1 FROM extraordinary_movement_links WHERE cycle_id=c.id) AND NOT EXISTS(SELECT 1 FROM extraordinary_settlements WHERE cycle_id=c.id)`;
const notAdopted = `NOT EXISTS(SELECT 1 FROM finance_plans_v2_state s,json_each(s.document,'$.plans') p WHERE json_extract(p.value,'$.legacy.type')='extra' AND CAST(json_extract(p.value,'$.legacy.sourceRow') AS INTEGER)=e.source_row)`;
const projection = `e.source_row sourceRow,e.name,e.status,c.id cycleId,c.status cycleStatus,c.end_month endMonth,c.total_cents amountCents,(${noLinks}) noLinks,(${notAdopted}) notAdopted,${fingerprint} fingerprint`;
const editable = (r) => r.cycleId !== null && statuses.includes(r.status) && r.status === r.cycleStatus && !!r.noLinks && !!r.notAdopted;
const receipt = (db, principal, id) =>
	db.prepare('SELECT request_hash FROM finance_legacy_extra_status_receipts WHERE account_id=? AND request_id=?').bind(principal, id);
const result = (r, hash) => ({ status: r.request_hash === hash ? 'applied' : 'request_conflict' });
async function snapshot(db, principal, scope, source = null, requestId = null) {
	const query = db.prepare(`SELECT ${projection} ${join} ${source === null ? 'ORDER BY e.source_row' : 'WHERE e.source_row=?'}`);
	const [owners, rows, prior] = await db.batch([
		db.prepare(scopeQuery),
		source === null ? query : query.bind(source),
		...(requestId ? [receipt(db, principal, requestId)] : []),
	]);
	requireSinglePrincipal(scope, owners.results, principal);
	return { rows: rows.results, prior: prior?.results[0] };
}
export async function readLegacyExtras(db, principal, scope) {
	const s = await snapshot(db, principal, scope);
	return {
		rows: await Promise.all(
			s.rows.map(async ({ fingerprint, ...r }) => ({ ...r, editable: editable(r), token: await sha256(fingerprint) })),
		),
	};
}
export async function writeLegacyExtraStatus(db, principal, scope, input) {
	if (
		!input ||
		!Number.isSafeInteger(input.sourceRow) ||
		input.sourceRow < 2 ||
		typeof input.requestId !== 'string' ||
		!/^[-\w]{8,80}$/.test(input.requestId) ||
		typeof input.expectedToken !== 'string' ||
		!statuses.includes(input.next)
	)
		throw Error('Invalid legacy extra change');
	const hash = await sha256(JSON.stringify([input.sourceRow, input.expectedToken, input.next])),
		s = await snapshot(db, principal, scope, input.sourceRow, input.requestId),
		r = s.rows[0];
	if (s.prior) return result(s.prior, hash);
	if (!r || !editable(r) || (await sha256(r.fingerprint)) !== input.expectedToken) return { status: 'stale' };
	const proof = [principal, input.requestId, hash, crypto.randomUUID()],
		guard =
			'EXISTS(SELECT 1 FROM finance_legacy_extra_status_receipts WHERE account_id=? AND request_id=? AND request_hash=? AND attempt_id=?)';
	await db.batch([
		db
			.prepare(
				`INSERT INTO finance_legacy_extra_status_receipts(account_id,request_id,request_hash,attempt_id,source_row) SELECT ?,?,?,?,? WHERE (SELECT COUNT(*) FROM finance_catalog_revision)=1 AND EXISTS(SELECT 1 FROM finance_catalog_revision WHERE account_id=?) AND EXISTS(SELECT 1 ${join} WHERE e.source_row=? AND ${fingerprint}=? AND ${noLinks} AND ${notAdopted}) ON CONFLICT(account_id,request_id) DO NOTHING`,
			)
			.bind(...proof, input.sourceRow, principal, input.sourceRow, r.fingerprint),
		db.prepare(`UPDATE extraordinary SET status=? WHERE source_row=? AND ${guard}`).bind(input.next, r.sourceRow, ...proof),
		db.prepare(`UPDATE extraordinary_cycles SET status=? WHERE id=? AND ${guard}`).bind(input.next, r.cycleId, ...proof),
	]);
	const stored = await receipt(db, principal, input.requestId).first();
	return stored ? result(stored, hash) : { status: 'stale' };
}
export async function legacyExtraStatus(db, principal, scope, input) {
	if (!input || typeof input !== 'object') throw Error('Legacy extra change requires snapshot');
	const r = await writeLegacyExtraStatus(db, principal, scope, input);
	if (r.status !== 'applied') throw Error('Legacy extra changed');
	return true;
}
export async function handleLegacyExtras(request, { DB, principal, ledgerScope }) {
	const url = new URL(request.url);
	try {
		if (request.method === 'GET')
			return json({ ...(await readLegacyExtras(DB, principal, ledgerScope)), clientScope: await clientScope(principal) });
		if (request.method !== 'POST') return problem('Method not allowed', 405);
		const guard = await writeGuard(request, url, principal);
		if (guard) return guard;
		let input;
		try {
			input = await boundedJSON(request, 4000);
		} catch {
			return problem('Invalid body', 400);
		}
		const r = await writeLegacyExtraStatus(DB, principal, ledgerScope, input);
		return json(r, r.status === 'applied' ? 200 : 409);
	} catch (e) {
		return /^Invalid/.test(e.message) ? problem('Invalid extra change', 400) : problem('Legacy extras unavailable', 503);
	}
}
