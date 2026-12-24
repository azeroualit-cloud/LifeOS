export { civilDay } from '../../common/civil-date.mjs';
export function requireSinglePrincipal(scope, rows, principal) {
	if (scope !== 'single-principal') throw Error('Unverified ledger scope');
	if (rows.length !== 1 || rows[0].account_id !== principal) throw Error('Unverified single principal');
}
export const scopeQuery = 'SELECT account_id,revision FROM finance_catalog_revision';
