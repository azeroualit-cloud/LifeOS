import { sha256 } from '../../common/hash.mjs';
import { scopeQuery, requireSinglePrincipal } from '../../common/legacy-scope.mjs';
import { taskColumns, taskToken } from '../domain/task-token.mjs';

const selectTask = 'SELECT * FROM os_tasks WHERE id=?';
const selectIdentity = "SELECT * FROM os_activity_identity WHERE kind='task' AND source_id=?";
export async function writeTaskStatus(db, principal, scope, input) {
	if (
		!input ||
		!/^[-\w]{8,80}$/.test(input.requestId ?? '') ||
		!Number.isSafeInteger(input.sourceId) ||
		input.sourceId < 1 ||
		!['todo', 'waiting', 'done'].includes(input.status) ||
		!/^[a-f0-9]{64}$/.test(input.expectedToken ?? '')
	)
		throw Error('Invalid activity status');
	const id = input.sourceId,
		requestId = 'v2-status:' + input.requestId,
		fp = await sha256(JSON.stringify([id, input.expectedToken, input.status]));
	const receipt = db.prepare('SELECT fingerprint FROM os_activity_requests WHERE id=?').bind(requestId);
	const [owners, prior, tasks, identities] = await db.batch([
		db.prepare(scopeQuery),
		receipt,
		db.prepare(selectTask).bind(id),
		db.prepare(selectIdentity).bind(id),
	]);
	requireSinglePrincipal(scope, owners.results, principal);
	const previous = prior.results[0];
	if (previous) return { status: previous.fingerprint === fp ? 'applied' : 'conflict' };
	const task = tasks.results[0],
		identity = identities.results[0];
	if (!task || (await taskToken(task, identity)) !== input.expectedToken) return { status: 'stale' };
	const gate = crypto.randomUUID();
	const predicate =
		'(SELECT COUNT(*) FROM finance_catalog_revision)=1 AND EXISTS(SELECT 1 FROM finance_catalog_revision WHERE account_id=?) AND EXISTS(SELECT 1 FROM os_tasks WHERE id=? AND ' +
		taskColumns.map((k) => k + ' IS ?').join(' AND ') +
		') AND ' +
		(identity
			? 'EXISTS(SELECT 1 FROM os_activity_identity WHERE uid=? AND kind=? AND source_id=? AND metadata IS ?)'
			: "NOT EXISTS(SELECT 1 FROM os_activity_identity WHERE kind='task' AND source_id=?)");
	const args = [
		principal,
		id,
		...taskColumns.map((k) => task[k] ?? null),
		...(identity ? [identity.uid, identity.kind, identity.source_id, identity.metadata] : [id]),
	];
	const status = input.status;
	await db.batch([
		db
			.prepare('INSERT OR IGNORE INTO os_activity_requests(id,fingerprint,token) SELECT ?,?,? WHERE ' + predicate)
			.bind(requestId, fp, gate, ...args),
		db
			.prepare(
				"UPDATE os_tasks SET section_status=CASE WHEN ?='done' THEN CASE WHEN status IN ('todo','waiting') THEN status ELSE section_status END ELSE ? END,status=?,completed_at=CASE WHEN ?='done' THEN COALESCE(completed_at,strftime('%Y-%m-%dT%H:%M:%SZ','now')) ELSE NULL END,updated_at=CURRENT_TIMESTAMP WHERE id=? AND EXISTS(SELECT 1 FROM os_activity_requests WHERE id=? AND token=?)",
			)
			.bind(status, status, status, status, id, requestId, gate),
	]);
	const saved = await receipt.first();
	return { status: saved ? (saved.fingerprint === fp ? 'applied' : 'conflict') : 'stale' };
}
// IPA112 predates tokens for this explicit status-only RPC. Read the current
// task and still use the same atomic CAS writer. No other fields are replaced.
export async function legacyTaskStatus(db, principal, scope, input) {
	const id = Number(input?.id);
	if (!Number.isSafeInteger(id) || id < 1 || !['todo', 'waiting', 'done'].includes(input?.status)) throw Error('Invalid activity status');
	const [owners, tasks, identities] = await db.batch([
		db.prepare(scopeQuery),
		db.prepare(selectTask).bind(id),
		db.prepare(selectIdentity).bind(id),
	]);
	requireSinglePrincipal(scope, owners.results, principal);
	const task = tasks.results[0];
	if (!task) throw Error('Invalid activity status');
	if (task.status === input.status) return true;
	const result = await writeTaskStatus(db, principal, scope, {
		requestId: crypto.randomUUID(),
		sourceId: id,
		expectedToken: await taskToken(task, identities.results[0]),
		status: input.status,
	});
	if (result.status !== 'applied') throw Error('Stale task status');
	return true;
}
