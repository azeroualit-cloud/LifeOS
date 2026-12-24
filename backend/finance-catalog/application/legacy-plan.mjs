import { allowedCategoryKinds } from '../../finance-ledger/domain/movement-kind.mjs';
import { validateCatalog } from '../domain/catalog.mjs';
import { planReconciliation } from './reconciliation.mjs';
const norm = (value) => value.normalize('NFC').trim().toLowerCase();
const valid = (value) => typeof value === 'string' && value.trim().length > 0;
async function id(prefix, value) {
	const bytes = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(value));
	return prefix + '-' + Array.from(new Uint8Array(bytes), (b) => b.toString(16).padStart(2, '0')).join('');
}
// Do not infer identity from normalized (rather than exact historical) labels.
// A different group in the two products is an issue, not permission to move history.
export async function planLegacyCatalog(source, decisions = {}) {
	const { picker, groups: legacyGroups, mappings, rules, rows } = source;
	if (!Array.isArray(picker?.groups) || !Array.isArray(picker?.income) || !Array.isArray(mappings) || !Array.isArray(rules))
		throw Error('Invalid legacy snapshot');
	const issues = [],
		groups = new Map(),
		items = new Map(),
		groupNames = new Map();
	function addGroup(name) {
		if (!valid(name)) throw Error('Invalid legacy group');
		const canonical = norm(name);
		if (groupNames.has(canonical) && groupNames.get(canonical) !== name) throw Error('Ambiguous group names');
		groupNames.set(canonical, name);
		if (!groups.has(name)) groups.set(name, { name, archived: false, sortOrder: groups.size + 1 });
	}
	function addItem(name, group, kind, archived) {
		if (!valid(name)) throw Error('Invalid legacy category name');
		addGroup(group);
		if (items.has(name)) throw Error('Ambiguous duplicated picker category: ' + name);
		items.set(name, { name, group, kind, archived, sortOrder: items.size + 1, aliases: [], legacyKeys: [name] });
	}
	for (const group of picker.groups) {
		if (!Array.isArray(group.items)) throw Error('Invalid legacy picker group');
		addGroup(group.name);
		for (const name of group.items) addItem(name, group.name, 'expense', false);
	}
	for (const name of picker.income) addItem(name, 'Entrate', 'income', false);
	for (const group of legacyGroups) addGroup(group.name);
	for (const mapping of mappings) {
		const { key, group } = mapping;
		if (!valid(key) || !valid(group)) {
			issues.push({ type: 'orphan_mapping', key });
			continue;
		}
		const item = items.get(key);
		if (!item) {
			addItem(key, group, 'expense', true);
			continue;
		}
		if (item.group !== group) {
			const decision = Object.hasOwn(decisions.groupByKey ?? {}, key) ? decisions.groupByKey[key] : undefined;
			if (!decision) {
				issues.push({ type: 'group_conflict', key, pickerGroup: item.group, reportGroup: group });
				continue;
			}
			if (![item.group, group].includes(decision)) throw Error('Invalid explicit group decision');
			item.group = decision;
		}
	}
	// Explicit historical-only records: never infer a new active category from
	// a missing legacy key. Retain the exact old label and stable archived ID.
	const historicalKeys = decisions.historicalKeys ?? [];
	if (!Array.isArray(historicalKeys)) throw Error('Invalid historical category decisions');
	for (const item of historicalKeys) {
		if (
			!item ||
			!valid(item.key) ||
			!valid(item.group) ||
			!['expense', 'income', 'transfer', 'other'].includes(item.kind) ||
			items.has(item.key) ||
			(!rows.some((r) => r.rawKey === item.key && (r.detailKey === null || r.detailKey === item.key)) &&
				!(source.planKeys ?? []).includes(item.key))
		)
			throw Error('Invalid historical category decision');
		addItem(item.key, item.group, item.kind, true);
	}
	// Structural categories are explicit migration decisions, not guesses from
	// expense labels. They allow transfer/income/other identities when the
	// historical spending report used the same generic label for every type.
	const structural = decisions.structuralByType ?? {};
	if (!structural || typeof structural !== 'object' || Array.isArray(structural)) throw Error('Invalid structural category decisions');
	for (const [type, choice] of Object.entries(structural)) {
		if (
			!rows.some((r) => r.type === type) ||
			!choice ||
			!valid(choice.name) ||
			!valid(choice.group) ||
			!allowedCategoryKinds(type, 1).includes(choice.kind) ||
			type === 'Spesa' ||
			type === 'Rimborso'
		)
			throw Error('Invalid structural category decision');
		const existing = items.get(choice.name);
		if (existing) {
			if (existing.kind !== choice.kind || existing.group !== choice.group) throw Error('Structural category identity conflict');
		} else addItem(choice.name, choice.group, choice.kind, false);
	}
	const groupList = [];
	for (const group of groups.values()) groupList.push({ ...group, id: await id('g', group.name) });
	const groupIds = new Map(groupList.map((g) => [g.name, g.id])),
		categories = [];
	for (const { group, ...item } of items.values()) categories.push({ ...item, id: await id('c', item.name), groupId: groupIds.get(group) });
	const catalog = { version: 2, revision: 1, groups: groupList, categories };
	validateCatalog({ ...catalog, version: 1 });
	const byName = new Map(categories.map((c) => [c.name, c])),
		plannedRules = [];
	for (const rule of rules) {
		const target = byName.get(rule.targetKey);
		if (!target) {
			issues.push({ type: 'unknown_rule_target', id: rule.id, key: rule.targetKey });
			continue;
		}
		const disabled = (decisions.disableRules ?? []).includes(rule.id);
		if (target.archived && !disabled) issues.push({ type: 'inactive_rule_target', id: rule.id, key: rule.targetKey });
		if (!valid(rule.pattern) || !Number.isSafeInteger(rule.priority)) throw Error('Invalid legacy rule');
		plannedRules.push({
			id: rule.id,
			categoryId: target.id,
			pattern: rule.pattern,
			priority: rule.priority,
			enabled: !disabled && !target.archived,
		});
	}
	const fallbackByType = Object.fromEntries(Object.entries(structural).map(([type, choice]) => [type, byName.get(choice.name).id]));
	const reconciliation = planReconciliation(catalog, rows, fallbackByType);
	if (!reconciliation.coverage.complete) issues.push({ type: 'unknown_history', count: reconciliation.unresolved.length });
	return { catalog, rules: plannedRules, reconciliation, issues, ready: issues.length === 0 };
}
