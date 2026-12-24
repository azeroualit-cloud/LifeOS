import { guardedImport, snapshotMatch } from '../../common/import-gate.mjs';
import { requireSinglePrincipal, scopeQuery } from '../../common/legacy-scope.mjs';
import { sha256 } from '../../common/hash.mjs';
import { foodFields, foodToken, decodeFood } from '../domain/food.mjs';
import { foodID, normalizeFood, stable, foodContentEqual } from '../domain/catalog.mjs';
import { foodSelect } from './foods.mjs';
const uuid = /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i;
const receipt = (db) => db.prepare('SELECT fingerprint,result FROM web_food_catalog_receipts WHERE request_id=?');
const watermarkSQL =
	'SELECT MAX(t) AS at FROM (SELECT MAX(updated_at) AS t FROM web_foods UNION ALL SELECT MAX(at) AS t FROM web_food_tombstones)';
const rowsFor = (db, id) => db.prepare(foodSelect + ' WHERE f.id=? COLLATE NOCASE').bind(id);
const deletedFor = (db, id) => db.prepare('SELECT id FROM web_food_tombstones WHERE id=? COLLATE NOCASE').bind(id);
export async function inspectFood(db, principal, scope, id) {
	if (!foodID(id)) throw Error('Invalid food identity');
	const [owners, rows, deleted] = await db.batch([db.prepare(scopeQuery), rowsFor(db, id), deletedFor(db, id)]);
	requireSinglePrincipal(scope, owners.results, principal);
	if (rows.results.length > 1 || (rows.results[0] && rows.results[0].id !== id) || deleted.results.length > 1)
		throw Error('Ambiguous food identity');
	return { row: rows.results[0] ?? null, deleted: deleted.results.length > 0 };
}
export async function foodDetail(db, principal, scope, id) {
	const { row } = await inspectFood(db, principal, scope, id);
	return { food: row ? await decodeFood(row, principal) : null };
}
async function stamp(db) {
	const at = (await db.prepare(watermarkSQL).first()).at;
	const t = at ? Date.parse(at) : 0;
	if (!Number.isFinite(t) || t > Date.now() + 86400000) throw Error('Invalid food watermark');
	return new Date(Math.max(Date.now(), t + 1)).toISOString();
}
const gateSQL = 'EXISTS(SELECT 1 FROM web_food_catalog_receipts WHERE request_id=? AND gate=?)';
const values = (row, stamp) => foodFields.map((k) => (k === 'updated_at' ? stamp : (row[k] ?? null)));
const unchanged = (row) => [
	'EXISTS(SELECT 1 FROM web_foods WHERE ' +
		foodFields.map((k) => k + ' IS ?').join(' AND ') +
		') AND ' +
		(row.extra === null
			? 'NOT EXISTS(SELECT 1 FROM web_foods_app WHERE id=?)'
			: 'EXISTS(SELECT 1 FROM web_foods_app WHERE id=? AND app IS ?)'),
	[...foodFields.map((k) => row[k] ?? null), row.id, ...(row.extra === null ? [] : [row.extra])],
];
export async function writeCatalogFood(db, principal, scope, input) {
	if (!input || !uuid.test(input.requestId ?? '') || !['create', 'edit', 'delete'].includes(input.type) || !foodID(input.id))
		throw Error('Invalid food command');
	const requestID = input.requestId.toUpperCase(),
		fingerprint = await sha256(stable(input));
	// The scope proof precedes receipt lookup, even for an exact retry.
	const { row, deleted } = await inspectFood(db, principal, scope, input.id);
	const prior = await receipt(db).bind(requestID).first();
	if (prior) return prior.fingerprint === fingerprint ? JSON.parse(prior.result) : { status: 'conflict' };
	if (input.type === 'create' ? row || deleted : !row || deleted || input.expectedToken !== (await foodToken(row, principal)))
		return { status: 'stale' };
	const next = input.type === 'delete' ? null : normalizeFood({ ...input.food, id: input.id }, row ? JSON.parse(row.extra ?? '{}') : {});
	const when = await stamp(db),
		gate = crypto.randomUUID(),
		result = { status: 'applied', id: input.id };
	const [check, args] = row
		? unchanged(row)
		: [
				'NOT EXISTS(SELECT 1 FROM web_foods WHERE id=? COLLATE NOCASE) AND NOT EXISTS(SELECT 1 FROM web_food_tombstones WHERE id=? COLLATE NOCASE)',
				[input.id, input.id],
			];
	const steps = [
		db
			.prepare(
				'INSERT OR IGNORE INTO web_food_catalog_receipts(request_id,fingerprint,result,gate) SELECT ?,?,?,? WHERE (SELECT COUNT(*) FROM finance_catalog_revision)=1 AND EXISTS(SELECT 1 FROM finance_catalog_revision WHERE account_id=?) AND ' +
					check +
					' AND COALESCE((' +
					watermarkSQL +
					"),'')<=?",
			)
			.bind(requestID, fingerprint, JSON.stringify(result), gate, principal, ...args, when),
	];
	if (next) {
		if (row)
			steps.push(
				db
					.prepare(
						'UPDATE web_foods SET ' +
							foodFields
								.slice(1)
								.map((k) => k + '=?')
								.join(',') +
							' WHERE id=? AND ' +
							gateSQL,
					)
					.bind(...values(next, when).slice(1), input.id, requestID, gate),
			);
		else
			steps.push(
				db
					.prepare(
						'INSERT INTO web_foods(' + foodFields.join(',') + ') SELECT ' + foodFields.map(() => '?').join(',') + ' WHERE ' + gateSQL,
					)
					.bind(...values(next, when), requestID, gate),
			);
		steps.push(
			db
				.prepare('INSERT INTO web_foods_app(id,app) SELECT ?,? WHERE ' + gateSQL + ' ON CONFLICT(id) DO UPDATE SET app=excluded.app')
				.bind(input.id, next.extra, requestID, gate),
		);
	} else {
		steps.push(
			db.prepare('DELETE FROM web_foods_app WHERE id=? AND ' + gateSQL).bind(input.id, requestID, gate),
			db.prepare('DELETE FROM web_foods WHERE id=? AND ' + gateSQL).bind(input.id, requestID, gate),
			db.prepare('UPDATE web_food_tombstones SET at=? WHERE id=? AND ' + gateSQL).bind(when, input.id, requestID, gate),
		);
	}
	await db.batch(steps);
	const stored = await receipt(db).bind(requestID).first();
	return stored ? (stored.fingerprint === fingerprint ? JSON.parse(stored.result) : { status: 'conflict' }) : { status: 'stale' };
}
export class FoodRevisionRequired extends Error {}
export async function legacyFoodSave(db, principal, scope, input, expectedToken) {
	const { row, deleted } = await inspectFood(db, principal, scope, input?.id);
	if (deleted) throw Error('Food deleted');
	const next = normalizeFood(input, row ? JSON.parse(row.extra ?? '{}') : {});
	if (row && foodContentEqual(row, next)) return { ...(await decodeFood(row, principal)), saved: true };
	if (row && expectedToken !== (await foodToken(row, principal))) throw new FoodRevisionRequired('Food edit needs current revision');
	const result = await writeCatalogFood(db, principal, scope, {
		requestId: crypto.randomUUID(),
		type: row ? 'edit' : 'create',
		id: input.id,
		food: input,
		expectedToken,
	});
	if (result.status !== 'applied') throw Error('Food write conflict');
	return { ...(await foodDetail(db, principal, scope, input.id)).food, saved: true };
}
export async function legacyFoodDelete(db, principal, scope, id, expectedToken) {
	const { row, deleted } = await inspectFood(db, principal, scope, id);
	if (deleted) return { ok: true };
	if (!row || expectedToken !== (await foodToken(row, principal))) throw new FoodRevisionRequired('Food delete needs current revision');
	const result = await writeCatalogFood(db, principal, scope, { requestId: crypto.randomUUID(), type: 'delete', id, expectedToken });
	if (result.status !== 'applied') throw Error('Food delete conflict');
	return { ok: true };
}
// Old import may provide an initial snapshot, never overwrite a newer catalog record.
export async function legacyFoodImport(db, principal, scope, list) {
	if (
		!Array.isArray(list) ||
		!list.length ||
		list.length > 200 ||
		new Set(list.map((f) => String(f?.id).toLowerCase())).size !== list.length
	)
		throw Error('Invalid food import');
	const pending = [],
		candidateIDs = list.map((entry) => entry?.id);
	if (candidateIDs.some((id) => !foodID(id))) throw Error('Invalid food identity');
	const groups = [];
	for (let i = 0; i < candidateIDs.length; i += 80) groups.push(candidateIDs.slice(i, i + 80));
	const batch = await db.batch([
		db.prepare(scopeQuery),
		...groups.flatMap((ids) => {
			const match = ' IN (' + ids.map(() => '?').join(',') + ') COLLATE NOCASE';
			return [
				db.prepare(foodSelect + ' WHERE f.id COLLATE NOCASE' + match).bind(...ids),
				db.prepare('SELECT id FROM web_food_tombstones WHERE id COLLATE NOCASE' + match).bind(...ids),
			];
		}),
	]);
	requireSinglePrincipal(scope, batch[0].results, principal);
	const found = new Map(),
		deletedIDs = new Set();
	for (let i = 1; i < batch.length; i += 2) {
		for (const row of batch[i].results) {
			const key = row.id.toLowerCase();
			if (found.has(key)) throw Error('Ambiguous food identity');
			found.set(key, row);
		}
		for (const row of batch[i + 1].results) deletedIDs.add(row.id.toLowerCase());
	}
	for (const entry of list) {
		const key = entry.id.toLowerCase(),
			row = found.get(key);
		if (deletedIDs.has(key) || (row && row.id !== entry.id)) throw Error('Food deleted or ambiguous');
		const next = normalizeFood(entry, row ? JSON.parse(row.extra ?? '{}') : {});
		if (row) {
			if (!foodContentEqual(row, next)) throw Error('Food import needs current revision');
		} else pending.push(next);
	}
	if (!pending.length) return { imported: list.length };
	const when = await stamp(db),
		check = snapshotMatch('web_foods f', 'f', foodFields, [...found.values()], {
			column: 'a.app',
			key: 'extra',
			join: 'LEFT JOIN web_foods_app a ON a.id=f.id',
		}),
		batchRows = JSON.stringify(pending.map((v) => ({ ...v, updated_at: when })));
	await guardedImport(db, principal, check.sql + ' AND COALESCE((' + watermarkSQL + "),'')<=?", [check.args, when], (guard, proof) => [
		db
			.prepare(
				'INSERT INTO web_foods(' +
					foodFields.join(',') +
					') SELECT ' +
					foodFields.map((k) => `json_extract(value,'$.${k}')`).join(',') +
					' FROM json_each(?) WHERE ' +
					guard,
			)
			.bind(batchRows, ...proof),
		db
			.prepare(
				"INSERT INTO web_foods_app(id,app) SELECT json_extract(value,'$.id'),json_extract(value,'$.extra') FROM json_each(?) WHERE " +
					guard,
			)
			.bind(batchRows, ...proof),
	]);

	return { imported: list.length };
}
