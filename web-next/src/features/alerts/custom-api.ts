import { postJSON } from '../../core/transport';
export interface DraftCondition {
	variable: string;
	period: string;
	category?: string;
	comparison: string;
	threshold: string;
}
export interface DraftRule {
	id: string;
	name: string;
	operator: 'all' | 'any';
	conditions: DraftCondition[];
}
export interface DraftState {
	rules: DraftRule[];
	token: string;
	clientScope: string;
	catalog: { categories: { id: string; name: string; kind: string; archived: boolean }[] };
	notificationWrites: false;
}
const rec = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v);
export const isDrafts = (v: unknown): v is DraftState =>
	rec(v) &&
	typeof v.token === 'string' &&
	typeof v.clientScope === 'string' &&
	v.notificationWrites === false &&
	rec(v.catalog) &&
	Array.isArray(v.catalog.categories) &&
	Array.isArray(v.rules) &&
	v.rules.every(
		(r) =>
			rec(r) &&
			typeof r.id === 'string' &&
			typeof r.name === 'string' &&
			['all', 'any'].includes(String(r.operator)) &&
			Array.isArray(r.conditions) &&
			r.conditions.every(
				(c) =>
					rec(c) &&
					['expense', 'budget', 'magnesium', 'potassium', 'protein'].includes(String(c.variable)) &&
					typeof c.period === 'string' &&
					typeof c.comparison === 'string' &&
					typeof c.threshold === 'string',
			),
	);
export type DraftCommand = { type: 'upsert'; rule: DraftRule } | { type: 'delete'; id: string };
export type Observation = {
	result: 'match' | 'no-match' | 'unknown' | 'invalid';
	status: 'applied';
	day: string;
	observations: { value: number | null; label: string; reason: string | null }[];
	notificationWrites: false;
};
export const endpoint = '/api/v2/alerts/drafts';
const receipt = (v: unknown): v is { status: string; notificationWrites: false } =>
	rec(v) && ['applied', 'stale'].includes(String(v.status)) && v.notificationWrites === false;
export const mutateDraft = (token: string, command: DraftCommand, scope: string) =>
	postJSON(endpoint, { expectedToken: token, command }, receipt, scope);
const isEvaluation = (v: unknown): v is Observation | { status: 'stale'; notificationWrites: false } =>
	rec(v) &&
	v.notificationWrites === false &&
	(v.status === 'stale' ||
		(v.status === 'applied' &&
			['match', 'no-match', 'unknown', 'invalid'].includes(String(v.result)) &&
			typeof v.day === 'string' &&
			Array.isArray(v.observations) &&
			v.observations.every(
				(o) =>
					rec(o) &&
					typeof o.label === 'string' &&
					(o.reason === null || typeof o.reason === 'string') &&
					(o.value === null || (typeof o.value === 'number' && Number.isFinite(o.value))),
			)));
export const evaluateSaved = (token: string, id: string, day: string, scope: string) =>
	postJSON('/api/v2/alerts/evaluate', { expectedToken: token, id, day }, isEvaluation, scope);
