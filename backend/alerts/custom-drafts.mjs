import { readVersionedSetting, compareAndSetSetting, settingEqual } from '../common/versioned-setting.mjs';
import { readCatalog } from '../finance-catalog/infrastructure/read.mjs';
import { isActiveExpenseCategory } from '../finance-catalog/domain/catalog.mjs';
import { variables, comparisons, parseNumber } from './rule-draft.mjs';
export const draftKey = 'alerts-rule-drafts-v1';
const opts = { catalogBound: true };
const invalid = () => {
	throw Error('Invalid custom rule');
};
const record = (v) => !!v && typeof v === 'object' && !Array.isArray(v);
function validate(rule, catalog, forWrite) {
	if (
		!record(rule) ||
		typeof rule.id !== 'string' ||
		!/^[A-Za-z0-9_.:-]{1,120}$/.test(rule.id) ||
		typeof rule.name !== 'string' ||
		!rule.name.trim() ||
		rule.name.length > 160 ||
		!['all', 'any'].includes(rule.operator) ||
		!Array.isArray(rule.conditions) ||
		!rule.conditions.length ||
		rule.conditions.length > 3
	)
		invalid();
	if (forWrite && Object.keys(rule).some((k) => !['id', 'name', 'operator', 'conditions'].includes(k))) invalid();
	const conditions = rule.conditions.map((c) => {
		if (
			!record(c) ||
			!Object.hasOwn(variables, c.variable) ||
			!Object.hasOwn(comparisons, c.comparison) ||
			!variables[c.variable].periods.includes(c.period) ||
			parseNumber(c.threshold, c.variable) == null
		)
			invalid();
		if (Object.keys(c).some((k) => !['variable', 'period', 'category', 'comparison', 'threshold'].includes(k))) invalid();
		const next = {
			variable: c.variable,
			period: c.period,
			comparison: c.comparison,
			threshold: String(parseNumber(c.threshold, c.variable) / 100),
		};
		if (variables[c.variable].category) {
			if (typeof c.category !== 'string' || !c.category || c.category.length > 100) invalid();
			if (forWrite && !catalog.categories.some((x) => x.id === c.category && isActiveExpenseCategory(x, catalog.groups))) invalid();
			return { ...next, category: c.category };
		}
		return next;
	});
	return { ...rule, name: rule.name.trim(), conditions };
}
export async function draftState(db, principal, scope) {
	const old = await readVersionedSetting(db, principal, scope, draftKey, opts);
	const catalog = await readCatalog(db, principal);
	if (!catalog || catalog.revision !== old.catalogRevision) throw Error('Draft catalog changed');
	const raw = old.raw === null ? { version: 1, rules: [] } : old.doc;
	if (raw.version !== 1 || !Array.isArray(raw.rules) || raw.rules.length > 100) throw Error('Invalid custom rule document');
	const rules = raw.rules.map((r) => validate(r, catalog, false));
	if (new Set(rules.map((r) => r.id)).size !== rules.length) throw Error('Invalid custom rule document');
	return { ...old, doc: { ...raw, rules }, catalog };
}
export async function readDrafts(db, principal, scope) {
	const s = await draftState(db, principal, scope);
	return { rules: s.doc.rules, token: s.token, catalog: s.catalog, notificationWrites: false };
}
export async function writeDrafts(db, principal, scope, input) {
	if (typeof input?.expectedToken !== 'string' || !record(input.command)) invalid();
	const old = await draftState(db, principal, scope);
	const c = input.command;
	let rules;
	if (c.type === 'upsert') {
		const r = validate(c.rule, old.catalog, true);
		const existing = old.doc.rules.find((x) => x.id === r.id);
		rules = existing ? old.doc.rules.map((x) => (x.id === r.id ? { ...existing, ...r } : x)) : [...old.doc.rules, r];
	} else if (c.type === 'delete' && typeof c.id === 'string') rules = old.doc.rules.filter((x) => x.id !== c.id);
	else invalid();
	if (rules.length > 100) invalid();
	const doc = { ...old.doc, rules };
	if (settingEqual(doc, old.doc)) return { status: 'applied', notificationWrites: false };
	if (input.expectedToken !== old.token) return { status: 'stale', notificationWrites: false };
	const modified = Math.max(Date.now(), Math.floor(old.modified) + 1);
	return (await compareAndSetSetting(db, principal, old, doc, modified, opts))
		? { status: 'applied', notificationWrites: false }
		: { status: 'stale', notificationWrites: false };
}
