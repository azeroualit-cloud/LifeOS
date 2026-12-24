export const record = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v);
export const finite = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);
export const nonnegative = (v: unknown): v is number => finite(v) && v >= 0;
export const cents = (v: unknown): v is number => typeof v === 'number' && Number.isSafeInteger(v);
export const nullableCents = (v: unknown): v is number | null => v === null || cents(v);
export const nonnegativeInt = (v: unknown): v is number => cents(v) && v >= 0;
export const nullableAmount = (v: unknown): v is number | null => v === null || nonnegative(v);
export const civilDay = (v: unknown): v is string =>
	typeof v === 'string' &&
	/^20\d\d-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/.test(v) &&
	Number.isFinite(Date.parse(v + 'T00:00:00Z')) &&
	new Date(v + 'T00:00:00Z').toISOString().slice(0, 10) === v;
