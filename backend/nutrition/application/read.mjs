import { diaryToken } from '../domain/diary-token.mjs';
import { healthSummary, healthTypes } from '../domain/health.mjs';
import { civilDay } from '../../common/civil-date.mjs';
import { requireSinglePrincipal, scopeQuery } from '../../common/legacy-scope.mjs';
import { decodeDiary, decodeGoals, macroSummary } from '../domain/diary.mjs';
import { nutrientSummary } from '../domain/nutrients.mjs';
export async function readNutritionDay(db, principal, scope, rawDay) {
	const day = civilDay(rawDay);
	const [owners, rows, settings, health] = await db.batch([
		db.prepare(scopeQuery),
		db.prepare('SELECT * FROM web_food_diary WHERE deleted=0 AND day=? ORDER BY at,id LIMIT 5001').bind(day),
		db.prepare("SELECT key,doc,modified FROM web_settings WHERE key IN ('nutrition-targets','nutrition-goals')"),
		db
			.prepare(
				'SELECT type,unit,value,sync_id,sync_version FROM web_health_samples WHERE day=? AND type IN (' +
					healthTypes.map(() => '?').join(',') +
					') LIMIT 20001',
			)
			.bind(day, ...healthTypes),
	]);
	requireSinglePrincipal(scope, owners.results, principal);
	if (rows.results.length > 5000 || health.results.length > 20000) throw Error('Diary capacity');
	const entries = decodeDiary(rows.results, day),
		{ targets, goals } = decodeGoals(settings.results);
	return {
		day,
		entries: await Promise.all(entries.map(async (e, i) => ({ ...e, token: await diaryToken(rows.results[i]) }))),
		macros: macroSummary(entries, targets, goals),
		nutrients: nutrientSummary(entries, goals.micro),
		health: healthSummary(health.results),
	};
}
