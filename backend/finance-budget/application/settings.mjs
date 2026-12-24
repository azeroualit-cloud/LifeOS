import { requireSinglePrincipal, scopeQuery } from '../../common/legacy-scope.mjs';
import { sha256 } from '../../common/hash.mjs';
import { romeDay } from '../../common/civil-date.mjs';
const month = (v) => typeof v === 'string' && /^20\d\d-(0[1-9]|1[0-2])$/.test(v);
const receipt = (db, principal, id) =>
	db.prepare('SELECT fingerprint,result FROM finance_budget_settings_receipts_v2 WHERE account_id=? AND request_id=?').bind(principal, id);
const replay = (row, signature) => (row.fingerprint === signature ? JSON.parse(row.result) : { status: 'conflict' });
export async function readBudgetSettings(db, principal, scope) {
	const [owner, profile, base, changes, cats, roles, utilities] = await db.batch([
		db.prepare(scopeQuery),
		db.prepare('SELECT revision,source_complete FROM finance_budget_profile_v2 WHERE account_id=?').bind(principal),
		db.prepare('SELECT category_id,estimate_cents FROM finance_budget_fixed_v2 WHERE account_id=? ORDER BY category_id').bind(principal),
		db
			.prepare(
				'SELECT category_id,from_month,estimate_cents FROM finance_budget_fixed_changes_v2 WHERE account_id=? ORDER BY category_id,from_month',
			)
			.bind(principal),
		db
			.prepare("SELECT id,name,archived FROM finance_categories_v2 WHERE account_id=? AND kind='expense' ORDER BY sort_order,id")
			.bind(principal),
		db.prepare("SELECT category_id,role FROM finance_budget_roles_v2 WHERE account_id=? AND role IN ('utility','fuel')").bind(principal),
		db.prepare('SELECT category_id,base_cents,changes_json FROM finance_budget_utility_v2 WHERE account_id=?').bind(principal),
	]);
	requireSinglePrincipal(scope, owner.results, principal);
	if (profile.results.length !== 1) throw Error('Budget profile unavailable');
	const now = romeDay().slice(0, 7),
		byBase = new Map(base.results.map((r) => [r.category_id, r.estimate_cents]));
	const utility = new Set(roles.results.filter((r) => r.role === 'utility').map((r) => r.category_id));
	const fuel = new Set(roles.results.filter((r) => r.role === 'fuel').map((r) => r.category_id));
	const utilityConfig = new Map(utilities.results.map((r) => [r.category_id, r]));
	return {
		profileRevision: profile.results[0].revision,
		catalogRevision: owner.results[0].revision,
		currentMonth: now,
		profileVerified: !!profile.results[0].source_complete,
		categories: cats.results.map((c) => {
			const history = changes.results.filter((r) => r.category_id === c.id).map((r) => ({ month: r.from_month, cents: r.estimate_cents }));
			const legacy = utilityConfig.get(c.id);
			const combined = [...(legacy ? JSON.parse(legacy.changes_json) : []), ...history]
				.filter((x) => x.month <= now)
				.sort((a, b) => a.month.localeCompare(b.month));
			const current = combined.at(-1);
			return {
				id: c.id,
				name: c.name,
				archived: !!c.archived,
				utility: utility.has(c.id),
				editable: !fuel.has(c.id) && (!c.archived || byBase.has(c.id) || history.length > 0 || !!legacy),
				retireOnly: !!c.archived,
				baseCents: byBase.get(c.id) ?? null,
				currentCents: current?.cents ?? legacy?.base_cents ?? byBase.get(c.id) ?? null,
				changes: history,
			};
		}),
	};
}
export async function writeBudgetSetting(db, principal, scope, input) {
	if (
		!input ||
		!/^[-\w]{8,80}$/.test(input.requestId ?? '') ||
		!Number.isSafeInteger(input.expectedRevision) ||
		!Number.isSafeInteger(input.catalogRevision) ||
		typeof input.categoryId !== 'string' ||
		!month(input.fromMonth) ||
		!Number.isSafeInteger(input.estimateCents) ||
		input.estimateCents < 0 ||
		input.estimateCents > 100000
	)
		throw Error('Invalid budget setting');
	const { requestId, expectedRevision, catalogRevision, categoryId, fromMonth, estimateCents } = input;
	const signature = await sha256(JSON.stringify([requestId, expectedRevision, catalogRevision, categoryId, fromMonth, estimateCents]));
	const [owners, previous] = await db.batch([db.prepare(scopeQuery), receipt(db, principal, requestId)]);
	requireSinglePrincipal(scope, owners.results, principal);
	if (previous.results[0]) return replay(previous.results[0], signature);
	if (fromMonth < romeDay().slice(0, 7)) throw Error('Invalid budget setting');
	const result = { status: 'applied', profileRevision: expectedRevision + 1 },
		gate = crypto.randomUUID();
	const claimed = 'EXISTS(SELECT 1 FROM finance_budget_settings_receipts_v2 WHERE account_id=? AND request_id=? AND gate=?)';
	const tuple = [principal, requestId, gate];
	await db.batch([
		db
			.prepare(
				"INSERT OR IGNORE INTO finance_budget_settings_receipts_v2(account_id,request_id,fingerprint,result,gate) SELECT ?,?,?,?,? WHERE (SELECT COUNT(*) FROM finance_catalog_revision)=1 AND EXISTS(SELECT 1 FROM finance_catalog_revision WHERE account_id=? AND revision=?) AND EXISTS(SELECT 1 FROM finance_budget_profile_v2 WHERE account_id=? AND revision=?) AND EXISTS(SELECT 1 FROM finance_categories_v2 cat WHERE cat.account_id=? AND cat.id=? AND cat.kind='expense' AND (cat.archived=0 OR (?=0 AND (EXISTS(SELECT 1 FROM finance_budget_fixed_v2 f WHERE f.account_id=cat.account_id AND f.category_id=cat.id) OR EXISTS(SELECT 1 FROM finance_budget_fixed_changes_v2 f WHERE f.account_id=cat.account_id AND f.category_id=cat.id) OR EXISTS(SELECT 1 FROM finance_budget_utility_v2 f WHERE f.account_id=cat.account_id AND f.category_id=cat.id))))) AND NOT EXISTS(SELECT 1 FROM finance_budget_roles_v2 WHERE account_id=? AND category_id=? AND role='fuel')",
			)
			.bind(
				principal,
				requestId,
				signature,
				JSON.stringify(result),
				gate,
				principal,
				catalogRevision,
				principal,
				expectedRevision,
				principal,
				categoryId,
				estimateCents,
				principal,
				categoryId,
			),
		db
			.prepare(
				'INSERT INTO finance_budget_fixed_changes_v2(account_id,category_id,from_month,estimate_cents) SELECT ?,?,?,? WHERE ' +
					claimed +
					' ON CONFLICT(account_id,category_id,from_month) DO UPDATE SET estimate_cents=excluded.estimate_cents',
			)
			.bind(principal, categoryId, fromMonth, estimateCents, ...tuple),
		db
			.prepare('UPDATE finance_budget_profile_v2 SET revision=revision+1 WHERE account_id=? AND revision=? AND ' + claimed)
			.bind(principal, expectedRevision, ...tuple),
	]);
	const stored = await receipt(db, principal, requestId).first();
	return stored ? replay(stored, signature) : { status: 'stale' };
}
