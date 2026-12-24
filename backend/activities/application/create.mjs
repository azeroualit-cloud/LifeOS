import { taskToken, taskColumns } from '../domain/task-token.mjs';
import { saveActivity } from '../activities.mjs';
import { civilDay } from '../../common/civil-date.mjs';
import { requireSinglePrincipal, scopeQuery } from '../../common/legacy-scope.mjs';
const nullableDay = (v) => (v == null || v === '' ? null : civilDay(v));
function clock(v) {
	if (v == null || v === '') return null;
	if (typeof v !== 'string' || !/^([01]\d|2[0-3]):[0-5]\d$/.test(v)) throw Error('Invalid activity clock');
	return v;
}
function str(v, max, required = false) {
	if (v == null && !required) return '';
	if (typeof v !== 'string' || v.length > max || (required && !v.trim())) throw Error('Invalid activity text');
	return v;
}
export async function createActivity(db, principal, scope, input) {
	if (!input || typeof input.requestId !== 'string' || !/^[-\w]{8,80}$/.test(input.requestId)) throw Error('Invalid activity request');
	const edit = input.type === 'edit_task';
	if (input.type != null && !['create', 'edit_task'].includes(input.type)) throw Error('Invalid activity command');
	if (
		edit &&
		(typeof input.uid !== 'string' ||
			!/^[-\w:]{1,100}$/.test(input.uid) ||
			!Number.isSafeInteger(input.sourceId) ||
			input.sourceId < 1 ||
			typeof input.expectedToken !== 'string' ||
			!/^[a-f0-9]{64}$/.test(input.expectedToken))
	)
		throw Error('Invalid activity edit');
	const owners = await db.prepare(scopeQuery).all();
	requireSinglePrincipal(scope, owners.results, principal);
	const day = nullableDay(input.day),
		due = nullableDay(input.dueDate),
		start = clock(input.startTime),
		end = clock(input.endTime),
		until = nullableDay(input.untilDay),
		frequency = input.frequency ?? 'none',
		category = str(input.category, 100, true);
	if (
		(end && (!start || end < start)) ||
		(!day && (start || end || until || frequency !== 'none')) ||
		(day && due && due < day) ||
		(day && until && until < day) ||
		!['none', 'weekly', 'monthly', 'yearly'].includes(frequency)
	)
		throw Error('Invalid activity period');
	if (!(await db.prepare('SELECT key FROM os_categories WHERE key=?').bind(category).first())) throw Error('Invalid activity category');
	const p = {
		uid: edit ? input.uid : 'v2:' + input.requestId,
		requestId: 'v2-' + input.requestId,
		source: 'task',
		sourceId: edit ? input.sourceId : 0,
		title: str(input.title, 160, true),
		notes: str(input.notes, 1000),
		list_kind: category,
		day,
		due_date: due,
		start_time: start,
		end_time: end,
		location: str(input.location, 160),
		frequency,
		until_day: until,
		scheduled_time: clock(input.scheduledTime),
	};
	try {
		await saveActivity(db, p, {
			principal,
			createOnly: !edit,
			verify: edit
				? async (old, identity, source, id) => {
						if (
							!old ||
							source !== 'task' ||
							id !== input.sourceId ||
							(identity?.uid ?? 'task:' + id) !== input.uid ||
							(await taskToken(old, identity)) !== input.expectedToken
						)
							throw Error('V2 stale activity');
						if (old.scheduled_date && day !== old.scheduled_date) throw Error('Invalid activity scheduled conversion');
						return taskColumns;
					}
				: null,
		});
		return { status: 'applied', uid: p.uid };
	} catch (e) {
		if (/V2 stale activity|Richiesta concorrente/.test(e.message)) return { status: 'stale' };
		if (/Identificativo richiesta|V2 activity already exists/.test(e.message)) return { status: 'conflict' };
		throw e;
	}
}
