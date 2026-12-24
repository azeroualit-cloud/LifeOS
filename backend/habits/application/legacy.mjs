import { activeHabitDay } from '../domain/day.mjs';
import { scopeQuery, requireSinglePrincipal } from '../../common/legacy-scope.mjs';
import { routineDayQuery, routineToken } from './read.mjs';
import { habitDue } from '../domain/schedule.mjs';
import { writeHabit } from './write.mjs';
export async function legacyHabitCheck(db, principal, scope, input) {
	const now = typeof input?.habitAt === 'number' && Number.isFinite(input.habitAt) ? new Date(input.habitAt * 1000) : new Date();
	if (!Number.isFinite(+now) || +now > Date.now() + 60000) throw Error('Invalid habit instant');
	const day = await activeHabitDay(db, now),
		id = Number(input?.id);
	if (input?.day !== day || !Number.isSafeInteger(id) || id < 1 || typeof input.checked !== 'boolean') throw Error('Invalid habit command');
	const [owners, rows] = await db.batch([db.prepare(scopeQuery), routineDayQuery(db, day, id)]);
	requireSinglePrincipal(scope, owners.results, principal);
	const r = rows.results[0];
	if (!r || (input.checked && !habitDue(r.schedule_json, day))) throw Error('Invalid habit command');
	if ((r.checked_at !== null) === input.checked) return true;
	const result = await writeHabit(db, principal, scope, {
		requestId: crypto.randomUUID(),
		id,
		day,
		checked: input.checked,
		expectedToken: await routineToken(r, day),
	});
	if (result.status !== 'applied') throw Error('Stale habit check');
	return true;
}
