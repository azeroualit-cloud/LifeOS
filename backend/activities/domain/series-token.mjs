import { sha256 } from '../../common/hash.mjs';
import { eventToken } from './calendar-token.mjs';
export const seriesStates = (rows) =>
	rows.map((r) => ({ day: r.day, status: r.status, updated_at: r.updated_at })).sort((a, b) => a.day.localeCompare(b.day));
export async function seriesToken(row, identity, states) {
	return sha256(JSON.stringify([await eventToken(row, null, identity), seriesStates(states)]));
}
export async function seriesTokens(events, identities, states) {
	const byId = new Map();
	for (const r of states) {
		const list = byId.get(r.event_id) ?? [];
		list.push(r);
		byId.set(r.event_id, list);
	}
	return new Map(
		await Promise.all(events.map(async (r) => [r.id, await seriesToken(r, identities.get('event:' + r.id), byId.get(r.id) ?? [])])),
	);
}
