// Legacy IPA consumes names. This is a read projection, never a second writer.
export function legacyPicker(snapshot) {
	const entries = new Map();
	const income = [];
	for (const category of snapshot.categories) {
		if (category.archived) continue;
		if (category.kind === 'income') income.push(category.name);
		if (category.kind === 'expense') {
			const list = entries.get(category.groupId) ?? [];
			list.push(category.name);
			entries.set(category.groupId, list);
		}
	}
	const groups = snapshot.groups
		.filter((group) => !group.archived && entries.has(group.id))
		.map((group) => ({ name: group.name, items: entries.get(group.id) }));
	return { groups, income };
}
