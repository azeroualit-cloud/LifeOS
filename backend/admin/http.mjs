import { readAdminStatus, readExport } from './export.mjs';
import { json, problem } from '../common/http.mjs';
export async function handleAdmin(request, { DB, principal, ledgerScope }) {
	if (request.method !== 'GET') return problem('Method not allowed', 405);
	try {
		const url = new URL(request.url);
		return json(
			url.pathname.endsWith('/status')
				? await readAdminStatus(DB, principal, ledgerScope)
				: await readExport(DB, principal, ledgerScope, url.searchParams.get('table')),
		);
	} catch (e) {
		return /^Invalid/.test(e.message)
			? problem('Invalid export request', 400)
			: /^Export capacity/.test(e.message)
				? problem('Selected table too large for in-app export', 413)
				: problem('Admin data unavailable', 503);
	}
}
