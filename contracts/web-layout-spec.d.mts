export type LayoutPage =
	| 'dashboard'
	| 'nutrition'
	| 'overview'
	| 'analysis'
	| 'stats'
	| 'activities'
	| 'bloom'
	| 'budget'
	| 'plans'
	| 'movements'
	| 'catalog'
	| 'alerts';
export type GridColumns = 'auto' | 1 | 2 | 3 | 4 | 5;
export type LayoutGroup = { columns: GridColumns; order: string[]; hidden: string[] };
export type WebLayout = { version: 1; density: 'comfortable' | 'compact'; groups: Record<string, LayoutGroup> };
export type LayoutSpecGroup = { label: string; maxColumns: number; items: { id: string; label: string; hideable?: false }[] };
export const layoutSpecs: Record<LayoutPage, Record<string, LayoutSpecGroup>>;
export function isLayoutPage(page: unknown): page is LayoutPage;
export function defaultWebLayout(page: LayoutPage): WebLayout;
export function isWebLayout(page: LayoutPage, layout: unknown): layout is WebLayout;
export function visibleLayoutItems(layout: WebLayout, group: string): string[];
export type NutritionPins = { version: 1; mode: 'auto' | 'pinned'; ids: string[] };
export const nutrientPinKeys: readonly string[];
export const nutritionPinsPage: 'nutrition-pins';
export const maxNutrientPins: 4;
export function defaultNutritionPins(): NutritionPins;
export function isNutritionPins(value: unknown): value is NutritionPins;
