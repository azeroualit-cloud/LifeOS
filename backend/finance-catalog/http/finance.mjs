import { suggestCategory } from '../application/suggest.mjs';
import { changeExistingExpense } from '../../finance-routing/change.mjs';
import { quoteExpense } from '../../finance-routing/quote.mjs';
import { saveRoutedExpense } from '../../finance-routing/write.mjs';
import { createReceipt } from '../../finance-ledger/infrastructure/create-write.mjs';
import { readOverview } from '../../finance-overview/read.mjs';
import { quotePlanPayment } from '../../finance-plans/application/quote.mjs';
import { readPlans, mutatePlan } from '../../finance-plans/application/service.mjs';
import { getBudget } from '../../finance-budget/application/get-budget.mjs';
import { clientScope } from '../../common/hash.mjs';
import { editOrDeleteMovement } from '../../finance-ledger/application/edit-delete.mjs';
import { createTransaction } from '../../finance-ledger/application/create.mjs';
import { romeDay } from '../../common/civil-date.mjs';
import { handleCatalog } from './controller.mjs';
import { readPeriodReport } from '../infrastructure/period-report.mjs';
import { focusTrends, currentRomeMonth } from '../domain/trends.mjs';
import { listMovements } from '../infrastructure/movements-read.mjs';
import { classifyMovement } from '../application/classify.mjs';
import { json, problem, boundedJSON, writeGuard } from './json.mjs';
const root = '/api/v2/finance';
export async function handleFinance(request, context) {
	const { DB, principal, ledgerScope } = context;
	const url = new URL(request.url),
		path = url.pathname;
	if (path === root + '/catalog' || path === root + '/catalog/legacy') return handleCatalog(request, context);
	if (typeof principal !== 'string' || !principal.trim()) return problem('Unauthorized', 401);
	if (path === root + '/suggest') {
		if (request.method !== 'POST') return problem('Method not allowed', 405);
		// Legacy suggestions did not send a scope. A scoped web caller must not submit an old draft to a new principal.
		if (request.headers.has('x-lifeos-scope')) {
			const guard = await writeGuard(request, url, principal);
			if (guard) return guard;
		}
		try {
			const input = await boundedJSON(request);
			return json(await suggestCategory(DB, principal, ledgerScope, input?.description));
		} catch (error) {
			return /^Invalid/.test(error.message) ? problem('Invalid suggestion', 400) : problem('Suggestion unavailable', 503);
		}
	}
	if (path === root + '/plans/quote') {
		if (request.method !== 'GET') return problem('Method not allowed', 405);
		try {
			const p = url.searchParams;
			return json(
				await quotePlanPayment(
					DB,
					principal,
					ledgerScope,
					{
						planId: p.get('planId'),
						date: p.get('date'),
						cycleMonth: p.get('cycleMonth'),
						amountCents: Number(p.get('amountCents')),
						competenceMonths: p.has('competenceMonths') ? Number(p.get('competenceMonths')) : undefined,
						competenceStartMonth: p.get('competenceStartMonth'),
						competenceEndMonth: p.get('competenceEndMonth'),
					},
					romeDay(),
				),
			);
		} catch (error) {
			return /^(Invalid|Duplicate)/.test(error.message) ? problem('Invalid plan quote', 400) : problem('Plan quote unavailable', 503);
		}
	}
	if (path === root + '/plans') {
		if (request.method === 'GET') {
			try {
				return json({
					...(await readPlans(DB, principal, url.searchParams.get('month'), ledgerScope)),
					clientScope: await clientScope(principal),
				});
			} catch (error) {
				return /^Invalid plan month/.test(error.message) ? problem('Invalid month', 400) : problem('Plans unavailable', 503);
			}
		}
		if (request.method !== 'POST') return problem('Method not allowed', 405);
		const guard = await writeGuard(request, url, principal);
		if (guard) return guard;
		let input;
		try {
			input = await boundedJSON(request);
		} catch {
			return problem('Invalid or oversized body', 400);
		}
		try {
			const reply = await mutatePlan(DB, principal, input, ledgerScope, romeDay());
			return json(reply, reply.status === 'applied' ? 200 : 409);
		} catch (error) {
			return /^(Invalid|Ambiguous|Duplicate)/.test(error.message)
				? problem('Invalid plan command', 400)
				: problem('Plans unavailable', 503);
		}
	}
	if (path === root + '/movements/edit') {
		if (request.method !== 'POST') return problem('Method not allowed', 405);
		const guard = await writeGuard(request, url, principal);
		if (guard) return guard;
		let input;
		try {
			input = await boundedJSON(request);
		} catch {
			return problem('Invalid or oversized body', 400);
		}
		try {
			const reply = await editOrDeleteMovement(DB, principal, input, ledgerScope, romeDay());
			return json(reply, reply.status === 'applied' ? 200 : reply.status === 'not_found' ? 404 : 409);
		} catch (error) {
			return /^(Invalid|Future movement|Linked plan|Unsupported historical)/.test(error.message)
				? problem('Invalid or restricted ledger edit', 400)
				: problem('Finance data unavailable', 503);
		}
	}
	if (path === root + '/expense-routing') {
		if (request.method !== 'GET') return problem('Method not allowed', 405);
		try {
			const p = url.searchParams,
				input = {
					categoryId: p.get('categoryId'),
					movementId: p.get('movementId') ? Number(p.get('movementId')) : undefined,
					date: p.get('date'),
					amountCents: Number(p.get('amountCents')),
					competenceStartMonth: p.get('competenceStartMonth'),
					competenceEndMonth: p.get('competenceEndMonth'),
				};
			return json({ ...(await quoteExpense(DB, principal, ledgerScope, input, romeDay())), clientScope: await clientScope(principal) });
		} catch (e) {
			return /^Invalid/.test(e.message) ? problem('Invalid expense quote', 400) : problem('Expense routing unavailable', 503);
		}
	}
	if (path === root + '/movements/create') {
		if (request.method !== 'POST') return problem('Method not allowed', 405);
		const guard = await writeGuard(request, url, principal);
		if (guard) return guard;
		let input;
		try {
			input = await boundedJSON(request);
		} catch {
			return problem('Invalid or oversized body', 400);
		}
		try {
			let reply;
			if (input?.expenseRoutingVersion === 1) {
				try {
					await saveRoutedExpense(DB, principal, ledgerScope, input, romeDay(), true);
					const receipt = await createReceipt(DB, principal, input.requestId);
					if (!receipt) throw Error('Missing expense receipt');
					reply = { status: 'applied', rowIds: JSON.parse(receipt.row_ids_json) };
				} catch (e) {
					if (/^Stale/.test(e.message)) reply = { status: 'stale' };
					else if (/^Expense request already used|Legacy expense already started/.test(e.message)) reply = { status: 'request_conflict' };
					else throw e;
				}
			} else reply = await createTransaction(DB, principal, input, ledgerScope, romeDay());
			return json(reply, reply.status === 'applied' ? 200 : 409);
		} catch (error) {
			return /^(Invalid|Future movement)/.test(error.message)
				? problem('Invalid transaction', 400)
				: problem('Finance data unavailable', 503);
		}
	}
	if (path === root + '/movements/destination') {
		if (request.method !== 'POST') return problem('Method not allowed', 405);
		const guard = await writeGuard(request, url, principal);
		if (guard) return guard;
		let input;
		try {
			input = await boundedJSON(request);
		} catch {
			return problem('Invalid body', 400);
		}
		try {
			await changeExistingExpense(DB, principal, ledgerScope, input, romeDay(), true);
			return json({ status: 'applied', row: input.movementId });
		} catch (e) {
			if (/^Stale/.test(e.message)) return json({ status: 'stale' }, 409);
			if (/^Expense change not applied/.test(e.message)) return json({ status: 'request_conflict' }, 409);
			return /^Invalid|Ambiguous|Pending|Recovery/.test(e.message)
				? problem('Invalid expense destination', 400)
				: problem('Expense routing unavailable', 503);
		}
	}
	if (path === root + '/movements/classify') {
		if (request.method !== 'POST') return problem('Method not allowed', 405);
		const guard = await writeGuard(request, url, principal);
		if (guard) return guard;
		let input;
		try {
			input = await boundedJSON(request);
		} catch {
			return problem('Invalid or oversized body', 400);
		}
		try {
			const reply = await classifyMovement(DB, principal, input, ledgerScope);
			return json(reply, reply.status === 'applied' ? 200 : reply.status === 'not_found' ? 404 : 409);
		} catch (error) {
			return /^Invalid (classification request|active category for movement type|linked or transfer classification)$/.test(error.message)
				? problem('Invalid classification', 400)
				: problem('Finance data unavailable', 503);
		}
	}
	if (path === root + '/overview') {
		if (request.method !== 'GET') return problem('Method not allowed', 405);
		try {
			return json({
				...(await readOverview(DB, principal, ledgerScope, url.searchParams.get('day'))),
				clientScope: await clientScope(principal),
			});
		} catch (e) {
			return e.message === 'Invalid date' ? problem('Invalid date', 400) : problem('Finance unavailable', 503);
		}
	}
	if (path !== root + '/period' && path !== root + '/movements' && path !== root + '/budget') return problem('Not found', 404);
	if (request.method !== 'GET') return problem('Method not allowed', 405);
	try {
		const p = url.searchParams;
		if (path.endsWith('/budget')) {
			const budget = await getBudget(DB, principal, p.get('month'), ledgerScope, romeDay());
			return budget ? json({ ...budget, clientScope: await clientScope(principal) }) : problem('Budget profile unavailable', 404);
		}
		if (path.endsWith('/period')) {
			const last = p.get('last'),
				report = await readPeriodReport(DB, principal, last, Number(p.get('count')), ledgerScope);
			return json({
				...report,
				clientScope: await clientScope(principal),
				attention: focusTrends(report.months, last, currentRomeMonth()),
			});
		}
		return json({
			...(await listMovements(
				DB,
				principal,
				{
					from: p.get('from'),
					to: p.get('to'),
					categoryId: p.get('categoryId'),
					q: p.get('q'),
					type: p.get('type'),
					cursor: p.get('cursor'),
					limit: p.has('limit') ? Number(p.get('limit')) : 50,
				},
				ledgerScope,
			)),
			clientScope: await clientScope(principal),
		});
	} catch (error) {
		return /^Invalid (date|period|cursor|limit|category ID|search|movement type)$/.test(error.message)
			? problem('Invalid finance query', 400)
			: problem('Finance data unavailable', 503);
	}
}
