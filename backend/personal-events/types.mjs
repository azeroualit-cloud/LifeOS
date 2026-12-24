import { legacyPersonalSettings } from './legacy-settings.mjs';
import { evCleanType, evStr, evPeopleList } from '../bloom-foods/legacy/personal.mjs';
import { personalDocument, typeToken } from './write.mjs';
import { scopeQuery, requireSinglePrincipal } from '../common/legacy-scope.mjs';
import { sha256 } from '../common/hash.mjs';

export { typeToken };
function parseTypes(row) {
	const d = row ? JSON.parse(row.doc) : {};
	if (
		!d ||
		typeof d !== 'object' ||
		Array.isArray(d) ||
		!Array.isArray(d.types ?? []) ||
		!Array.isArray(d.people ?? []) ||
		!Array.isArray(d.labels ?? [])
	)
		throw Error('Invalid personal event types');
	return { ...d, version: d.version ?? 1, types: [...(d.types ?? [])], people: [...(d.people ?? [])], labels: [...(d.labels ?? [])] };
}
export function applyTypeOperations(log, types, ops, requestId) {
	if (!Array.isArray(ops) || !ops.length || ops.length > 40) throw Error('Invalid personal event type operations');
	const d = structuredClone(types),
		entries = structuredClone(log.entries),
		result = { types: [], archived: [] };
	for (const [index, o] of ops.entries()) {
		if (!o || typeof o !== 'object') throw Error('Invalid personal event type operation');
		switch (o.op) {
			case 'upsertType': {
				const input = { ...o.type, id: o.type?.id ?? requestId + '-' + index },
					i = d.types.findIndex((t) => t.id === input.id),
					t = evCleanType(input, i >= 0 ? d.types[i] : null);
				if (i >= 0) d.types[i] = t;
				else d.types.push(t);
				result.types.push(t.id);
				break;
			}
			case 'removeType': {
				const i = d.types.findIndex((t) => t.id === o.id);
				if (i < 0) break;
				if (entries.some((e) => (e.type ?? 'incontro') === o.id)) {
					d.types[i] = { ...d.types[i], archived: true };
					result.archived.push(o.id);
				} else d.types.splice(i, 1);
				break;
			}
			case 'addPeople': {
				for (const name of evPeopleList(o.names)) if (!d.people.some((p) => p.name === name)) d.people.push({ name });
				break;
			}
			case 'renamePerson': {
				const from = evStr(o.from, 60),
					to = evStr(o.to, 60);
				if (!from || !to || from === to) throw Error('Invalid person rename');
				for (const e of entries) {
					const list = Array.isArray(e.people) && e.people.length ? e.people : e.person ? [e.person] : [];
					if (!list.includes(from)) continue;
					const people = [...new Set(list.map((n) => (n === from ? to : n)))];
					e.people = people;
					e.person = people[0];
				}
				const former = d.people.find((p) => p.name === from);
				d.people = d.people.filter((p) => p.name !== from);
				if (!d.people.some((p) => p.name === to)) d.people.push({ ...former, name: to });
				break;
			}
			case 'archivePerson': {
				const name = evStr(o.name, 60);
				if (!name) throw Error('Invalid person');
				const i = d.people.findIndex((p) => p.name === name),
					archived = o.archived !== false;
				const { archived: old, ...rest } = i >= 0 ? d.people[i] : { name };
				const next = archived ? { ...rest, archived: true } : rest;
				if (i >= 0) d.people[i] = next;
				else d.people.push(next);
				break;
			}
			default:
				throw Error('Invalid personal event type operation');
		}
	}
	return { log: { ...log, entries }, types: d, result };
}
export async function writePersonalTypes(db, principal, scope, input, legacy = false) {
	if (
		!input ||
		!/^[-\w]{8,80}$/.test(input.requestId ?? '') ||
		!Array.isArray(input.ops) ||
		!input.ops.length ||
		input.ops.length > 40 ||
		(!legacy && !/^[a-f0-9]{64}$/.test(input.expectedTypeToken ?? ''))
	)
		throw Error('Invalid personal event type command');
	const requestId = input.requestId,
		fp = await sha256(JSON.stringify(input)),
		receipt = db.prepare('SELECT fingerprint,result FROM personal_event_v2_receipts WHERE request_id=?').bind(requestId);
	const [owners, prior, rows] = await db.batch([
		db.prepare(scopeQuery),
		receipt,
		db.prepare("SELECT key,doc,modified FROM web_settings WHERE key IN ('private-log','event-types')"),
	]);
	requireSinglePrincipal(scope, owners.results, principal);
	const answer = (r) => (r.fingerprint === fp ? JSON.parse(r.result) : { status: 'conflict' });
	if (prior.results[0]) return answer(prior.results[0]);
	const source = rows.results.find((r) => r.key === 'private-log'),
		typeRow = rows.results.find((r) => r.key === 'event-types');
	if (!legacy && (await typeToken(source, typeRow, principal)) !== input.expectedTypeToken) return { status: 'stale' };
	const log = personalDocument(source),
		types = parseTypes(typeRow),
		next = applyTypeOperations(log, types, input.ops, requestId);
	const logText = JSON.stringify(next.log),
		typeText = JSON.stringify(next.types);
	if (logText.length > 400000 || typeText.length > 64000) throw Error('Invalid personal event size');
	const check = (r, key) =>
		r
			? { sql: 'EXISTS(SELECT 1 FROM web_settings WHERE key=? AND doc IS ? AND modified IS ?)', args: [key, r.doc, r.modified] }
			: { sql: 'NOT EXISTS(SELECT 1 FROM web_settings WHERE key=?)', args: [key] };
	const a = check(source, 'private-log'),
		b = check(typeRow, 'event-types'),
		gate = crypto.randomUUID(),
		result = { status: 'applied', ...next.result };
	const guard = 'EXISTS(SELECT 1 FROM personal_event_v2_receipts WHERE request_id=? AND gate=?)';
	const steps = [
		db
			.prepare(
				'INSERT OR IGNORE INTO personal_event_v2_receipts(request_id,fingerprint,result,gate) SELECT ?,?,?,? WHERE (SELECT COUNT(*) FROM finance_catalog_revision)=1 AND EXISTS(SELECT 1 FROM finance_catalog_revision WHERE account_id=?) AND ' +
					a.sql +
					' AND ' +
					b.sql,
			)
			.bind(requestId, fp, JSON.stringify(result), gate, principal, ...a.args, ...b.args),
	];
	const put = (key, text, row) =>
		db
			.prepare(
				'INSERT INTO web_settings(key,doc,modified) SELECT ?,?,? WHERE ' +
					guard +
					' ON CONFLICT(key) DO UPDATE SET doc=excluded.doc,modified=excluded.modified',
			)
			.bind(key, text, Math.max(Date.now(), Number(row?.modified ?? 0) + 1), requestId, gate);
	if (JSON.stringify(log) !== logText) steps.push(put('private-log', logText, source));
	if (JSON.stringify(types) !== typeText || !typeRow) steps.push(put('event-types', typeText, typeRow));
	await db.batch(steps);
	const saved = await receipt.first();
	return saved ? answer(saved) : { status: 'stale' };
}
export async function legacyPersonalTypes(db, principal, scope, ops, proof) {
	const additive = Array.isArray(ops) && ops.length > 0 && ops.every((o) => o?.op === 'addPeople');
	if (!additive && (!proof || !/^[a-f0-9]{64}$/.test(proof.expectedTypeToken ?? ''))) throw Error('Personal type revision required');
	if ((!additive || proof !== undefined) && !/^[-\w]{8,80}$/.test(proof?.requestId ?? '')) throw Error('Invalid personal type request');
	const request = {
		requestId: 'native-type-' + (proof?.requestId ?? crypto.randomUUID()),
		ops,
		type: 'type_ops',
		...(!additive ? { expectedTypeToken: proof.expectedTypeToken } : {}),
	};
	for (let attempt = 0; attempt < 5; attempt++) {
		const result = await writePersonalTypes(db, principal, scope, request, additive);
		if (result.status === 'stale' && additive) continue;
		if (result.status !== 'applied') throw Error('Personal event type conflict');
		return {
			...(await legacyPersonalSettings(db, principal, scope, 'event-types')),
			saved: true,
			archived: result.archived,
			types: result.types,
		};
	}
	throw Error('Personal event type conflict');
}
