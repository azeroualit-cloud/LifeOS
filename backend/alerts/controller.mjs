import { requireSinglePrincipal, scopeQuery } from '../common/legacy-scope.mjs';
import { clientScope } from '../common/hash.mjs';
import { json, problem, writeGuard, boundedJSON } from '../common/http.mjs';
import { readPeriodReport } from '../finance-catalog/infrastructure/period-report.mjs';
import { currentRomeMonth, previousMonth, focusTrends } from '../finance-catalog/domain/trends.mjs';
import { evaluateDraft } from './rule-draft.mjs';
export async function readAlerts(db, principal, scope, requested) {
	const now = currentRomeMonth(),
		month = requested ?? previousMonth(now);
	if (!/^20\d\d-(0[1-9]|1[0-2])$/.test(month)) throw Error('Invalid alert month');
	const [owners, settings, log] = await db.batch([
		db.prepare(scopeQuery),
		db.prepare("SELECT doc,modified FROM web_settings WHERE key='alerts'"),
		db.prepare('SELECT id,rule,at,title,body FROM web_alert_log ORDER BY at DESC,id DESC LIMIT 50'),
	]);
	requireSinglePrincipal(scope, owners.results, principal);
	let doc = {};
	if (settings.results[0]) doc = JSON.parse(settings.results[0].doc);
	if (!doc || typeof doc !== 'object' || Array.isArray(doc) || (doc.rules != null && !Array.isArray(doc.rules)))
		throw Error('Invalid alert document');
	const report = await readPeriodReport(db, principal, month, 6, scope);
	return {
		month,
		rules: doc.rules ?? [],
		configured: !!settings.results[0],
		log: log.results,
		attention: focusTrends(report.months, month, now),
		catalog: report.catalog,
		notificationWrites: false,
	};
}
export async function handleAlerts(request, { DB, principal, ledgerScope }) {
	if (typeof principal !== 'string' || !principal.trim()) return problem('Unauthorized', 401);
	const url = new URL(request.url);
	if (request.method === 'POST' && url.pathname.endsWith('/preview')) {
		const guard = await writeGuard(request, url, principal);
		if (guard) return guard;
		try {
			const owners = await DB.prepare(scopeQuery).all();
			requireSinglePrincipal(ledgerScope, owners.results, principal);
			const draft = await boundedJSON(request);
			return json({ ...evaluateDraft(draft), notificationWrites: false });
		} catch {
			return problem('Preview unavailable', 400);
		}
	}
	if (request.method !== 'GET') return problem('Method not allowed', 405);
	try {
		return json({
			...(await readAlerts(DB, principal, ledgerScope, url.searchParams.get('month'))),
			clientScope: await clientScope(principal),
		});
	} catch (e) {
		return e.message === 'Invalid alert month' ? problem('Invalid month', 400) : problem('Alerts unavailable', 503);
	}
}
