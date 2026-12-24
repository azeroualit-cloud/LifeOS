import { postJSON } from '../../core/transport';
export interface Collection {
	token: string;
	id: string;
	name: string;
}
export interface BloomListItem {
	id: string;
	kind: string;
	title: string;
	url: string;
	preview: string;
	bodyLength: number;
	tags: string[];
	archived: boolean;
	trashedAt: number | null;
	modifiedAt: number;
}
export interface BloomItem extends BloomListItem {
	body: string;
	notes: string;
	files: { name: string; type?: string }[];
	doc: Record<string, unknown>;
	place: Record<string, unknown> | null;
	token: string;
}
export interface BloomList {
	items: BloomListItem[];
	collections: Collection[];
	nextOffset: number | null;
	clientScope: string;
}
export interface Detail {
	item: BloomItem;
	clientScope: string;
}
export type BloomCommand = { requestId: string } & (
	| { type: 'create'; title: string; body: string; notes: string; url: string; tags: string[] }
	| { type: 'edit'; id: string; expectedToken: string; title: string; body: string; notes: string; url: string; tags: string[] }
	| { type: 'trash' | 'restore' | 'archive' | 'unarchive'; id: string; expectedToken: string }
);
interface Receipt {
	status: 'applied' | 'stale' | 'conflict';
	id?: string;
}
const record = (x: unknown): x is Record<string, unknown> => !!x && typeof x === 'object' && !Array.isArray(x);
const fields = (x: unknown, keys: string[]) => record(x) && keys.every((k) => typeof x[k] === 'string');
export function isBloomList(x: unknown): x is BloomList {
	return (
		record(x) &&
		typeof x.clientScope === 'string' &&
		Array.isArray(x.items) &&
		x.items.every((i) => fields(i, ['id', 'title', 'preview', 'kind', 'url']) && Array.isArray(i.tags)) &&
		Array.isArray(x.collections) &&
		x.collections.every((c) => fields(c, ['id', 'name', 'token'])) &&
		(x.nextOffset === null || typeof x.nextOffset === 'number')
	);
}
export function isBloomDetail(x: unknown): x is Detail {
	return (
		record(x) &&
		typeof x.clientScope === 'string' &&
		record(x.item) &&
		fields(x.item, ['id', 'title', 'body', 'notes', 'url', 'token']) &&
		Array.isArray(x.item.tags) &&
		Array.isArray(x.item.files)
	);
}
const isReceipt = (x: unknown): x is Receipt => record(x) && ['applied', 'stale', 'conflict'].includes(String(x.status));
export const mutateBloom = (c: BloomCommand, scope: string) => postJSON('/api/v2/bloom/item', c, isReceipt, scope);

export type CollectionCommand = { requestId: string } & (
	| { type: 'create'; name: string }
	| { type: 'rename'; name: string; id: string; expectedToken: string }
	| { type: 'delete'; id: string; expectedToken: string }
);
export const mutateCollection = (c: CollectionCommand, scope: string) => postJSON('/api/v2/bloom/collection', c, isReceipt, scope);
