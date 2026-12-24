import { postJSON } from '../../core/transport';
export type MacroKey = 'calories' | 'protein' | 'carbohydrate' | 'fat' | 'fibre';
export const macroLabels: Record<MacroKey, string> = {
	calories: 'Calorie',
	protein: 'Proteine',
	carbohydrate: 'Carboidrati',
	fat: 'Grassi',
	fibre: 'Fibre',
};
export const macroKeys = Object.keys(macroLabels) as MacroKey[];
export interface Metric {
	amount: number | null;
	goal: number | null;
	partial?: boolean;
}
export interface Nutrient extends Metric {
	key: string;
	name: string;
	unit: string;
	percent: number | null;
	partial: boolean;
	estimated: boolean;
	observedEntries: number;
}
export interface Health {
	mirrored: number | null;
	external: number | null;
	observedTotal: number | null;
	uncertain: boolean;
}
export interface DiaryEntry {
	id: string;
	token: string;
	name: string;
	at: string;
	day: string;
	kind: 'food' | 'supplement';
	quantity: number | null;
	unit: string | null;
	calories: number;
	protein: number;
	carbohydrate: number;
	fat: number;
	fibre: number | null;
	app: Record<string, unknown>;
}
export interface NutritionDay {
	day: string;
	entries: DiaryEntry[];
	macros: Record<MacroKey, Metric>;
	nutrients: Nutrient[];
	health: Record<MacroKey, Health>;
	clientScope: string;
}
export interface Food {
	id: string;
	name: string;
	brand: string;
	family: string;
	unit: string;
	token: string;
	defaultQuantity: number | null;
	notDeclared: boolean;
}
export interface Foods {
	foods: Food[];
	more: boolean;
	clientScope: string;
}
export type DiaryCommand = { requestId: string } & (
	| { type: 'create'; foodId: string; foodToken: string; quantity: number; day: string; time: string }
	| { type: 'rescale'; id: string; expectedToken: string; quantity: number }
	| { type: 'delete'; id: string; expectedToken: string }
);
interface Receipt {
	status: 'applied' | 'stale' | 'conflict';
	id?: string;
}
const record = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v);
const numberOrNull = (v: unknown) => v === null || (typeof v === 'number' && Number.isFinite(v));
const strings = (v: unknown, keys: string[]) => record(v) && keys.every((k) => typeof v[k] === 'string');
export function isNutritionDay(v: unknown): v is NutritionDay {
	if (
		!record(v) ||
		typeof v.day !== 'string' ||
		typeof v.clientScope !== 'string' ||
		!Array.isArray(v.entries) ||
		!Array.isArray(v.nutrients) ||
		!record(v.macros) ||
		!record(v.health)
	)
		return false;
	const macros = v.macros,
		health = v.health;
	return (
		v.entries.every((e) => strings(e, ['id', 'token', 'name', 'at', 'day', 'kind']) && numberOrNull(e.quantity) && record(e.app)) &&
		v.nutrients.length === 30 &&
		v.nutrients.every(
			(n) => strings(n, ['key', 'name', 'unit']) && numberOrNull(n.amount) && numberOrNull(n.percent) && typeof n.goal === 'number',
		) &&
		macroKeys.every((k) => {
			const m = macros[k],
				h = health[k];
			return (
				record(m) &&
				numberOrNull(m.amount) &&
				numberOrNull(m.goal) &&
				record(h) &&
				numberOrNull(h.mirrored) &&
				numberOrNull(h.external) &&
				numberOrNull(h.observedTotal)
			);
		})
	);
}
export function isFoods(v: unknown): v is Foods {
	return (
		record(v) &&
		typeof v.clientScope === 'string' &&
		typeof v.more === 'boolean' &&
		Array.isArray(v.foods) &&
		v.foods.every((f) => strings(f, ['id', 'name', 'brand', 'family', 'unit', 'token']))
	);
}
const isReceipt = (v: unknown): v is Receipt => record(v) && ['applied', 'stale', 'conflict'].includes(String(v.status));
export const mutateDiary = (c: DiaryCommand, scope: string) => postJSON('/api/v2/nutrition/day', c, isReceipt, scope);
export const formatAmount = (v: number | null) =>
	v === null ? '—' : new Intl.NumberFormat('it-IT', { maximumFractionDigits: v >= 100 ? 0 : v >= 10 ? 1 : 2 }).format(v);
export const unitLabel = (unit: string | null, quantity: number | null) =>
	unit === 'gram'
		? 'g'
		: unit === 'millilitre'
			? 'ml'
			: unit === 'capsule'
				? quantity === 1
					? 'capsula'
					: 'capsule'
				: unit === 'tablet'
					? quantity === 1
						? 'compressa'
						: 'compresse'
					: unit === 'legacyServing'
						? quantity === 1
							? 'dose precedente'
							: 'dosi precedenti'
						: '';
export function todayRome(now = new Date()) {
	const p = new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Rome', year: 'numeric', month: '2-digit', day: '2-digit' }).formatToParts(
		now,
	);
	return ['year', 'month', 'day'].map((k) => p.find((x) => x.type === k)?.value).join('-');
}
