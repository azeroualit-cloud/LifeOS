import { getJSON, postJSON } from '../../core/transport';
import { isFoods, type Food } from './api';
export type StackItem = { foodID: string; name: string; quantity: number };
export type Stack = { id: string; name: string; items: StackItem[] };
export type StackState = { stacks: Stack[]; token: string; clientScope: string; modified: number };
const record = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v);
const positive = (v: unknown) => typeof v === 'number' && Number.isFinite(v) && v > 0;
export const isStacks = (v: unknown): v is StackState =>
	record(v) &&
	typeof v.token === 'string' &&
	typeof v.clientScope === 'string' &&
	typeof v.modified === 'number' &&
	Array.isArray(v.stacks) &&
	v.stacks.every(
		(s) =>
			record(s) &&
			typeof s.id === 'string' &&
			typeof s.name === 'string' &&
			Array.isArray(s.items) &&
			s.items.every((i) => record(i) && typeof i.foodID === 'string' && typeof i.name === 'string' && positive(i.quantity)),
	);
export type StackCommand = { requestId: string; expectedToken: string } & (
	{ type: 'config'; stacks: Stack[] } | { type: 'record'; stackId: string; foodTokens: Record<string, string>; day: string; time: string }
);
const isReceipt = (v: unknown): v is { status: string } => record(v) && ['applied', 'stale', 'conflict'].includes(String(v.status));
export const endpoint = '/api/v2/nutrition/stacks';
export function mutateStack(command: StackCommand, scope: string) {
	return postJSON(endpoint + (command.type === 'record' ? '/record' : ''), command, isReceipt, scope);
}
const isDetail = (v: unknown): v is { food: Food | null; clientScope: string } =>
	record(v) &&
	typeof v.clientScope === 'string' &&
	(v.food === null || isFoods({ foods: [v.food], more: false, clientScope: v.clientScope }));
export async function resolveStackFoods(stack: Stack, scope: string) {
	const resolved = await Promise.all(
		stack.items.map(async (item) => {
			const r = await getJSON('/api/v2/nutrition/foods?' + new URLSearchParams({ id: item.foodID }), isDetail);
			if (r.clientScope !== scope || !r.food || r.food.family !== 'supplement' || r.food.id !== item.foodID)
				throw Error('Integratore non disponibile: ' + item.name);
			return [item.foodID, r.food.token] as const;
		}),
	);
	return Object.fromEntries(resolved);
}
