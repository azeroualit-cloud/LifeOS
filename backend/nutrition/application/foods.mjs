import { requireSinglePrincipal, scopeQuery } from '../../common/legacy-scope.mjs';
import { decodeFood } from '../domain/food.mjs';
export const foodSelect = 'SELECT f.*,a.app AS extra FROM web_foods f LEFT JOIN web_foods_app a ON a.id=f.id';
export async function searchFoods(db, principal, scope, q) {
	if (typeof q !== 'string' || q.length > 120) throw Error('Invalid food query');
	const term = q.trim();
	const [owners, result] = await db.batch([
		db.prepare(scopeQuery),
		db
			.prepare(
				foodSelect +
					' WHERE instr(lower(f.name),lower(?))>0 OR instr(lower(f.brand),lower(?))>0 OR instr(lower(f.aliases),lower(?))>0 ORDER BY f.name COLLATE NOCASE,f.id LIMIT 51',
			)
			.bind(term, term, term),
	]);
	requireSinglePrincipal(scope, owners.results, principal);
	return { foods: await Promise.all(result.results.slice(0, 50).map(decodeFood)), more: result.results.length > 50 };
}
