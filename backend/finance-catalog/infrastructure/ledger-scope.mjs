export function civilDay(value) {
	if (typeof value !== 'string' || !/^20\d\d-(0[1-9]|1[0-2])-([0-2]\d|3[01])$/.test(value)) throw Error('Invalid date');
	const d = new Date(value + 'T00:00:00Z');
	if (!Number.isFinite(d.getTime()) || d.toISOString().slice(0, 10) !== value) throw Error('Invalid date');
	return value;
}
export function requireSinglePrincipal(scope, rows, principal) {
	if (scope !== 'single-principal') throw Error('Unverified ledger scope');
	if (rows.length !== 1 || rows[0].account_id !== principal) throw Error('Unverified single principal');
}
export const scopeQuery = 'SELECT account_id,revision FROM finance_catalog_revision';
