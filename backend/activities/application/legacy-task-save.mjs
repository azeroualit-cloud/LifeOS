import { sha256 } from '../../common/hash.mjs';
import { stableJSON } from '../../common/canonical-json.mjs';
import { requireSinglePrincipal, scopeQuery } from '../../common/legacy-scope.mjs';
import { createActivity } from './create.mjs';
import { readTaskForDelete } from './task-commands.mjs';
import { taskToken } from '../domain/task-token.mjs';
import { validCommandId } from './calendar-commit.mjs';
// Older clients normally negotiate unifiedActivities and send saveActivity. A
// direct fallback needs an actual request identity and current revision too.
export async function legacySaveTask(db, principal, scope, input) {
	if (!input || !validCommandId(input.requestId) || !Number.isSafeInteger(input.id) || input.id < 0)
		throw Error('Task save needs request identity');
	const fingerprint = await sha256(stableJSON(input)),
		rid = input.requestId,
		canonicalID = 'lt-' + (await sha256(rid)),
		storedQuery = db.prepare('SELECT fingerprint,command FROM os_activity_legacy_task_commands WHERE id=?').bind(rid);
	const [owner, prior] = await db.batch([db.prepare(scopeQuery), storedQuery]);
	requireSinglePrincipal(scope, owner.results, principal);
	if (prior.results[0]) {
		if (prior.results[0].fingerprint !== fingerprint) throw Error('Legacy task request conflict');
		const r = await createActivity(db, principal, scope, JSON.parse(prior.results[0].command));
		if (r.status !== 'applied') throw Error('Task save conflict');
		return true;
	}
	const creating = input.id === 0;
	const { row, identity } = creating ? {} : await readTaskForDelete(db, principal, scope, input.id);
	if (!creating && (!row || typeof input.expectedToken !== 'string' || input.expectedToken !== (await taskToken(row, identity))))
		throw Error('Task edit needs current revision');
	const field = (k, fallback) => (Object.hasOwn(input, k) ? input[k] : fallback),
		meta = identity ? JSON.parse(identity.metadata) : {};
	const day = field('scheduled_date', row?.scheduled_date ?? null),
		scheduledTime = field('scheduled_time', row?.scheduled_time ?? null);
	const command = {
		type: creating ? 'create' : 'edit_task',
		requestId: canonicalID,
		...(creating ? {} : { uid: identity?.uid ?? 'task:' + input.id, sourceId: input.id, expectedToken: input.expectedToken }),
		title: field('title', row?.title),
		notes: field('notes', row?.notes ?? ''),
		category: field('list_kind', row?.list_kind ?? 'action'),
		day,
		dueDate: field('due_date', row?.due_date ?? null),
		startTime: day ? scheduledTime : null,
		endTime: null,
		scheduledTime,
		location: meta.location ?? '',
		frequency: 'none',
		untilDay: null,
	};
	await db
		.prepare(
			'INSERT OR IGNORE INTO os_activity_legacy_task_commands(id,fingerprint,command) SELECT ?,?,? WHERE (SELECT COUNT(*) FROM finance_catalog_revision)=1 AND EXISTS(SELECT 1 FROM finance_catalog_revision WHERE account_id=?)',
		)
		.bind(rid, fingerprint, JSON.stringify(command), principal)
		.run();
	const stored = await storedQuery.first();
	if (!stored || stored.fingerprint !== fingerprint) throw Error('Legacy task request conflict');
	const r = await createActivity(db, principal, scope, JSON.parse(stored.command));
	if (r.status !== 'applied') throw Error('Task save conflict');
	return true;
}
