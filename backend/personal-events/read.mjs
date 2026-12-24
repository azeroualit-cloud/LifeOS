import { writePersonalTypes, typeToken } from './types.mjs';
import { writePersonalEvent, personalDocument, personalToken } from './write.mjs';
import { scopeQuery, requireSinglePrincipal } from '../common/legacy-scope.mjs';
import { monthBounds } from '../activities/domain/recurrence.mjs';
import { clientScope } from '../common/hash.mjs';
import { json, problem, boundedJSON, writeGuard } from '../common/http.mjs';
const document = (row) => {
	const parsed = row ? JSON.parse(row.doc) : {};
	if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) throw Error('Invalid personal event document');
	return parsed;
};
export async function readPersonalEvents(db, principal, scope, month, reveal) {
	const { low, high } = monthBounds(month);
	const [owners, rows] = await db.batch([
		db.prepare(scopeQuery),
		db.prepare("SELECT key,doc,modified FROM web_settings WHERE key IN ('private-log','event-types')"),
	]);
	requireSinglePrincipal(scope, owners.results, principal);
	const source = rows.results.find((r) => r.key === 'private-log'),
		log = personalDocument(source),
		all = log.entries;
	const entries = all
		.filter((e) => e.day >= low && e.day < high)
		.sort((a, b) => a.day.localeCompare(b.day) || (a.time ?? '').localeCompare(b.time ?? '') || a.id.localeCompare(b.id));
	const counts = new Map();
	for (const e of entries) counts.set(e.day, (counts.get(e.day) ?? 0) + 1);
	const days = [...counts].map(([day, count]) => ({ day, count }));
	if (!reveal) return { month, days };
	const typeRow = rows.results.find((r) => r.key === 'event-types'),
		types = document(typeRow);
	return {
		month,
		days,
		entries,
		types,
		clientScope: await clientScope(principal),
		expectedToken: await personalToken(source, principal),
		expectedTypeToken: await typeToken(source, typeRow, principal),
	};
}
export async function handlePersonalEvents(request, { DB, principal, ledgerScope }) {
	if (request.method === 'POST') {
		const url = new URL(request.url),
			guard = await writeGuard(request, url, principal);
		if (guard) return guard;
		try {
			const cmd = await boundedJSON(request);
			const result =
				cmd?.type === 'type_ops'
					? await writePersonalTypes(DB, principal, ledgerScope, cmd)
					: await writePersonalEvent(DB, principal, ledgerScope, cmd);
			return json(result, result.status === 'applied' ? 200 : 409);
		} catch {
			return problem('Invalid or unavailable personal event', 409);
		}
	}
	if (request.method !== 'GET') return problem('Method not allowed', 405);
	const p = new URL(request.url).searchParams;
	try {
		return json(await readPersonalEvents(DB, principal, ledgerScope, p.get('month'), p.get('reveal') === '1'));
	} catch (e) {
		return e.message === 'Invalid month' ? problem('Invalid month', 400) : problem('Personal events unavailable', 503);
	}
}
