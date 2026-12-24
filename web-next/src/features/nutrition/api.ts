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
	manual?: boolean;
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
	boneInEdiblePercent?: number | null;
	cocktail?: { volumeML: number; alcoholGrams: number; source: string } | null;
	id: string;
	name: string;
	brand: string;
	family: string;
	unit: string;
	token: string;
	defaultQuantity: number | null;
	notDeclared: boolean;
	per100: Record<string, number>;
	macro: { calories: number | null; protein: number | null; carbohydrate: number | null; fat: number | null; fibre: number | null };
	aliases: string[];
	note: string;
	basis: 'g' | 'ml';
	app: Record<string, unknown>;
}
export interface Foods {
	foods: Food[];
	more: boolean;
	clientScope: string;
}
type ManualValues = { name: string; protein: number; carbohydrate: number; fat: number; fibre: number | null; calories: number | null };
export type DiaryCommand = { requestId: string } & (
	| (ManualValues & { type: 'create_manual'; day: string; time: string })
	| (ManualValues & { type: 'edit_manual'; id: string; expectedToken: string })
	| { type: 'create'; foodId: string; foodToken: string; quantity: number; day: string; time: string; servingMode?: 'bone' }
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
		v.foods.every(
			(f) =>
				strings(f, ['id', 'name', 'brand', 'family', 'unit', 'token', 'note']) &&
				record(f.per100) &&
				Object.values(f.per100).every((v) => typeof v === 'number' && Number.isFinite(v)) &&
				record(f.macro) &&
				Object.values(f.macro).every(numberOrNull) &&
				Array.isArray(f.aliases) &&
				f.aliases.every((a: unknown) => typeof a === 'string') &&
				record(f.app) &&
				['g', 'ml'].includes(String(f.basis)),
		)
	);
}
const isReceipt = (v: unknown): v is Receipt => record(v) && ['applied', 'stale', 'conflict'].includes(String(v.status));
export const mutateDiary = (c: DiaryCommand, scope: string) => postJSON('/api/v2/nutrition/day', c, isReceipt, scope);
export const unitLabel = (unit: string | null, quantity: number | null) =>
	unit === 'boneGram'
		? 'g con osso'
		: unit === 'cocktailServing'
			? quantity === 1
				? 'bicchiere'
				: 'bicchieri'
			: unit === 'gram'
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
export { formatAmount, todayRome } from '../../core/format';
