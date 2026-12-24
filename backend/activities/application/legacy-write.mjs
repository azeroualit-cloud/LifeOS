import { seriesToken } from '../domain/series-token.mjs';
import { saveActivity } from '../activities.mjs';
import { scopeQuery, requireSinglePrincipal } from '../../common/legacy-scope.mjs';
import { taskColumns, taskToken } from '../domain/task-token.mjs';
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
		fingerprintProof: true,
		createOnly: input.sourceId === 0,
		verify: input.sourceId
			? async (old, identity, source, id, context) => {
					if (!old || source !== input.source || id !== input.sourceId || (identity?.uid ?? source + ':' + id) !== input.uid)
						throw Error('Stale activity identity');
					const expected =
						source === 'task'
							? await taskToken(old, identity)
							: await seriesToken(
									{ ...old, ...context.eventRepeat },
									identity,
									JSON.parse(context.eventExceptions ?? '[]').map(([day, status, updated_at]) => ({ day, status, updated_at })),
								);
					if (typeof input.expectedToken !== 'string' || input.expectedToken !== expected) throw Error('Stale activity revision');
					return source === 'task' ? taskColumns : eventColumns;
				}
			: null,
	});
}
