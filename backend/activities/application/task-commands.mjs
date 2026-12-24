import { stableJSON } from '../../common/canonical-json.mjs';
import { sha256 } from '../../common/hash.mjs';
import { requireSinglePrincipal, scopeQuery } from '../../common/legacy-scope.mjs';
import { validCommandId, receiptQuery, checkReceipt, calendarCommit } from './calendar-commit.mjs';
import { taskToken, taskColumns } from '../domain/task-token.mjs';
const orderRows = (rows, category) =>
	rows
		.filter((r) => r.list_kind === category && r.status === 'todo')
		.sort((a, b) => a.sort_order - b.sort_order || a.id - b.id)
		.map((r) => [r.id, r.sort_order]);
export const taskOrderToken = (rows, category) => sha256(JSON.stringify([category, orderRows(rows, category)]));
export async function taskOrderTokens(rows, categories) {
	return Object.fromEntries(await Promise.all(categories.map(async (c) => [c.key, await taskOrderToken(rows, c.key)])));
}
export async function writeTaskOrder(db, principal, scope, input) {
	if (
		!input ||
		!validCommandId(input.requestId) ||
		typeof input.category !== 'string' ||
		!Array.isArray(input.ids) ||
		input.ids.length > 5000 ||
		input.ids.some((id) => !Number.isSafeInteger(id) || id < 1) ||
		new Set(input.ids).size !== input.ids.length ||
		typeof input.expectedToken !== 'string'
	)
		throw Error('Invalid activity order');
	const rid = 'task-order:' + input.requestId,
		fp = await sha256(stableJSON(input));
	const [owners, prior, tasks] = await db.batch([
		db.prepare(scopeQuery),
		receiptQuery(db, rid),
		db
			.prepare("SELECT id,sort_order,list_kind,status FROM os_tasks WHERE list_kind=? AND status='todo' ORDER BY sort_order,id")
			.bind(input.category),
	]);
	requireSinglePrincipal(scope, owners.results, principal);
	if (prior.results[0]) return checkReceipt(prior.results[0], fp);
	const rows = tasks.results,
		ids = rows.map((r) => r.id),
		category = input.category;
	if (
		input.expectedToken !== (await taskOrderToken(rows, category)) ||
		input.ids.length !== ids.length ||
		input.ids.some((id) => !ids.includes(id))
	)
		return { status: 'stale' };
	const check =
		"EXISTS(SELECT 1 FROM os_categories WHERE key=?) AND (SELECT COUNT(*) FROM os_tasks WHERE list_kind=? AND status='todo')=? AND NOT EXISTS(SELECT 1 FROM json_each(?) j LEFT JOIN os_tasks t ON t.id=json_extract(j.value,'$[0]') WHERE t.id IS NULL OR t.sort_order IS NOT json_extract(j.value,'$[1]') OR t.list_kind IS NOT ? OR t.status IS NOT 'todo')";
	return calendarCommit(
		db,
		principal,
		rid,
		fp,
		check,
		[category, category, ids.length, JSON.stringify(orderRows(rows, category)), category],
		(guard, id, gate) =>
			db
				.prepare(
					"UPDATE os_tasks SET sort_order=(SELECT CAST(j.key AS INTEGER) FROM json_each(?) j WHERE j.value=os_tasks.id) WHERE list_kind=? AND status='todo' AND " +
						guard,
				)
				.bind(JSON.stringify(input.ids), category, id, gate),
	);
}
export async function readTaskForDelete(db, principal, scope, id) {
	const [owners, tasks, identities, deleted] = await db.batch([
		db.prepare(scopeQuery),
		db.prepare('SELECT * FROM os_tasks WHERE id=?').bind(id),
		db.prepare("SELECT * FROM os_activity_identity WHERE kind='task' AND source_id=?").bind(id),
		db.prepare("SELECT * FROM os_activity_tombstones WHERE kind='task' AND source_id=?").bind(id),
	]);
	requireSinglePrincipal(scope, owners.results, principal);
	return { row: tasks.results[0], identity: identities.results[0], deleted: deleted.results[0] };
}
export async function writeTaskDelete(db, principal, scope, input) {
	if (
		!input ||
		!validCommandId(input.requestId) ||
		!Number.isSafeInteger(input.sourceId) ||
		input.sourceId < 1 ||
		typeof input.uid !== 'string' ||
		typeof input.expectedToken !== 'string'
	)
		throw Error('Invalid activity delete');
	const id = input.sourceId,
		rid = 'task-delete:' + input.requestId,
		fp = await sha256(stableJSON(input));
	const { row, identity } = await readTaskForDelete(db, principal, scope, id),
		prior = await receiptQuery(db, rid).first();
	if (prior) return checkReceipt(prior, fp);
	if (!row || input.uid !== (identity?.uid ?? 'task:' + id) || input.expectedToken !== (await taskToken(row, identity)))
		return { status: 'stale' };
	const check =
		'EXISTS(SELECT 1 FROM os_tasks WHERE id=? AND ' +
		taskColumns.map((k) => k + ' IS ?').join(' AND ') +
		') AND ' +
		(identity
			? 'EXISTS(SELECT 1 FROM os_activity_identity WHERE uid=? AND kind=? AND source_id=? AND metadata IS ?)'
			: "NOT EXISTS(SELECT 1 FROM os_activity_identity WHERE kind='task' AND source_id=?)");
	const checkArgs = [
		id,
		...taskColumns.map((k) => row[k] ?? null),
		...(identity ? [identity.uid, identity.kind, identity.source_id, identity.metadata] : [id]),
	];
	return calendarCommit(db, principal, rid, fp, check, checkArgs, (guard, r, g) => [
		db.prepare("INSERT INTO os_activity_tombstones(uid,kind,source_id) SELECT ?,'task',? WHERE " + guard).bind(input.uid, id, r, g),
		db.prepare("DELETE FROM os_activity_identity WHERE kind='task' AND source_id=? AND " + guard).bind(id, r, g),
		db.prepare('DELETE FROM os_tasks WHERE id=? AND ' + guard).bind(id, r, g),
	]);
}
export async function legacyTaskOrder(db, principal, scope, input) {
	if (!validCommandId(input?.requestId) || typeof input.expectedToken !== 'string') throw Error('Task order needs current revision');
	const r = await writeTaskOrder(db, principal, scope, { ...input, type: 'task_reorder' });
	if (r.status !== 'applied') throw Error('Stale task order');
	return true;
}
export async function legacyTaskDelete(db, principal, scope, id, expectedToken, requestId) {
	if (!Number.isSafeInteger(id) || id < 1) throw Error('Invalid task identity');
	const { row, identity, deleted } = await readTaskForDelete(db, principal, scope, id);
	if ((!row && !deleted) || typeof expectedToken !== 'string' || !validCommandId(requestId))
		throw Error('Task delete needs current revision');
	const r = await writeTaskDelete(db, principal, scope, {
		type: 'task_delete',
		sourceId: id,
		uid: identity?.uid ?? deleted?.uid ?? 'task:' + id,
		expectedToken,
		requestId,
	});
	if (r.status !== 'applied') throw Error('Stale task delete');
	return true;
}
