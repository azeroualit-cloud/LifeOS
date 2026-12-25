// Pure catalog invariants imported from tested prototype 815156f.
const validText = (value) => typeof value === 'string' && value.trim().length > 0;
const normalized = (value) => value.normalize('NFC').trim().toLowerCase();
const textArray = (value) => Array.isArray(value) && value.every(validText);

function claim(map, key, id, label) {
	const owner = map.get(key);
	if (owner !== undefined && owner !== id) throw new Error(`Ambiguous ${label}: ${key}`);
	map.set(key, id);
}

// Validate entire metadata snapshot; never derive it from a legacy document
// containing ambiguous category names or silently repair older data.
export function validateCatalog(catalog) {
	if (catalog?.version !== 1 || !Array.isArray(catalog.groups) || !Array.isArray(catalog.categories)) {
		throw new Error('Unsupported category metadata');
	}
	const groups = new Set();
	for (const group of catalog.groups) {
		if (!validText(group?.id) || !validText(group.name) || groups.has(group.id)) throw new Error('Invalid group ID/name');
		groups.add(group.id);
	}
	const categories = new Map(),
		future = new Map(),
		historical = new Map(),
		reserved = new Map();
	for (const category of catalog.categories) {
		if (!validText(category?.id) || categories.has(category.id)) throw new Error('Invalid or duplicate category ID');
		if (!validText(category.name) || !groups.has(category.groupId) || !textArray(category.aliases) || !textArray(category.legacyKeys)) {
			throw new Error('Invalid category metadata');
		}
		if (category.archived !== undefined && typeof category.archived !== 'boolean') throw new Error('Invalid archive state');
		categories.set(category.id, category);
		for (const key of category.legacyKeys) claim(historical, key, category.id, 'legacy key');
		for (const key of [category.name, ...category.aliases]) {
			claim(future, normalized(key), category.id, 'future name or alias');
			claim(reserved, normalized(key), category.id, 'reserved name');
		}
		for (const key of category.legacyKeys) claim(reserved, normalized(key), category.id, 'legacy name');
	}
	for (const category of categories.values()) {
		if (category.redirectTo === undefined) continue;
		const target = categories.get(category.redirectTo);
		if (!category.archived || !target || target.archived || target.id === category.id) throw new Error('Invalid archive redirect');
	}
	return { categories, future };
}

function change(catalog, id, operation) {
	const { categories } = validateCatalog(catalog);
	const current = categories.get(id);
	if (!current || current.archived) throw new Error('Unknown or archived category');
	const candidate = { ...catalog, categories: catalog.categories.map((entry) => (entry.id === id ? operation(entry) : entry)) };
	validateCatalog(candidate);
	return candidate;
}

export function renameCategory(catalog, id, name, { aliasPreviousName = false } = {}) {
	return change(catalog, id, (entry) => ({ ...entry, name, aliases: aliasPreviousName ? [...entry.aliases, entry.name] : entry.aliases }));
}

export function moveCategory(catalog, id, groupId) {
	return change(catalog, id, (entry) => ({ ...entry, groupId }));
}

export function archiveCategory(catalog, id, redirectTo) {
	return change(catalog, id, (entry) => ({ ...entry, archived: true, redirectTo }));
}

// Only a prospective suggestion, not an instruction to rewrite a movement.
// A category ID is an identity; not an alias for a historical ledger key.
export function suggestCategory(catalog, input) {
	const { categories, future } = validateCatalog(catalog);
	if (!validText(input)) return null;
	let category = categories.get(future.get(normalized(input)));
	if (category?.archived) category = categories.get(category.redirectTo);
	if (!category) return null;
	return { id: category.id, name: category.name, groupId: category.groupId };
}

// Never consult present-day metadata for legacy display or report grouping.
export function historicalCategory(movement) {
	return movement?.category;
}

// An active expense target may be used for new decisions; historical report
// classification deliberately does not exclude archived category IDs.
export function isActiveExpenseCategory(category, groups) {
	return category?.kind === 'expense' && !category.archived && groups.some((g) => g.id === category.groupId && !g.archived);
}
