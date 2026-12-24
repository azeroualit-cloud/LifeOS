import { requireSinglePrincipal, scopeQuery } from '../../common/legacy-scope.mjs';
import { sha256 } from '../../common/hash.mjs';
import { decodeDiary } from '../domain/diary.mjs';
import { diaryFields, diaryToken } from '../domain/diary-token.mjs';
import { rescaleDiary } from '../domain/rescale.mjs';
const uuid = /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i;
const receipt = (db) => db.prepare('SELECT fingerprint,result FROM web_diary_v2_receipts WHERE request_id=?');
export async function changeDiary(db, principal, scope, input) {
	if (
		!uuid.test(input?.requestId ?? '') ||
		!uuid.test(input?.id ?? '') ||
		!['rescale', 'delete'].includes(input.type) ||
		typeof input.expectedToken !== 'string' ||
		!/^[a-f0-9]{64}$/.test(input.expectedToken)
	)
		throw Error('Invalid diary command');
	const requestId = input.requestId.toUpperCase(),
		id = input.id,
		signature = await sha256(
			JSON.stringify([input.type, requestId, id.toUpperCase(), input.expectedToken, input.type === 'rescale' ? input.quantity : null]),
		);
	const [owners, prior, rows] = await db.batch([
		db.prepare(scopeQuery),
		receipt(db).bind(requestId),
		db.prepare('SELECT * FROM web_food_diary WHERE id=? COLLATE NOCASE LIMIT 2').bind(id),
	]);
	requireSinglePrincipal(scope, owners.results, principal);
	const previous = prior.results[0];
	if (previous) return previous.fingerprint === signature ? JSON.parse(previous.result) : { status: 'conflict' };
	const old = rows.results[0];
	if (rows.results.length !== 1 || old.deleted !== 0 || (await diaryToken(old)) !== input.expectedToken) return { status: 'stale' };
	const entry = decodeDiary([old], old.day)[0],
		next = input.type === 'rescale' ? rescaleDiary(old, entry, input.quantity) : { ...old, deleted: 1 },
		modified = Math.max(Date.now(), old.modified + 1),
		result = { status: 'applied', id: old.id },
		gate = crypto.randomUUID();
	const check =
		'(SELECT COUNT(*) FROM finance_catalog_revision)=1 AND EXISTS(SELECT 1 FROM finance_catalog_revision WHERE account_id=?) AND (SELECT COUNT(*) FROM web_food_diary WHERE id=? COLLATE NOCASE)=1 AND EXISTS(SELECT 1 FROM web_food_diary WHERE ' +
		diaryFields.map((k) => k + ' IS ?').join(' AND ') +
		')';
	const steps = [
		db
			.prepare('INSERT OR IGNORE INTO web_diary_v2_receipts(request_id,fingerprint,result,gate) SELECT ?,?,?,? WHERE ' + check)
			.bind(requestId, signature, JSON.stringify(result), gate, principal, old.id, ...diaryFields.map((k) => old[k] ?? null)),
		db
			.prepare(
				'UPDATE web_food_diary SET grams=?,ml=?,kcal=?,protein=?,carbs=?,fat=?,fibre=?,modified=?,revision=revision+1,deleted=?,app=? WHERE id=? AND EXISTS(SELECT 1 FROM web_diary_v2_receipts WHERE request_id=? AND gate=?)',
			)
			.bind(
				next.grams,
				next.ml,
				next.kcal,
				next.protein,
				next.carbs,
				next.fat,
				next.fibre,
				modified,
				next.deleted,
				next.app,
				old.id,
				requestId,
				gate,
			),
	];
	await db.batch(steps);
	const stored = await receipt(db).bind(requestId).first();
	return stored ? (stored.fingerprint === signature ? JSON.parse(stored.result) : { status: 'conflict' }) : { status: 'stale' };
}
