import { togglePrivacy } from './helpers/navigation.mjs';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { chromium } from 'playwright';
import { startAuthenticatedStage } from './helpers/authenticated-stage.mjs';

const path = '/api/v2/finance/history',
	errorMessage = 'Dati non disponibili. Riprova.';
const masked = '\u2022\u2022\u2022\u2022 \u20ac';
const money = (cents) => new Intl.NumberFormat('it-IT', { style: 'currency', currency: 'EUR' }).format(cents / 100);
function deferred() {
	let resolve, reject;
	const promise = new Promise((res, rej) => {
		resolve = res;
		reject = rej;
	});
	return { promise, resolve, reject };
}
async function feedbackSnapshot(locator) {
	return {
		aria: await locator.ariaSnapshot(),
		dom: await locator.evaluate((el) => {
			const r = el.getBoundingClientRect(),
				p = el.parentElement,
				pr = p.getBoundingClientRect();
			return {
				tag: el.tagName,
				role: el.getAttribute('role'),
				className: el.className,
				text: el.innerText,
				typeAttr: el.getAttribute('type'),
				type: el.type ?? null,
				parent: p.tagName + '.' + p.className,
				index: [...p.children].indexOf(el),
				x: r.x - pr.x,
				y: r.y - pr.y,
				w: r.width,
				h: r.height,
			};
		}),
	};
}
const fault = async (db) => {
	const before = await db.prepare("SELECT private_rules_json FROM finance_budget_profile_v2 WHERE account_id='synthetic'").first();
	assert.ok(before);
	const put = (value) =>
		db.prepare("UPDATE finance_budget_profile_v2 SET private_rules_json=? WHERE account_id='synthetic'").bind(value).run();
	await put('synthetic invalid JSON');
	return () => put(before.private_rules_json);
};
function knownMeasured(body, year, firstMonth, secondMonth, cents) {
	assert.equal(body.year, year);
	assert.equal(body.months.length, 12);
	const measured = body.months.filter((m) => m.measuredCents !== null).map((m) => [m.month, m.measuredCents]);
	assert.deepEqual(measured, [
		[year + '-' + firstMonth, 0],
		[year + '-' + secondMonth, cents],
	]);
	assert.equal(body.months.filter((m) => m.measuredCents === null).length, 10);
}
async function monthly(panel, expected) {
	const summary = panel.getByText('Valori mensili', { exact: true });
	const details = summary.locator('..');
	if (!(await details.evaluate((e) => e.open))) await summary.click();
	const values = await details.locator('li strong').allTextContents();
	assert.equal(values.length, 12);
	assert.deepEqual(
		values.map((s) => s.trim()),
		expected,
	);
	return details;
}
test('Financial history keeps year, metric, known zero and privacy across actual 503 and keyboard retry', { timeout: 45000 }, async () => {
	const app = await startAuthenticatedStage(),
		browser = await chromium.launch({ channel: 'chrome', headless: true });
	const width = Number(process.env.READ_FEEDBACK_WIDTH ?? 375),
		page = await browser.newPage({ viewport: { width, height: width === 375 ? 812 : 900 } });
	await app.authorize(page);
	page.setDefaultTimeout(7500);
	const requests = [],
		posts = [],
		errors = [],
		gates = new Set();
	let held = null;
	const hold = (injectFault = false) => {
		const gate = { arrived: deferred(), release: deferred(), injectFault };
		gates.add(gate);
		held = gate;
		return gate;
	};
	try {
		await app.DB.batch([
			app.DB.prepare("INSERT INTO account_balance_snapshots VALUES(801,'Trade Republic','2025-02-15',0,0)"),
			app.DB.prepare("INSERT INTO account_balance_snapshots VALUES(802,'Trade Republic','2025-04-15',12345,0)"),
			app.DB.prepare("INSERT INTO account_balance_snapshots VALUES(803,'Trade Republic','2024-03-15',0,0)"),
			app.DB.prepare("INSERT INTO account_balance_snapshots VALUES(804,'Trade Republic','2024-06-15',67890,0)"),
		]);
		const snapshot = async () => ({
			balances: (await app.DB.prepare('SELECT * FROM account_balance_snapshots ORDER BY id').all()).results,
			profile: (await app.DB.prepare('SELECT * FROM finance_budget_profile_v2').all()).results,
			movements: (await app.DB.prepare('SELECT * FROM movements ORDER BY source_row').all()).results,
		});
		const before = await snapshot();
		page.on('request', (req) => {
			if (req.method() === 'POST') posts.push(req.url());
		});
		page.on('pageerror', (err) => errors.push(err.message));
		await page.route(
			(url) => url.pathname === path,
			async (route) => {
				const req = route.request(),
					gate = held;
				held = null;
				requests.push(req.url());
				try {
					const restore = gate?.injectFault ? await fault(app.DB) : null;
					let response;
					try {
						response = await route.fetch();
					} finally {
						if (restore) await restore();
					}
					if (gate) {
						gate.arrived.resolve({ status: response.status(), url: req.url(), body: await response.json() });
						await gate.release.promise;
					}
					await route.fulfill({ response });
				} catch (e) {
					gate?.arrived.reject(e);
					await route.abort().catch(() => {});
				}
			},
		);
		await page.goto(app.url + '/#analysis');
		await page.getByLabel('Mese', { exact: true }).fill('2025-11');
		const initial = hold();
		await page.getByRole('button', { name: 'Esplora storico finanziario', exact: true }).click();
		const panel = page.getByRole('heading', { name: 'Storico e patrimonio', exact: true }).locator('..');
		const loading = panel.getByRole('status').filter({ hasText: 'Caricamento storico.' });
		const error = panel.getByRole('alert').filter({ hasText: errorMessage });
		const retry = panel.getByRole('button', { name: 'Riprova storico', exact: true });
		const metric = panel.getByLabel('Metrica storico', { exact: true });
		const chart = panel.getByRole('img', { name: 'Saldo misurato Trade Republic, 2 mesi osservati', exact: true });
		const privacy = page.locator('.finance-privacy-toggle');
		const response = await initial.arrived.promise;
		assert.equal(response.status, 200);
		assert.equal(new URL(response.url).search, '?year=2025');
		knownMeasured(response.body, 2025, '02', '04', 12345);
		await loading.waitFor();
		const geometry = { initialLoading: await feedbackSnapshot(loading) };
		initial.release.resolve();
		await metric.selectOption('measuredCents');
		await chart.waitFor();
		assert.equal(await chart.locator('circle').count(), 2);
		let expected = Array(12).fill('Non osservato');
		expected[1] = money(0);
		expected[3] = money(12345);
		await monthly(panel, expected);
		await togglePrivacy(page);
		assert.equal(await privacy.getAttribute('aria-pressed'), 'true');
		await panel.getByText('Grafico nascosto per privacy.', { exact: true }).waitFor();
		assert.equal(await chart.count(), 0);
		assert.equal(await panel.locator('svg circle').count(), 0);
		expected[1] = masked;
		expected[3] = masked;
		await monthly(panel, expected);
		assert.equal(await panel.getByText(money(12345), { exact: true }).count(), 0);
		assert.equal(await panel.getByRole('img', { name: money(12345), exact: true }).count(), 0);
		assert.equal(requests.length, 1);

		const failed = hold(true);
		await page.getByLabel('Mese', { exact: true }).fill('2024-11');
		const bad = await failed.arrived.promise;
		assert.equal(bad.status, 503);
		assert.equal(new URL(bad.url).search, '?year=2024');
		await loading.waitFor();
		geometry.refreshLoading = await feedbackSnapshot(loading);
		failed.release.resolve();
		await error.waitFor();
		await retry.waitFor();
		assert.equal(await loading.count(), 0);
		assert.equal(await metric.count(), 0);
		assert.equal(await chart.count(), 0);
		assert.equal(await panel.getByText('Nessun valore osservato.', { exact: true }).count(), 0);
		assert.equal(await privacy.getAttribute('aria-pressed'), 'true');
		assert.equal(requests.length, 2);
		geometry.error = await feedbackSnapshot(error);
		geometry.retry = await feedbackSnapshot(retry);
		assert.equal(geometry.error.dom.parent, geometry.retry.dom.parent);
		assert.equal(geometry.error.dom.index + 1, geometry.retry.dom.index);
		assert.equal(geometry.retry.dom.tag, 'BUTTON');
		assert.equal(geometry.retry.dom.typeAttr, null);
		assert.equal(geometry.retry.dom.type, 'submit');

		const recovery = hold();
		await retry.focus();
		await retry.press('Enter');
		const fresh = await recovery.arrived.promise;
		assert.equal(fresh.status, 200);
		assert.equal(fresh.url, bad.url);
		knownMeasured(fresh.body, 2024, '03', '06', 67890);
		await loading.waitFor();
		assert.equal(await error.count(), 0);
		geometry.retryLoading = await feedbackSnapshot(loading);
		assert.equal(requests.length, 3);
		assert.deepEqual(posts, []);
		recovery.release.resolve();
		await panel.getByText('Grafico nascosto per privacy.', { exact: true }).waitFor();
		assert.equal(await metric.inputValue(), 'measuredCents');
		assert.equal(await page.getByLabel('Mese', { exact: true }).inputValue(), '2024-11');
		assert.equal(await privacy.getAttribute('aria-pressed'), 'true');
		assert.equal(await chart.count(), 0);
		assert.equal(await panel.locator('svg circle').count(), 0);
		expected = Array(12).fill('Non osservato');
		expected[2] = masked;
		expected[5] = masked;
		await monthly(panel, expected);
		assert.equal(await panel.getByText(money(67890), { exact: true }).count(), 0);
		assert.equal(await panel.getByRole('img', { name: money(67890), exact: true }).count(), 0);

		await togglePrivacy(page);
		assert.equal(await privacy.getAttribute('aria-pressed'), 'false');
		await chart.waitFor();
		assert.equal(await chart.locator('circle').count(), 2);
		expected[2] = money(0);
		expected[5] = money(67890);
		await monthly(panel, expected);
		assert.equal(await loading.count(), 0);
		assert.equal(await error.count(), 0);
		assert.equal(await retry.count(), 0);
		assert.deepEqual(await snapshot(), before);
		assert.deepEqual(posts, []);
		assert.deepEqual(errors, []);
		assert.equal(requests.length, 3);
		assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true);
		console.log('HISTORY_FEEDBACK_GEOMETRY ' + JSON.stringify({ width, geometry }));
	} finally {
		for (const gate of gates) gate.release.resolve();
		await browser.close();
		await app.close();
	}
});
