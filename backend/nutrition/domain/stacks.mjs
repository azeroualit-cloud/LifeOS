const record = (v) => v && typeof v === 'object' && !Array.isArray(v);
const id = (v) => typeof v === 'string' && /^[A-Za-z0-9_.:-]{1,120}$/.test(v);
const name = (v) => typeof v === 'string' && v.trim().length > 0 && v.length <= 160;
const invalid = () => {
	throw Error('Invalid supplement stacks');
};
export function validateStacks(stacks) {
	if (!Array.isArray(stacks) || stacks.length > 100) invalid();
	const ids = new Set();
	for (const stack of stacks) {
		if (
			!record(stack) ||
			!id(stack.id) ||
			!name(stack.name) ||
			ids.has(stack.id) ||
			!Array.isArray(stack.items) ||
			!stack.items.length ||
			stack.items.length > 100
		)
			invalid();
		ids.add(stack.id);
		const foods = new Set();
		for (const item of stack.items) {
			if (
				!record(item) ||
				!id(item.foodID) ||
				!name(item.name) ||
				foods.has(item.foodID) ||
				typeof item.quantity !== 'number' ||
				!Number.isFinite(item.quantity) ||
				item.quantity <= 0 ||
				item.quantity > 10000
			)
				invalid();
			foods.add(item.foodID);
		}
	}
	return stacks;
}
export function normalizeStackDocument(doc) {
	if (!record(doc)) invalid();
	return { ...doc, stacks: validateStacks(doc.stacks ?? []) };
}
export function mergeStacks(old, input) {
	validateStacks(input);
	const oldStacks = new Map(old.stacks.map((s) => [s.id, s]));
	return input.map((next) => {
		const previous = oldStacks.get(next.id) ?? {};
		const oldItems = new Map((previous.items ?? []).map((i) => [i.foodID, i]));
		return { ...previous, ...next, items: next.items.map((item) => ({ ...oldItems.get(item.foodID), ...item })) };
	});
}
