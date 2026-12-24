import { writeCompletedDelete } from '../application/bulk-delete.mjs';
import { writeSeries } from '../application/series.mjs';
import { writeTaskOrder, writeTaskDelete } from '../application/task-commands.mjs';
import { writeActivityCategory } from '../application/categories.mjs';
import { writeShift } from '../application/shift.mjs';
import { writeEventStatus } from '../application/event-status.mjs';
import { writeTaskStatus } from '../application/task-status.mjs';
import { readActivities } from '../application/read.mjs';
import { createActivity } from '../application/create.mjs';
import { clientScope } from '../../common/hash.mjs';
import { json, problem, boundedJSON, writeGuard } from '../../common/http.mjs';
export async function handleActivities(request, { DB, principal, ledgerScope }) {
	if (typeof principal !== 'string' || !principal.trim()) return problem('Unauthorized', 401);
	const url = new URL(request.url);
	if (request.method === 'GET') {
		try {
			return json({
				...(await readActivities(DB, principal, ledgerScope, url.searchParams.get('month'))),
				clientScope: await clientScope(principal),
			});
		} catch (e) {
			return e.message === 'Invalid month' ? problem('Invalid month', 400) : problem('Activities unavailable', 503);
		}
	}
	if (request.method !== 'POST') return problem('Method not allowed', 405);
	const guard = await writeGuard(request, url, principal);
	if (guard) return guard;
	let input;
	try {
		input = await boundedJSON(request);
	} catch {
		return problem('Invalid body', 400);
	}
	try {
		const r = await (['event_edit', 'event_split', 'event_delete'].includes(input?.type)
			? writeSeries(DB, principal, ledgerScope, input)
			: input?.type === 'task_reorder'
				? writeTaskOrder(DB, principal, ledgerScope, input)
				: input?.type === 'task_delete_completed'
					? writeCompletedDelete(DB, principal, ledgerScope, input)
					: input?.type === 'task_delete'
						? writeTaskDelete(DB, principal, ledgerScope, input)
						: typeof input?.type === 'string' && input.type.startsWith('category_')
							? writeActivityCategory(DB, principal, ledgerScope, input)
							: input?.type === 'task_status'
								? writeTaskStatus(DB, principal, ledgerScope, input)
								: input?.type === 'paint_shift'
									? writeShift(DB, principal, ledgerScope, input)
									: input?.type === 'event_status'
										? writeEventStatus(DB, principal, ledgerScope, input)
										: createActivity(DB, principal, ledgerScope, input));
		return json(r, r.status === 'applied' ? 200 : 409);
	} catch (e) {
		return /^Invalid (activity|date)/.test(e.message) ? problem('Invalid activity', 400) : problem('Activities unavailable', 503);
	}
}
