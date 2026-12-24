import { civilDay, record, nonnegative, nonnegativeInt, nullableAmount } from '../../core/dto';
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
// Wire identifiers promised by NutritionDay v2. Values, goals and calculations
// are authoritative on the backend, not duplicated in the client.
const nutrientKeysV2 = new Set([
	'vitaminC',
	'zinc',
	'vitaminA',
	'vitaminD',
	'vitaminE',
	'vitaminK',
	'vitaminK1',
	'vitaminK2',
	'vitaminB1',
	'vitaminB2',
	'vitaminB3',
	'vitaminB5',
	'vitaminB6',
	'folate',
	'vitaminB12',
	'calcium',
	'chloride',
	'copper',
	'iron',
	'iodine',
	'magnesium',
	'manganese',
	'phosphorus',
	'potassium',
	'selenium',
	'sodium',
	'ala',
	'epaDha',
	'epa',
	'dha',
]);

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
const numberOrNull = nullableAmount;
const strings = (v: unknown, keys: string[]) => record(v) && keys.every((k) => typeof v[k] === 'string');
export function isNutritionDay(v: unknown): v is NutritionDay {
	if (
		!record(v) ||
		!civilDay(v.day) ||
		typeof v.clientScope !== 'string' ||
		!Array.isArray(v.entries) ||
		!Array.isArray(v.nutrients) ||
		!record(v.macros) ||
		!record(v.health)
	)
		return false;
	const macros = v.macros,
		health = v.health,
		entries = v.entries;
	const ids = new Set<string>(),
		keys = new Set<string>();
	const validUnits = ['gram', 'millilitre', 'capsule', 'tablet', 'legacyServing', 'boneGram', 'cocktailServing'];

	return (
		entries.every(
			(e) =>
				strings(e, ['id', 'token', 'name', 'at', 'day', 'kind']) &&
				!ids.has(e.id.toLowerCase()) &&
				!!ids.add(e.id.toLowerCase()) &&
				e.day === v.day &&
				Number.isFinite(Date.parse(e.at)) &&
				['food', 'supplement'].includes(e.kind) &&
				numberOrNull(e.quantity) &&
				(e.unit === null || validUnits.includes(e.unit)) &&
				(e.kind !== 'supplement' || (e.quantity !== null && e.quantity > 0 && e.unit !== null)) &&
				[e.calories, e.protein, e.carbohydrate, e.fat].every(nonnegative) &&
				numberOrNull(e.fibre) &&
				(e.manual === undefined || typeof e.manual === 'boolean') &&
				record(e.app),
		) &&
		v.nutrients.length === nutrientKeysV2.size &&
		v.nutrients.every(
			(n) =>
				strings(n, ['key', 'name', 'unit']) &&
				nutrientKeysV2.has(n.key) &&
				!keys.has(n.key) &&
				!!keys.add(n.key) &&
				['mg', 'µg'].includes(n.unit) &&
				numberOrNull(n.amount) &&
				(n.percent === null || nonnegativeInt(n.percent)) &&
				nonnegative(n.goal) &&
				n.goal > 0 &&
				typeof n.partial === 'boolean' &&
				typeof n.estimated === 'boolean' &&
				nonnegativeInt(n.observedEntries) &&
				n.observedEntries <= entries.length &&
				(n.amount === null) === (n.percent === null),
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
				numberOrNull(h.observedTotal) &&
				typeof h.uncertain === 'boolean'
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
				['calories', 'protein', 'carbohydrate', 'fat', 'fibre'].every((k) => numberOrNull(f.macro[k])) &&
				numberOrNull(f.defaultQuantity) &&
				typeof f.notDeclared === 'boolean' &&
				(f.boneInEdiblePercent === undefined ||
					f.boneInEdiblePercent === null ||
					(nonnegative(f.boneInEdiblePercent) && f.boneInEdiblePercent <= 100)) &&
				(f.cocktail === undefined ||
					f.cocktail === null ||
					(record(f.cocktail) &&
						nonnegative(f.cocktail.volumeML) &&
						nonnegative(f.cocktail.alcoholGrams) &&
						typeof f.cocktail.source === 'string')) &&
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
