import { postJSON } from '../../core/transport';
export interface Rule {
	id: string;
	name?: string;
	title?: string;
	type?: string;
	enabled?: boolean;
	time?: string;
	days?: number[];
	delivery?: string;
	params?: Record<string, unknown>;
}
export interface AlertCategory {
	id: string;
	name: string;
	kind: string;
	archived: boolean;
}
export interface Settings {
	rules: Rule[];
	weekly: { enabled?: boolean };
	token: string;
	clientScope: string;
	catalog: { categories: AlertCategory[] };
	configured: boolean;
	notificationWrites: false;
}
const record = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v);
export const isSettings = (v: unknown): v is Settings =>
	record(v) &&
	typeof v.token === 'string' &&
	typeof v.clientScope === 'string' &&
	Array.isArray(v.rules) &&
	v.rules.every((r) => record(r) && typeof r.id === 'string') &&
	record(v.weekly) &&
	record(v.catalog) &&
	Array.isArray(v.catalog.categories) &&
	v.catalog.categories.every(
		(c) =>
			record(c) && typeof c.id === 'string' && typeof c.name === 'string' && typeof c.kind === 'string' && typeof c.archived === 'boolean',
	) &&
	v.notificationWrites === false;
export type Command =
	| { type: 'upsert'; rule: Rule }
	| { type: 'toggle'; id: string; enabled: boolean }
	| { type: 'delete'; id: string }
	| { type: 'weekly'; enabled: boolean };
export const endpoint = '/api/v2/alerts/settings';
const receipt = (v: unknown): v is { status: string; notificationWrites: false } =>
	record(v) && ['applied', 'stale'].includes(String(v.status)) && v.notificationWrites === false;
export const mutateAlerts = (token: string, command: Command, scope: string) =>
	postJSON(endpoint, { expectedToken: token, command }, receipt, scope);
type Field = { key: string; label: string; initial: string | number; choices?: [string, string][]; number?: boolean };
const n = (key: string, label: string, initial: number): Field => ({ key, label, initial, number: true });
const t = (key: string, label: string, initial = ''): Field => ({ key, label, initial });
const frequencies: [string, string][] = [
	['0', 'Una a settimana in tutto'],
	['1', 'Una al mese per voce'],
	['2', 'Una al mese in tutto'],
];
const frequency: Field = { key: 'frequency', label: 'Frequenza', initial: 1, choices: frequencies, number: true };
export const types: Record<string, { label: string; timed: boolean; fields: Field[] }> = {
	budgetBelow: { label: 'Budget sotto una soglia', timed: true, fields: [n('amount', 'Soglia euro', 50)] },
	categoryOver: { label: 'Soglia mensile categoria', timed: true, fields: [n('amount', 'Soglia euro', 150)] },
	dailyBudget: { label: 'Quanto spendere oggi', timed: true, fields: [] },
	paceAbove: { label: 'Tendenza di spesa ultimi 3 mesi', timed: false, fields: [n('percent', 'Oltre la norma (%)', 10), frequency] },
	recurringOver: {
		label: 'Ricorrenti sopra la stima',
		timed: false,
		fields: [n('percent', 'Oltre la norma (%)', 25), n('euro', 'Differenza euro', 15), frequency],
	},
	nutritionBelow: {
		label: 'Nutrizione sotto obiettivo',
		timed: true,
		fields: [
			{
				key: 'nutrient',
				label: 'Nutriente',
				initial: 'protein',
				choices: [
					['protein', 'Proteine'],
					['kcal', 'Calorie'],
					['fibre', 'Fibre'],
				],
			},
			n('percent', 'Soglia percentuale', 70),
		],
	},
	micronutrientBelow: {
		label: 'Micronutrienti bassi',
		timed: true,
		fields: [n('percent', 'Soglia percentuale', 50), n('days', 'Giorni di fila', 5)],
	},
	shiftTomorrow: { label: 'Turno di domani', timed: true, fields: [] },
	eventTomorrow: { label: 'Impegni di domani', timed: true, fields: [] },
	prayerTimes: { label: 'Orari della preghiera', timed: false, fields: [n('before', 'Minuti prima', 10)] },
	custom: { label: 'Promemoria', timed: true, fields: [t('title', 'Titolo promemoria', 'Promemoria'), t('body', 'Testo promemoria')] },
	systemHealth: { label: 'Problemi del sito e dei dati', timed: false, fields: [] },
};
export const ruleName = (r: Rule) => r.name ?? r.title ?? r.type ?? 'Regola';
export const known = (r: Rule) => typeof r.type === 'string' && Object.hasOwn(types, r.type);
export function defaultParams(type: string): Record<string, unknown> {
	return {
		...Object.fromEntries((types[type]?.fields ?? []).map((f) => [f.key, f.initial])),
		...(type === 'prayerTimes' ? { prayers: ['fajr', 'dhuhr', 'asr', 'maghrib', 'isha'] } : {}),
	};
}
