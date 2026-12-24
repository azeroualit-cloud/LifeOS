import { saveActivity } from '../activities.mjs';
import { scopeQuery, requireSinglePrincipal } from '../../common/legacy-scope.mjs';
import { taskColumns } from '../domain/task-token.mjs';
const eventColumns = ['title', 'day', 'start_time', 'end_time', 'location', 'notes', 'created_at', 'updated_at'];
export async function legacyActivityWrite(db, principal, scope, input) {
	if (
		!input ||
		typeof input.uid !== 'string' ||
		!Number.isSafeInteger(input.sourceId) ||
		input.sourceId < 0 ||
		!['task', 'event'].includes(input.source)
	)
		throw Error('Invalid activity');
	const owners = await db.prepare(scopeQuery).all();
	requireSinglePrincipal(scope, owners.results, principal);
	return saveActivity(db, input, {
		principal,
		createOnly: input.sourceId === 0,
		verify: input.sourceId
			? async (old, identity, source, id) => {
					if (!old || source !== input.source || id !== input.sourceId || (identity?.uid ?? source + ':' + id) !== input.uid)
						throw Error('Stale activity identity');
					return source === 'task' ? taskColumns : eventColumns;
				}
			: null,
	});
}
