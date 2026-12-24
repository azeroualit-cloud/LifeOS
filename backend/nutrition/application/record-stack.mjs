import { requireSinglePrincipal, scopeQuery } from '../../common/legacy-scope.mjs';
import { sha256 } from '../../common/hash.mjs';
import { romeInstant } from '../domain/rome-time.mjs';
import { decodeFood, foodFields, portion } from '../domain/food.mjs';
import { foodSelect } from './foods.mjs';
import { snapshot } from './stacks.mjs';
const uuid = /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i;
const digest = /^[a-f0-9]{64}$/;
const receipt = (db) => db.prepare('SELECT fingerprint,result FROM web_diary_v2_receipts WHERE request_id=?');
const replay = (stored, signature) => (stored.fingerprint === signature ? JSON.parse(stored.result) : { status: 'conflict' });
async function itemId(requestId, foodID) {
	const h = await sha256(JSON.stringify([requestId, foodID]));
	return [h.slice(0, 8), h.slice(8, 12), '4' + h.slice(13, 16), '8' + h.slice(17, 20), h.slice(20, 32)].join('-').toUpperCase();
}
export async function recordStack(db, principal, scope, input) {
	if (
		!uuid.test(input?.requestId ?? '') ||
		typeof input.stackId !== 'string' ||
		!digest.test(input.expectedToken ?? '') ||
		!input.foodTokens ||
		typeof input.foodTokens !== 'object' ||
		Array.isArray(input.foodTokens) ||
		Object.values(input.foodTokens).some((t) => !digest.test(t))
	)
		throw Error('Invalid stack record');
	const id = input.requestId.toUpperCase(),
		at = romeInstant(input.day, input.time);
	const orderedTokens = Object.entries(input.foodTokens).sort(([a], [b]) => a.localeCompare(b));
	const signature = await sha256(JSON.stringify(['record-stack', id, input.stackId, input.expectedToken, orderedTokens, at]));
	const [owners, prior] = await db.batch([db.prepare(scopeQuery), receipt(db).bind(id)]);
	requireSinglePrincipal(scope, owners.results, principal);
	if (prior.results[0]) return replay(prior.results[0], signature);
	const current = await snapshot(db, principal, scope);
	const stack = current.doc.stacks.find((s) => s.id === input.stackId);
	if (!stack || current.token !== input.expectedToken || stack.items.length !== orderedTokens.length) return { status: 'stale' };
	const rows = (
		await db
			.prepare(foodSelect + ' WHERE f.id IN (SELECT value FROM json_each(?))')
			.bind(JSON.stringify(stack.items.map((i) => i.foodID)))
			.all()
	).results;
	if (rows.length !== stack.items.length) return { status: 'stale' };
	const byId = new Map(rows.map((r) => [r.id, r]));
	const records = [];
	for (const item of stack.items) {
		const row = byId.get(item.foodID);
		const food = await decodeFood(row, principal);
		if (food.family !== 'supplement' || food.token !== input.foodTokens[item.foodID]) return { status: 'stale' };
		const child = await itemId(id, item.foodID);
		records.push({
			row: Object.fromEntries([...foodFields, 'extra'].map((k) => [k, row[k] ?? null])),
			value: portion(row, food, item.quantity, child, at, Date.now()),
		});
	}
	const result = { status: 'applied', ids: records.map((r) => r.value.id) },
		gate = crypto.randomUUID(),
		payload = JSON.stringify(records);
	const fieldMatches = foodFields.map((k) => 'f.' + k + " IS json_extract(j.value,'$.row." + k + "')").join(' AND ');
	const guard =
		"(SELECT COUNT(*) FROM finance_catalog_revision)=1 AND EXISTS(SELECT 1 FROM finance_catalog_revision WHERE account_id=?) AND EXISTS(SELECT 1 FROM web_settings WHERE key='supplement-stacks' AND doc=? AND modified=?) AND NOT EXISTS(SELECT 1 FROM json_each(?) j WHERE NOT EXISTS(SELECT 1 FROM web_foods f LEFT JOIN web_foods_app a ON a.id=f.id WHERE " +
		fieldMatches +
		" AND a.app IS json_extract(j.value,'$.row.extra')) OR EXISTS(SELECT 1 FROM web_food_diary WHERE id=json_extract(j.value,'$.value.id') COLLATE NOCASE))";
	const jsonFields = ['id', 'at', 'name', 'grams', 'ml', 'kcal', 'protein', 'carbs', 'fat', 'fibre', 'revision', 'modified', 'app'];
	const selections = jsonFields.map((k) => "json_extract(value,'$.value." + k + "')");
	const sql =
		'INSERT INTO web_food_diary(id,day,at,name,grams,ml,kcal,protein,carbs,fat,fibre,revision,modified,deleted,app) SELECT ' +
		[selections[0], '?', ...selections.slice(1, -1), '0', selections.at(-1)].join(',') +
		' FROM json_each(?) WHERE EXISTS(SELECT 1 FROM web_diary_v2_receipts WHERE request_id=? AND gate=?)';
	await db.batch([
		db
			.prepare('INSERT OR IGNORE INTO web_diary_v2_receipts(request_id,fingerprint,result,gate) SELECT ?,?,?,? WHERE ' + guard)
			.bind(id, signature, JSON.stringify(result), gate, principal, current.raw, current.modified, payload),
		db.prepare(sql).bind(input.day, payload, id, gate),
	]);
	const stored = await receipt(db).bind(id).first();
	return stored ? replay(stored, signature) : { status: 'stale' };
}
