export interface Group {
	id: string;
	name: string;
	archived: boolean;
	sortOrder: number;
}
export interface Category {
	id: string;
	groupId: string;
	name: string;
	kind: 'expense' | 'income' | 'transfer' | 'other';
	archived: boolean;
	redirectTo?: string;
	sortOrder: number;
	aliases: string[];
	legacyKeys: string[];
}
export interface Catalog {
	version: 2;
	clientScope: string;
	revision: number;
	groups: Group[];
	categories: Category[];
}
export type Command =
	| { type: 'rename'; id: string; name: string; aliasPreviousName: boolean }
	| { type: 'move'; id: string; groupId: string }
	| { type: 'archive'; id: string; redirectTo?: string }
	| { type: 'create_category'; id: string; groupId: string; name: string; kind: Category['kind'] }
	| { type: 'create_group' | 'rename_group'; id: string; name: string }
	| { type: 'archive_group'; id: string };
export interface Mutation {
	requestId: string;
	expectedRevision: number;
	command: Command;
}
export type Receipt = { status: 'applied' | 'stale'; revision: number } | { status: 'request_conflict' | 'not_initialized' };
const obj = (x: unknown): x is Record<string, unknown> => x !== null && typeof x === 'object' && !Array.isArray(x);
const string = (x: unknown): x is string => typeof x === 'string' && x.length > 0;
const strings = (x: unknown): x is string[] => Array.isArray(x) && x.every(string);
const rev = (x: unknown): x is number => typeof x === 'number' && Number.isSafeInteger(x) && x >= 0;
export function isCatalog(x: unknown): x is Catalog {
	if (
		!obj(x) ||
		x.version !== 2 ||
		!string(x.clientScope) ||
		!/^[a-f0-9]{64}$/.test(x.clientScope) ||
		!rev(x.revision) ||
		!Array.isArray(x.groups) ||
		!Array.isArray(x.categories)
	)
		return false;
	const ids = new Set<string>();
	for (const g of x.groups) {
		if (!obj(g) || !string(g.id) || !string(g.name) || typeof g.archived !== 'boolean' || typeof g.sortOrder !== 'number' || ids.has(g.id))
			return false;
		ids.add(g.id);
	}
	const categories = new Set<string>();
	for (const c of x.categories) {
		if (
			!obj(c) ||
			!string(c.id) ||
			categories.has(c.id) ||
			!string(c.groupId) ||
			!ids.has(c.groupId) ||
			!string(c.name) ||
			!['expense', 'income', 'transfer', 'other'].includes(String(c.kind)) ||
			typeof c.archived !== 'boolean' ||
			typeof c.sortOrder !== 'number' ||
			!strings(c.aliases) ||
			!strings(c.legacyKeys) ||
			(c.redirectTo !== undefined && !string(c.redirectTo))
		)
			return false;
		categories.add(c.id);
	}
	return true;
}
export function isReceipt(x: unknown): x is Receipt {
	return (
		obj(x) &&
		(x.status === 'request_conflict' ||
			x.status === 'not_initialized' ||
			((x.status === 'applied' || x.status === 'stale') && rev(x.revision)))
	);
}
