import { requireSinglePrincipal, scopeQuery } from '../../common/legacy-scope.mjs';
// Existing reviewed legacy rules are simple bounded regexes. Refuse repeated
// groups, backreferences, lookarounds and multiple unbounded wildcards rather
// than executing patterns that could monopolize a Worker.
function boundedRule(pattern) {
	if (
		typeof pattern !== 'string' ||
		!pattern.length ||
		pattern.length > 240 ||
		(pattern.match(/(?<!\\)[+*?{]/g) ?? []).length > 1 ||
		/(?<!\\)\{/.test(pattern) ||
		/\)[+*{]|\\[1-9]|\(\?[=!<]|(?:\.\*|\.\+).*(?:\.\*|\.\+)/.test(pattern)
	)
		return null;
	try {
		return new RegExp(pattern, 'i');
	} catch {
		return null;
	}
}
export async function suggestCategory(db, principal, scope, description) {
	if (typeof description !== 'string' || description.length > 120) throw Error('Invalid category suggestion');
	const text = description.trim();
	const [owners, rules] = await db.batch([
		db.prepare(scopeQuery),
		db
			.prepare(
				"SELECT r.id rule_id,r.pattern,r.priority,c.id,c.name,c.group_id FROM finance_category_rules_v2 r JOIN finance_categories_v2 c ON c.account_id=r.account_id AND c.id=r.category_id JOIN finance_category_groups_v2 g ON g.account_id=c.account_id AND g.id=c.group_id WHERE r.account_id=? AND r.enabled=1 AND c.archived=0 AND c.kind='expense' AND g.archived=0 ORDER BY r.priority,r.id LIMIT 201",
			)
			.bind(principal),
	]);
	requireSinglePrincipal(scope, owners.results, principal);
	if (rules.results.length > 200) throw Error('Too many categorization rules');
	let chosen = null;
	if (text.length >= 2) {
		for (const r of rules.results) {
			if (chosen && r.priority !== chosen.priority) break;
			const regex = boundedRule(r.pattern);
			if (!regex?.test(text)) continue;
			if (chosen && chosen.id !== r.id) {
				chosen = null;
				break;
			}
			chosen = r;
		}
	}
	return {
		revision: owners.results[0].revision,
		suggestion: chosen ? { id: chosen.id, name: chosen.name, groupId: chosen.group_id } : null,
	};
}
