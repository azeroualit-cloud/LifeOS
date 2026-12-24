import { requireSinglePrincipal, scopeQuery } from '../../common/legacy-scope.mjs';
import { decodeFood } from '../domain/food.mjs';
export const foodSelect = 'SELECT f.*,a.app AS extra FROM web_foods f LEFT JOIN web_foods_app a ON a.id=f.id';
export async function searchFoods(db, principal, scope, q, family = null) {
	if (typeof q !== 'string' || q.length > 120 || (family !== null && family !== 'supplement')) throw Error('Invalid food query');
	const term = q.trim();
	const [owners, result] = await db.batch([
		db.prepare(scopeQuery),
		db
			.prepare(
				foodSelect +
					' WHERE (? IS NULL OR f.family=?) AND (instr(lower(f.name),lower(?))>0 OR instr(lower(f.brand),lower(?))>0 OR instr(lower(f.aliases),lower(?))>0) ORDER BY f.name COLLATE NOCASE,f.id LIMIT 51',
			)
			.bind(family, family, term, term, term),
	]);
	requireSinglePrincipal(scope, owners.results, principal);
	return {
		foods: await Promise.all(result.results.slice(0, 50).map((row) => decodeFood(row, principal))),
		more: result.results.length > 50,
	};
}
