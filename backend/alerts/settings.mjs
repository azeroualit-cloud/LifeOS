import { readVersionedSetting, compareAndSetSetting, settingEqual } from '../common/versioned-setting.mjs';
import { readCatalog } from '../finance-catalog/infrastructure/read.mjs';
import { migrateAlerts, projectRules, mergeRule, knownTypes, preventNewDuplicateThresholds } from './settings-domain.mjs';
const key = 'alerts',
	opts = { catalogBound: true };
async function state(db, principal, scope) {
	const old = await readVersionedSetting(db, principal, scope, key, opts);
	const catalog = await readCatalog(db, principal);
	if (!catalog || catalog.revision !== old.catalogRevision) throw Error('Alert catalog changed');
	const doc = migrateAlerts(old.doc);
	doc.rules = projectRules(doc.rules, catalog);
	return { ...old, doc, catalog };
}
const dto = (s) => ({ key, doc: s.raw === null ? {} : s.doc, modified: s.modified, token: s.token });
export async function readAlertSettings(db, principal, scope) {
	const s = await state(db, principal, scope);
	return {
		rules: s.doc.rules,
		weekly: s.doc.weekly ?? { enabled: false },
		token: s.token,
		configured: s.raw !== null,
		modified: s.modified,
		catalog: s.catalog,
		notificationWrites: false,
	};
}
export async function readLegacyAlerts(db, principal, scope) {
	return dto(await state(db, principal, scope));
}
function applyCommand(old, command) {
	if (!command || typeof command !== 'object') throw Error('Invalid alert rule');
	const rules = old.doc.rules;
	if (command.type === 'upsert') {
		const previous = rules.find((r) => r.id === command.rule?.id);
		if (previous && !knownTypes.includes(previous.type)) throw Error('Invalid alert rule');
		const next = mergeRule(previous, command.rule, old.catalog);
		return { ...old.doc, rules: previous ? rules.map((r) => (r.id === next.id ? next : r)) : [...rules, next] };
	}
	if (command.type === 'delete') {
		if (typeof command.id !== 'string') throw Error('Invalid alert rule');
		return { ...old.doc, rules: rules.filter((r) => r.id !== command.id) };
	}
	if (command.type === 'toggle') {
		const r = rules.find((r) => r.id === command.id);
		if (!r || !knownTypes.includes(r.type) || typeof command.enabled !== 'boolean') throw Error('Invalid alert rule');
		const next = command.enabled ? mergeRule(r, { ...r, enabled: true }, old.catalog) : { ...r, enabled: false };
		return { ...old.doc, rules: rules.map((x) => (x.id === next.id ? next : x)) };
	}
	if (command.type === 'weekly') {
		if (typeof command.enabled !== 'boolean') throw Error('Invalid alert rule');
		return { ...old.doc, weekly: { ...old.doc.weekly, enabled: command.enabled } };
	}
	throw Error('Invalid alert rule');
}
// Inbox is generated only by the server scheduler. When a rule changes or is disabled,
// remove its old message immediately; it must not be re-scheduled from a stale document.
function preserveInbox(before, after) {
	if (!Object.hasOwn(before, 'inbox')) {
		delete after.inbox;
		return;
	}
	const previous = before.inbox;
	if (!previous || !Array.isArray(previous.items)) {
		after.inbox = previous;
		return;
	}
	const oldById = new Map(before.rules.map((r) => [r.id, r]));
	const unchanged = new Set(after.rules.filter((r) => r.enabled === true && settingEqual(r, oldById.get(r.id))).map((r) => r.id));
	after.inbox = { ...previous, items: previous.items.filter((item) => item && unchanged.has(item.rule)) };
}
export async function writeAlertSettings(db, principal, scope, input) {
	if (typeof input?.expectedToken !== 'string') throw Error('Invalid alert rule');
	const old = await state(db, principal, scope);
	if (old.doc.version !== 2) throw Error('Unsupported alert document version');
	const doc = applyCommand(old, input.command);
	preserveInbox(old.doc, doc);
	preventNewDuplicateThresholds(old.doc.rules, doc.rules, old.catalog);
	if (settingEqual(doc, old.doc)) return { status: 'applied', modified: old.modified, notificationWrites: false };
	if (input.expectedToken !== old.token) return { status: 'stale', notificationWrites: false };
	if (doc.rules.length > 200) throw Error('Invalid alert rule');
	const modified = Math.max(Date.now(), Math.floor(old.modified) + 1);
	return (await compareAndSetSetting(db, principal, old, doc, modified, opts))
		? { status: 'applied', modified, notificationWrites: false }
		: { status: 'stale', notificationWrites: false };
}
export async function writeLegacyAlerts(db, principal, scope, input, modified, expected) {
	if (!Number.isFinite(modified) || modified <= 0 || !input || typeof input !== 'object' || Array.isArray(input))
		throw Error('Invalid alert rule');
	const old = await state(db, principal, scope),
		incoming = migrateAlerts(input);
	if (old.doc.version !== 2 || incoming.version !== 2) throw Error('Unsupported alert document version');
	const proposed = projectRules(incoming.rules, old.catalog);
	const byId = new Map(old.doc.rules.map((r) => [r.id, r]));
	const rules = proposed.map((r) => {
		const before = byId.get(r.id);
		if (before && settingEqual(before, r)) return before;
		if (before && !knownTypes.includes(before.type)) throw Error('Invalid alert rule');
		return mergeRule(before, r, old.catalog);
	});
	for (const r of old.doc.rules.filter((x) => !knownTypes.includes(x.type))) if (!rules.some((x) => x.id === r.id)) rules.push(r);
	if (rules.length > 200) throw Error('Invalid alert rule');
	const doc = { ...old.doc, ...incoming, rules };
	preventNewDuplicateThresholds(old.doc.rules, rules, old.catalog);
	// System checks are Worker-owned, never overwritten by a stale complete native document.
	if (Object.hasOwn(old.doc, 'system')) doc.system = old.doc.system;
	else delete doc.system;
	preserveInbox(old.doc, doc);
	if (settingEqual(old.doc, doc)) return { saved: true, ...dto(old) };
	if (expected === undefined) {
		if (old.raw !== null || modified <= old.modified || modified > Date.now() + 86400000) throw Error('Alert revision required');
	} else if (expected !== old.token) throw Error('Alert revision required');
	const stamp = expected === undefined ? modified : Math.max(Date.now(), Math.floor(old.modified) + 1);
	if (!(await compareAndSetSetting(db, principal, old, doc, stamp, opts))) throw Error('Alert revision conflict');
	return { saved: true, ...dto(await state(db, principal, scope)) };
}
