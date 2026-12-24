import { readCategoryUsage } from '../infrastructure/category-usage.mjs';
import { json, problem } from '../../common/http.mjs';
export async function handleCategoryUsage(request, { DB, principal, ledgerScope }) {
	if (request.method !== 'GET') return problem('Method not allowed', 405);
	try {
		return json(await readCategoryUsage(DB, principal, ledgerScope));
	} catch {
		return problem('Category usage unavailable', 503);
	}
}
