import { requireSinglePrincipal, scopeQuery } from '../../common/legacy-scope.mjs';
import { sha256 } from '../../common/hash.mjs';
import { romeInstant } from '../domain/rome-time.mjs';
import { diaryFields, diaryToken } from '../domain/diary-token.mjs';
import { decodeDiary } from '../domain/diary.mjs';
const uuid = /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i;
const number = (v, max, nullable = false) => {
	if (v === null && nullable) return null;
	if (typeof v !== 'number' || !Number.isFinite(v) || v < 0 || v > max) throw Error('Invalid diary manual macros');
	return Math.round(v * 1000) / 1000;
};
const values = (input) => {
	if (typeof input.name !== 'string' || input.name.length > 160) throw Error('Invalid diary name');
	const protein = number(input.protein, 10000),
		carbs = number(input.carbohydrate, 10000),
		fat = number(input.fat, 10000),
		fibre = number(input.fibre, 10000, true),
		label = number(input.calories, 100000, true),
		kcal = label ?? Math.round((protein * 4 + carbs * 4 + fat * 9) * 1000) / 1000;
	if (kcal > 100000) throw Error('Invalid diary derived energy');
	return { name: input.name.trim(), protein, carbs, fat, fibre, label, kcal };
};
const receipt = (db, id) => db.prepare('SELECT fingerprint,result FROM web_diary_v2_receipts WHERE request_id=?').bind(id);
export async function writeManualDiary(db, principal, scope, input) {
	if (!input || !['create_manual', 'edit_manual'].includes(input.type) || !uuid.test(input.requestId ?? ''))
		throw Error('Invalid diary manual command');
	const create = input.type === 'create_manual',
		rid = input.requestId.toUpperCase(),
		id = create ? rid : input.id;
	if (!uuid.test(id ?? '') || (!create && typeof input.expectedToken !== 'string')) throw Error('Invalid diary manual identity');
	const v = values(input),
		at = create ? romeInstant(input.day, input.time) : null,
		fp = await sha256(JSON.stringify([input.type, id, input.expectedToken ?? null, v, at]));
	const [owner, prior, rows] = await db.batch([
		db.prepare(scopeQuery),
		receipt(db, rid),
		db.prepare('SELECT * FROM web_food_diary WHERE id=? COLLATE NOCASE LIMIT 2').bind(id),
	]);
	requireSinglePrincipal(scope, owner.results, principal);
	if (prior.results[0]) return prior.results[0].fingerprint === fp ? JSON.parse(prior.results[0].result) : { status: 'conflict' };
	const old = rows.results[0];
	if (create ? !!old : rows.results.length !== 1 || old.deleted !== 0 || (await diaryToken(old)) !== input.expectedToken)
		return { status: 'stale' };
	const entry = old ? decodeDiary([old], old.day)[0] : null;
	if (entry && (entry.quantity !== null || entry.kind !== 'food' || entry.app.foodID)) throw Error('Invalid diary manual identity');
	const app = entry
		? structuredClone(entry.app)
		: { id: id.toUpperCase(), date: Date.parse(at) / 1000 - 978307200, revision: 0, confirmed: false };
	app.foodName = v.name;
	app.protein = v.protein;
	app.carbohydrate = v.carbs;
	app.fat = v.fat;
	if (v.fibre === null) delete app.fibre;
	else app.fibre = v.fibre;
	if (v.label === null) delete app.labelCalories;
	else app.labelCalories = v.label;
	delete app.nutritionNotDeclared;
	delete app.macroEstimateSource;
	const result = { status: 'applied', id: old?.id ?? id },
		gate = crypto.randomUUID(),
		guard = 'EXISTS(SELECT 1 FROM web_diary_v2_receipts WHERE request_id=? AND gate=?)',
		modified = Math.max(Date.now(), (old?.modified ?? 0) + 1),
		identity = create
			? 'NOT EXISTS(SELECT 1 FROM web_food_diary WHERE id=? COLLATE NOCASE)'
			: '(SELECT COUNT(*) FROM web_food_diary WHERE id=? COLLATE NOCASE)=1 AND EXISTS(SELECT 1 FROM web_food_diary WHERE ' +
				diaryFields.map((k) => k + ' IS ?').join(' AND ') +
				')';
	const args = create ? [id] : [old.id, ...diaryFields.map((k) => old[k] ?? null)];
	const steps = [
		db
			.prepare(
				'INSERT OR IGNORE INTO web_diary_v2_receipts(request_id,fingerprint,result,gate) SELECT ?,?,?,? WHERE (SELECT COUNT(*) FROM finance_catalog_revision)=1 AND EXISTS(SELECT 1 FROM finance_catalog_revision WHERE account_id=?) AND ' +
					identity,
			)
			.bind(rid, fp, JSON.stringify(result), gate, principal, ...args),
	];
	const macro = [v.name, v.kcal, v.protein, v.carbs, v.fat, v.fibre];
	if (create)
		steps.push(
			db
				.prepare(
					'INSERT INTO web_food_diary(id,day,at,name,kcal,protein,carbs,fat,fibre,revision,modified,deleted,app) SELECT ?,?,?,?,?,?,?,?,?,0,?,0,? WHERE ' +
						guard,
				)
				.bind(id, input.day, at, ...macro, modified, JSON.stringify(app), rid, gate),
		);
	else
		steps.push(
			db
				.prepare(
					'UPDATE web_food_diary SET name=?,kcal=?,protein=?,carbs=?,fat=?,fibre=?,modified=?,revision=revision+1,app=? WHERE id=? AND ' +
						guard,
				)
				.bind(...macro, modified, JSON.stringify(app), old.id, rid, gate),
		);
	await db.batch(steps);
	const stored = await receipt(db, rid).first();
	return stored ? (stored.fingerprint === fp ? JSON.parse(stored.result) : { status: 'conflict' }) : { status: 'stale' };
}
