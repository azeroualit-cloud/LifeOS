import { scopeQuery, requireSinglePrincipal } from '../common/legacy-scope.mjs';
import { personalDocument, personalToken, typeToken } from './write.mjs';
export async function legacyPersonalSettings(db, principal, scope, key) {
	if (!['private-log', 'event-types'].includes(key)) throw Error('Invalid personal setting');
	const [owners, rows] = await db.batch([
		db.prepare(scopeQuery),
		db.prepare("SELECT key,doc,modified FROM web_settings WHERE key IN ('private-log','event-types')"),
	]);
	requireSinglePrincipal(scope, owners.results, principal);
	const source = rows.results.find((r) => r.key === 'private-log'),
		types = rows.results.find((r) => r.key === 'event-types');
	if (key === 'private-log')
		return {
			key,
			doc: personalDocument(source),
			modified: source?.modified ?? 0,
			token: await personalToken(source, principal),
			revisioned: true,
		};
	const doc = types ? JSON.parse(types.doc) : {};
	if (!doc || typeof doc !== 'object' || Array.isArray(doc)) throw Error('Invalid personal types');
	return { key, doc, modified: types?.modified ?? 0, token: await typeToken(source, types, principal), revisioned: true };
}
