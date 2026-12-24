import { requireSinglePrincipal, scopeQuery } from '../../common/legacy-scope.mjs';
import { sha256 } from '../../common/hash.mjs';
import { record, validateGoalDoc, validateTargetDoc, completeRule, matchesTarget, effectiveTargets } from '../domain/goals.mjs';
const GOALS = 'nutrition-goals',
	TARGETS = 'nutrition-targets';
export const nutritionSetting = (key) => key === GOALS || key === TARGETS;
const empty = (key) => ({ key, doc: {}, modified: 0, raw: null });
const parse = (r) => {
	const doc = JSON.parse(r.doc);
	if (!record(doc) || !Number.isFinite(r.modified) || r.modified < 0) throw Error('Invalid settings');
	return { ...r, raw: r.doc, doc };
};
async function snapshot(db, principal, scope) {
	const [owner, rows] = await db.batch([
		db.prepare(scopeQuery),
		db.prepare("SELECT key,doc,modified FROM web_settings WHERE key IN ('nutrition-goals','nutrition-targets')"),
	]);
	requireSinglePrincipal(scope, owner.results, principal);
	const out = { [GOALS]: empty(GOALS), [TARGETS]: empty(TARGETS) };
	for (const row of rows.results) out[row.key] = parse(row);
	validateGoalDoc(out[GOALS].doc);
	if (out[TARGETS].raw !== null) validateTargetDoc(out[TARGETS].doc);
	return out;
}
const token = (principal, r) => sha256(JSON.stringify([principal, r.key, r.raw, r.modified]));
const same = (a, b) => {
	if (Object.is(a, b)) return true;
	if (!record(a) || !record(b)) return false;
	return (
		Object.keys(a).length === Object.keys(b).length &&
		Object.keys(a).every((k) => Object.hasOwn(b, k) && (same(a[k], b[k]) || JSON.stringify(a[k]) === JSON.stringify(b[k])))
	);
};
const dto = async (principal, r, rule) => ({
	key: r.key,
	doc: r.doc,
	modified: r.modified,
	token: await token(principal, r),
	...(rule ? { ruleToken: await token(principal, rule) } : {}),
});
export async function readGoalSettings(db, principal, scope) {
	const s = await snapshot(db, principal, scope),
		g = s[GOALS],
		t = s[TARGETS];
	return { goals: g.doc, targets: effectiveTargets(g.doc, t.doc), token: await token(principal, g), modified: g.modified };
}
export async function readNutritionSetting(db, principal, scope, key) {
	const s = await snapshot(db, principal, scope);
	return dto(principal, s[key], key === TARGETS ? s[GOALS] : null);
}
// Check both snapshots inside the single D1 write, so an older target cannot follow a concurrent rule edit.
async function save(db, key, old, other, doc, modified) {
	const guard =
		'((? IS NULL AND NOT EXISTS(SELECT 1 FROM web_settings WHERE key=?)) OR EXISTS(SELECT 1 FROM web_settings WHERE key=? AND doc=? AND modified=?))';
	const result = await db
		.prepare(
			`INSERT INTO web_settings(key,doc,modified) SELECT ?,?,? WHERE ${guard} AND ${guard} ON CONFLICT(key) DO UPDATE SET doc=excluded.doc,modified=excluded.modified WHERE web_settings.doc=? AND web_settings.modified=?`,
		)
		.bind(
			key,
			JSON.stringify(doc),
			modified,
			old.raw,
			key,
			key,
			old.raw,
			old.modified,
			other.raw,
			other.key,
			other.key,
			other.raw,
			other.modified,
			old.raw,
			old.modified,
		)
		.run();
	return result.meta.changes === 1;
}
export async function writeGoalSettings(db, principal, scope, input) {
	if (!record(input) || typeof input.expectedToken !== 'string' || !record(input.goals)) throw Error('Invalid goals command');
	const s = await snapshot(db, principal, scope),
		old = s[GOALS];
	const next = validateGoalDoc({ ...old.doc, ...input.goals });
	if (!completeRule(next)) throw Error('Invalid goals command');
	if (same(old.doc, next)) return { status: 'applied', modified: old.modified };
	if (input.expectedToken !== (await token(principal, old))) return { status: 'stale' };
	const modified = Math.max(Date.now(), Math.floor(old.modified) + 1);
	return (await save(db, GOALS, old, s[TARGETS], next, modified)) ? { status: 'applied', modified } : { status: 'stale' };
}
export async function legacyNutritionSetting(db, principal, scope, key, doc, modified, expected, expectedRule) {
	if (!nutritionSetting(key) || typeof modified !== 'number' || !Number.isFinite(modified) || modified <= 0 || !record(doc))
		throw Error('Invalid nutrition settings');
	const s = await snapshot(db, principal, scope),
		old = s[key],
		other = s[key === GOALS ? TARGETS : GOALS];
	const next = key === GOALS ? validateGoalDoc({ ...old.doc, ...doc }) : validateTargetDoc(doc);
	const details = () => dto(principal, old, key === TARGETS ? other : null);
	// Derived observations belong to the exact goal rule, not just a later clock.
	if (key === TARGETS && !matchesTarget(other.doc, next)) throw Error('Invalid nutrition targets for current goals');
	if (expected !== undefined && expected !== (await token(principal, old))) throw Error('Nutrition revision conflict');
	if (key === TARGETS && expected !== undefined && expectedRule !== (await token(principal, other)))
		throw Error('Nutrition goal revision conflict');
	if (same(old.doc, next)) return { saved: true, ...(await details()) };
	if (expected === undefined) {
		if (modified <= old.modified) return { saved: false, ...(await details()) };
		if (old.raw !== null || modified > Date.now() + 86400000 || (key === TARGETS && modified < other.modified))
			throw Error('Nutrition revision required');
	}
	const stamp = expected === undefined ? modified : Math.max(Date.now(), Math.floor(old.modified) + 1, Math.floor(other.modified) + 1);
	const saved = await save(db, key, old, other, next, stamp),
		current = await snapshot(db, principal, scope);
	return { saved, ...(await dto(principal, current[key], key === TARGETS ? current[GOALS] : null)) };
}
