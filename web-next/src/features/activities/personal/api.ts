import { postJSON } from '../../../core/transport';
export interface PersonalSummary {
	month: string;
	days: { day: string; count: number }[];
}
export type PersonalValue = string | number | boolean | string[];
export interface PersonalEntry {
	id: string;
	day: string;
	type: string;
	time?: string;
	people?: string[];
	person?: string;
	note?: string;
	values?: Record<string, PersonalValue>;
}
export interface PersonalField {
	id: string;
	name: string;
	kind: string;
	options?: string[];
	unit?: string;
}
export interface PersonalType {
	color?: string;
	icon?: string;
	private?: boolean;
	brush?: boolean;
	id: string;
	name: string;
	people?: string;
	archived?: boolean;
	fields?: PersonalField[];
}
export interface PersonalDetail extends PersonalSummary {
	entries: PersonalEntry[];
	types: { types?: PersonalType[]; people?: { name: string; archived?: boolean }[] };
	clientScope: string;
	expectedToken: string;
	expectedTypeToken: string;
}
export type TypeOperation =
	| { op: 'upsertType'; type: PersonalType }
	| { op: 'removeType'; id: string }
	| { op: 'addPeople'; names: string[] }
	| { op: 'renamePerson'; from: string; to: string }
	| { op: 'archivePerson'; name: string; archived: boolean };
export type PersonalCommand =
	| ({ requestId: string; expectedToken: string; expectedTypeToken?: string } & (
			| { type: 'add'; entry: Omit<PersonalEntry, 'id'> }
			| { type: 'update'; id: string; patch: Partial<PersonalEntry> }
			| { type: 'remove'; id: string }
	  ))
	| { type: 'type_ops'; requestId: string; expectedTypeToken: string; ops: TypeOperation[] };
const obj = (x: unknown): x is Record<string, unknown> => x !== null && typeof x === 'object' && !Array.isArray(x);
export function isPersonalSummary(v: unknown): v is PersonalSummary {
	return (
		obj(v) &&
		typeof v.month === 'string' &&
		Array.isArray(v.days) &&
		v.days.every((d) => obj(d) && typeof d.day === 'string' && Number.isSafeInteger(d.count) && Number(d.count) >= 0)
	);
}
export function isPersonalDetail(v: unknown): v is PersonalDetail {
	return (
		isPersonalSummary(v) &&
		obj(v) &&
		typeof v.clientScope === 'string' &&
		typeof v.expectedToken === 'string' &&
		typeof v.expectedTypeToken === 'string' &&
		obj(v.types) &&
		Array.isArray(v.entries) &&
		v.entries.every(
			(e) =>
				obj(e) &&
				typeof e.id === 'string' &&
				typeof e.day === 'string' &&
				typeof e.type === 'string' &&
				(e.people === undefined || (Array.isArray(e.people) && e.people.every((p) => typeof p === 'string'))) &&
				(e.note === undefined || typeof e.note === 'string'),
		)
	);
}
type Receipt = { status: 'applied' | 'stale' | 'conflict'; id?: string };
const isReceipt = (v: unknown): v is Receipt => obj(v) && ['applied', 'stale', 'conflict'].includes(String(v.status));
export const personalPath = (month: string, reveal = false) =>
	'/api/v2/personal-events?' + new URLSearchParams({ month, ...(reveal ? { reveal: '1' } : {}) });
export const savePersonal = (month: string, cmd: PersonalCommand, scope: string) =>
	postJSON(personalPath(month, true), cmd, isReceipt, scope);
export const availableTypes = (d: PersonalDetail): PersonalType[] => {
	const types = Array.isArray(d.types.types)
		? d.types.types.filter((t) => t && typeof t.id === 'string' && typeof t.name === 'string')
		: [];
	return types.some((t) => t.id === 'incontro') ? types : [{ id: 'incontro', name: 'Incontro', people: 'optional', fields: [] }, ...types];
};
