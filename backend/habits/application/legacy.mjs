import { activeHabitDay } from '../domain/day.mjs';
import { writeHabit } from './write.mjs';
export async function legacyHabitCheck(db, principal, scope, input) {
	const now = typeof input?.habitAt === 'number' && Number.isFinite(input.habitAt) ? new Date(input.habitAt * 1000) : new Date();
	if (!Number.isFinite(+now) || +now > Date.now() + 60000) throw Error('Invalid habit instant');
	const day = await activeHabitDay(db, now),
		id = Number(input?.id);
	if (input?.day !== day || !Number.isSafeInteger(id) || id < 1 || typeof input.checked !== 'boolean') throw Error('Invalid habit command');
	const result = await writeHabit(db, principal, scope, {
		requestId: input.requestId,
		id,
		day,
		checked: input.checked,
		expectedToken: input.expectedToken,
	});
	if (result.status !== 'applied') throw Error('Stale habit check');
	return true;
}
