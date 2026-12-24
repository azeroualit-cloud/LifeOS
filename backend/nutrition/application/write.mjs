import { requireSinglePrincipal, scopeQuery } from '../../common/legacy-scope.mjs';
import { sha256 } from '../../common/hash.mjs';
import { romeInstant } from '../domain/rome-time.mjs';
import { decodeFood, foodFields, portion } from '../domain/food.mjs';
import { foodSelect } from './foods.mjs';
const uuid = /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i;
const receipt = (db) => db.prepare('SELECT fingerprint,result FROM web_diary_v2_receipts WHERE request_id=?');
export async function writeDiary(db, principal, scope, input) {
	if (
		!input ||
		input.type !== 'create' ||
		!uuid.test(input.requestId ?? '') ||
		typeof input.foodId !== 'string' ||
		typeof input.foodToken !== 'string' ||
		!Number.isFinite(input.quantity) ||
		(input.servingMode != null && !['standard', 'bone'].includes(input.servingMode))
	)
		throw Error('Invalid diary command');
	const id = input.requestId.toUpperCase(),
		at = romeInstant(input.day, input.time),
		signature = await sha256(
			JSON.stringify([
				input.type,
				id,
				input.foodId,
				input.foodToken,
				input.quantity,
				at,
				...(input.servingMode === 'bone' ? ['bone'] : []),
			]),
		);
	const [owners, prior, foods] = await db.batch([
		db.prepare(scopeQuery),
		receipt(db).bind(id),
		db.prepare(foodSelect + ' WHERE f.id=?').bind(input.foodId),
	]);
	requireSinglePrincipal(scope, owners.results, principal);
	const previous = prior.results[0];
	if (previous) return previous.fingerprint === signature ? JSON.parse(previous.result) : { status: 'conflict' };
	const row = foods.results[0];
	if (!row) return { status: 'stale' };
	const food = await decodeFood(row, principal);
	if (food.token !== input.foodToken) return { status: 'stale' };
	const value = portion(row, food, input.quantity, id, at, Date.now(), input.servingMode ?? 'standard'),
		result = { status: 'applied', id },
		gate = crypto.randomUUID();
	const check =
		'(SELECT COUNT(*) FROM finance_catalog_revision)=1 AND EXISTS(SELECT 1 FROM finance_catalog_revision WHERE account_id=?) AND NOT EXISTS(SELECT 1 FROM web_food_diary WHERE id=? COLLATE NOCASE) AND EXISTS(SELECT 1 FROM web_foods WHERE ' +
		foodFields.map((k) => k + ' IS ?').join(' AND ') +
		') AND ' +
		(row.extra === null
			? 'NOT EXISTS(SELECT 1 FROM web_foods_app WHERE id=?)'
			: 'EXISTS(SELECT 1 FROM web_foods_app WHERE id=? AND app IS ?)');
	const checkArgs = [principal, id, ...foodFields.map((k) => row[k] ?? null), row.id, ...(row.extra === null ? [] : [row.extra])];
	const steps = [
		db
			.prepare('INSERT OR IGNORE INTO web_diary_v2_receipts(request_id,fingerprint,result,gate) SELECT ?,?,?,? WHERE ' + check)
			.bind(id, signature, JSON.stringify(result), gate, ...checkArgs),
		db
			.prepare(
				'INSERT INTO web_food_diary(id,day,at,name,grams,ml,kcal,protein,carbs,fat,fibre,revision,modified,deleted,app) SELECT ?,?,?,?,?,?,?,?,?,?,?,?,?,0,? WHERE EXISTS(SELECT 1 FROM web_diary_v2_receipts WHERE request_id=? AND gate=?)',
			)
			.bind(
				id,
				input.day,
				value.at,
				value.name,
				value.grams,
				value.ml,
				value.kcal,
				value.protein,
				value.carbs,
				value.fat,
				value.fibre,
				value.revision,
				value.modified,
				value.app,
				id,
				gate,
			),
	];
	await db.batch(steps);
	const stored = await receipt(db).bind(id).first();
	return stored ? (stored.fingerprint === signature ? JSON.parse(stored.result) : { status: 'conflict' }) : { status: 'stale' };
}
