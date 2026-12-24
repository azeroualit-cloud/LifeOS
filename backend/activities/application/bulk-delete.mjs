import { sha256 } from '../../common/hash.mjs';
import { requireSinglePrincipal, scopeQuery } from '../../common/legacy-scope.mjs';
import { validCommandId, receiptQuery, checkReceipt, calendarCommit } from './calendar-commit.mjs';
import { taskToken, taskColumns } from '../domain/task-token.mjs';
export async function writeCompletedDelete(db, principal, scope, input) {
	if (
		!input ||
		!validCommandId(input.requestId) ||
		typeof input.category !== 'string' ||
		!Array.isArray(input.items) ||
		!input.items.length ||
		input.items.length > 500 ||
		input.items.some(
			(x) => !Number.isSafeInteger(x?.sourceId) || x.sourceId < 1 || typeof x.uid !== 'string' || typeof x.expectedToken !== 'string',
		) ||
		new Set(input.items.map((x) => x.sourceId)).size !== input.items.length
	)
		throw Error('Invalid activity bulk delete');
	const rid = 'task-delete-completed:' + input.requestId,
		fp = await sha256(JSON.stringify(input));
	const [owner, prior, rows, identities] = await db.batch([
		db.prepare(scopeQuery),
		receiptQuery(db, rid),
		db.prepare("SELECT * FROM os_tasks WHERE list_kind=? AND status='done' ORDER BY id LIMIT 501").bind(input.category),
		db
			.prepare(
				"SELECT i.* FROM os_activity_identity i JOIN os_tasks t ON t.id=i.source_id WHERE i.kind='task' AND t.list_kind=? AND t.status='done'",
			)
			.bind(input.category),
	]);
	requireSinglePrincipal(scope, owner.results, principal);
	if (prior.results[0]) return checkReceipt(prior.results[0], fp);
	if (rows.results.length !== input.items.length) return { status: 'stale' };
	const byId = new Map(identities.results.map((x) => [x.source_id, x])),
		requested = new Map(input.items.map((x) => [x.sourceId, x]));
	const snapshots = [];
	for (const row of rows.results) {
		const item = requested.get(row.id),
			identity = byId.get(row.id);
		if (!item || item.uid !== (identity?.uid ?? 'task:' + row.id) || item.expectedToken !== (await taskToken(row, identity)))
			return { status: 'stale' };
		snapshots.push([row.id, ...taskColumns.map((k) => row[k] ?? null), identity?.uid ?? null, identity?.metadata ?? null]);
	}
	const checks = taskColumns.map((k, i) => `t.${k} IS NOT json_extract(j.value,'$[${i + 1}]')`).join(' OR ');
	const predicate = `EXISTS(SELECT 1 FROM os_categories WHERE key=?) AND (SELECT COUNT(*) FROM os_tasks WHERE list_kind=? AND status='done')=? AND NOT EXISTS(SELECT 1 FROM json_each(?) j LEFT JOIN os_tasks t ON t.id=json_extract(j.value,'$[0]') LEFT JOIN os_activity_identity i ON i.kind='task' AND i.source_id=t.id WHERE t.id IS NULL OR ${checks} OR i.uid IS NOT json_extract(j.value,'$[${taskColumns.length + 1}]') OR i.metadata IS NOT json_extract(j.value,'$[${taskColumns.length + 2}]'))`;
	const items = JSON.stringify(input.items.map((x) => [x.sourceId, x.uid]));
	return calendarCommit(
		db,
		principal,
		rid,
		fp,
		predicate,
		[input.category, input.category, input.items.length, JSON.stringify(snapshots)],
		(guard, id, gate) => [
			db
				.prepare(
					"INSERT INTO os_activity_tombstones(uid,kind,source_id) SELECT json_extract(j.value,'$[1]'),'task',json_extract(j.value,'$[0]') FROM json_each(?) j WHERE " +
						guard,
				)
				.bind(items, id, gate),
			db
				.prepare(
					"DELETE FROM os_activity_identity WHERE kind='task' AND source_id IN(SELECT json_extract(value,'$[0]') FROM json_each(?)) AND " +
						guard,
				)
				.bind(items, id, gate),
			db
				.prepare("DELETE FROM os_tasks WHERE id IN(SELECT json_extract(value,'$[0]') FROM json_each(?)) AND " + guard)
				.bind(items, id, gate),
		],
	);
}
export async function legacyCompletedDelete(db, principal, scope, input) {
	if (!input?.requestId || !Array.isArray(input.items)) throw Error('Task delete needs current revision');
	const r = await writeCompletedDelete(db, principal, scope, { ...input, type: 'task_delete_completed' });
	if (r.status !== 'applied') throw Error('Stale task delete');
	return true;
}
