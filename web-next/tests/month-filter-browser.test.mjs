import { navLink } from './helpers/navigation.mjs';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { chromium } from 'playwright';
import { startAuthenticatedStage } from './helpers/authenticated-stage.mjs';
import { currentRomeMonth, previousMonth } from '../../backend/finance-catalog/domain/trends.mjs';

const now = currentRomeMonth(),
	first = previousMonth(now, 3),
	a = previousMonth(now, 2),
	b = previousMonth(now);
const expectedCents = new Map([
	[first, 7700],
	[a, 12300],
	[b, 45600],
]);
const displayMoney = (cents) => new Intl.NumberFormat('it-IT', { style: 'currency', currency: 'EUR' }).format(cents / 100);
const monthLabel = (month) =>
	new Intl.DateTimeFormat('it-IT', { month: 'short', year: 'numeric', timeZone: 'UTC' }).format(new Date(month + '-01T12:00:00Z'));
const routes = [
	{
		name: 'Alerts',
		id: 'alerts',
		heading: 'Avvisi',
		path: '/api/v2/alerts',
		param: 'month',
		ready: (page) => page.getByRole('heading', { name: "Spese da tenere d'occhio", exact: true }),
		verifyBody: (body, month) => assert.equal(body.attention.reference, month),
		verifyUI: async (page, month) => {
			const panel = page.getByRole('heading', { name: "Spese da tenere d'occhio", exact: true }).locator('..');
			await panel.getByText('Riferimento: ' + month + '. Confronto solo su mesi osservati.', { exact: true }).waitFor();
		},
	},
	{
		name: 'Analysis',
		id: 'analysis',
		heading: 'Analisi',
		path: '/api/v2/finance/period',
		param: 'last',
		ready: (page) => page.getByRole('heading', { name: 'Riepilogo del periodo', exact: true }),
		verifyBody: (body, month) => {
			assert.equal(body.months.at(-1).month, month);
			assert.equal(body.months.at(-1).totalCents, expectedCents.get(month));
		},
		verifyUI: async (page, month) => {
			const panel = page.getByRole('heading', { name: 'Riepilogo del periodo', exact: true }).locator('..');
			const last = panel.locator('li').last();
			await last.getByText(monthLabel(month), { exact: true }).waitFor();
			assert.equal(await last.locator('.number').textContent(), displayMoney(expectedCents.get(month)));
		},
	},
	{
		name: 'Budget',
		id: 'budget',
		heading: 'Budget',
		path: '/api/v2/finance/budget',
		param: 'month',
		ready: (page) => page.locator('[data-budget-value=spent]'),
		verifyBody: (body, month) => {
			assert.equal(body.month, month);
			assert.equal(body.spentCents, expectedCents.get(month));
		},
		verifyUI: async (page, month) => {
			const spent = page.locator('[data-budget-value=spent]');
			await spent.getByRole('img', { name: displayMoney(expectedCents.get(month)), exact: true }).waitFor();
		},
	},
];
function deferred() {
	let resolve, reject;
	const promise = new Promise((res, rej) => {
		resolve = res;
		reject = rej;
	});
	return { promise, resolve, reject };
}
async function setup(f, width) {
	const app = await startAuthenticatedStage();
	const browser = await chromium.launch({ channel: 'chrome', headless: true });
	const page = await browser.newPage({ viewport: { width, height: width === 375 ? 812 : 900 } });
	await app.authorize(page);
	await page.clock.setFixedTime(new Date(now + '-15T12:00:00Z'));
	page.setDefaultTimeout(7500);
	// Move the one existing synthetic seed outside tested months; independent fixed cents in each test month.
	await app.DB.prepare('UPDATE movements SET actual_date=? WHERE source_row=1')
		.bind(previousMonth(now, 8) + '-10')
		.run();
	for (const [i, [month, cents]] of [...expectedCents].entries()) {
		await app.DB.batch([
			app.DB.prepare(
				"INSERT INTO movements(source_row,category,amount,actual_date,account,status,movement_type) VALUES(?,'Benzina',?,?,'Trade Republic','Eseguito','Spesa')",
			).bind(100 + i, -cents / 100, month + '-10'),
			app.DB.prepare("INSERT INTO finance_movement_category_v2 VALUES('synthetic',?,'fuel','Benzina','manual',1)").bind(100 + i),
		]);
	}
	const requests = [],
		posts = [],
		errors = [],
		gates = new Set();
	let held = null;
	page.on('request', (req) => {
		if (req.method() === 'POST') posts.push(req.url());
	});
	page.on('pageerror', (err) => errors.push(err.message));
	await page.route(
		(url) => url.pathname === f.path,
		async (route) => {
			const req = route.request(),
				gate = held;
			held = null;
			requests.push(req.url());
			try {
				const response = await route.fetch();
				const body = await response.json();
				if (gate) {
					gate.arrived.resolve({ status: response.status(), url: req.url(), body });
					await gate.release.promise;
				}
				await route.fulfill({ response });
				gate?.completed.resolve('fulfilled');
			} catch (e) {
				if (gate) {
					gate.arrived.reject(e);
					gate.completed.resolve('aborted');
				}
				await route.abort().catch(() => {});
			}
		},
	);
	return {
		app,
		browser,
		page,
		requests,
		posts,
		errors,
		hold() {
			const gate = { arrived: deferred(), release: deferred(), completed: deferred() };
			gates.add(gate);
			held = gate;
			return gate;
		},
		async close() {
			for (const g of gates) g.release.resolve();
			await browser.close();
			await app.close();
		},
	};
}
async function snapshot(input) {
	const label = input.locator('..');
	return {
		aria: await label.ariaSnapshot(),
		dom: await input.evaluate((el) => {
			const l = el.parentElement,
				p = l.parentElement,
				r = el.getBoundingClientRect(),
				lr = l.getBoundingClientRect(),
				pr = p.getBoundingClientRect();
			return {
				tag: el.tagName,
				type: el.type,
				typeAttr: el.getAttribute('type'),
				value: el.value,
				disabled: el.disabled,
				required: el.required,
				min: el.getAttribute('min'),
				max: el.getAttribute('max'),
				ariaLabel: el.getAttribute('aria-label'),
				labelTag: l.tagName,
				labelText: l.textContent.trim(),
				labelIndex: [...p.children].indexOf(l),
				inputIndex: [...l.children].indexOf(el),
				parent: p.tagName + '.' + p.className,
				labelBounds: [lr.x - pr.x, lr.y - pr.y, lr.width, lr.height],
				inputBounds: [r.x - lr.x, r.y - lr.y, r.width, r.height],
				focus: document.activeElement === el,
			};
		}),
	};
}
const frame = (page) => page.evaluate(() => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve))));
function checkURL(f, response, month) {
	assert.equal(response.status, 200);
	const url = new URL(response.url);
	assert.equal(url.pathname, f.path);
	assert.deepEqual(Object.fromEntries(url.searchParams), f.id === 'analysis' ? { last: month, count: '6' } : { month });
}
async function select(h, f, input, month) {
	const before = h.requests.length,
		gate = h.hold();
	await input.fill(month);
	const result = await gate.arrived.promise;
	checkURL(f, result, month);
	f.verifyBody(result.body, month);
	gate.release.resolve();
	assert.equal(await gate.completed.promise, 'fulfilled');
	await f.verifyUI(h.page, month);
	assert.equal(h.requests.length, before + 1);
	assert.equal(await input.inputValue(), month);
	assert.equal(await input.evaluate((el) => document.activeElement === el), true);
	assert.equal(h.posts.length, 0);
}
for (const f of routes) {
	test(f.name + ' month filter preserves native selection, read scope, late response and route history', { timeout: 45000 }, async () => {
		const width = Number(process.env.MONTH_FILTER_WIDTH ?? 375),
			h = await setup(f, width),
			{ page, app } = h;
		try {
			const rows = async () => (await app.DB.prepare('SELECT * FROM movements ORDER BY source_row').all()).results;
			const beforeRows = await rows();
			const firstRead = h.hold();
			await page.goto(app.url + '/#' + f.id);
			await page.getByRole('heading', { name: f.heading, exact: true }).waitFor();
			const input = page.getByLabel('Mese', { exact: true });
			const initial = await firstRead.arrived.promise;
			checkURL(f, initial, now);
			firstRead.release.resolve();
			assert.equal(await firstRead.completed.promise, 'fulfilled');
			await f.ready(page).waitFor();
			assert.equal(await input.inputValue(), now);
			assert.equal(await input.getAttribute('type'), 'month');
			await input.focus();
			const geometry = { cold: await snapshot(input) };
			assert.equal(geometry.cold.dom.focus, true);
			const startHistory = await page.evaluate(() => history.length);
			const initialHash = new URL(page.url()).hash;
			assert.equal(initialHash, '#' + f.id);
			assert.equal(h.requests.length, 1);
			await select(h, f, input, first);
			geometry.selected = await snapshot(input);
			assert.equal(new URL(page.url()).hash, f.id === 'budget' ? '#budget?month=' + first : initialHash);
			assert.equal(await page.evaluate(() => history.length), startHistory);

			const stable = h.requests.length;
			await input.fill('');
			await frame(page);
			assert.equal(await input.inputValue(), first);
			await input.fill(first);
			await frame(page);
			assert.equal(h.requests.length, stable, 'empty/same selection must not issue another read');
			assert.equal(await page.evaluate(() => history.length), startHistory);

			// A actual backend result is held before release. B supersedes it and is rendered first.
			const late = h.hold();
			await input.fill(a);
			const old = await late.arrived.promise;
			checkURL(f, old, a);
			f.verifyBody(old.body, a);
			const next = h.hold();
			await input.fill(b);
			const fresh = await next.arrived.promise;
			checkURL(f, fresh, b);
			f.verifyBody(fresh.body, b);
			next.release.resolve();
			assert.equal(await next.completed.promise, 'fulfilled');
			await f.verifyUI(page, b);
			late.release.resolve();
			await late.completed.promise;
			await frame(page);
			await f.verifyUI(page, b);
			assert.equal(await input.inputValue(), b);
			assert.equal(await input.evaluate((el) => document.activeElement === el), true);
			assert.equal(h.requests.length, stable + 2);
			assert.equal(new URL(page.url()).hash, f.id === 'budget' ? '#budget?month=' + b : initialHash);
			assert.equal(await page.evaluate(() => history.length), startHistory);
			geometry.latest = await snapshot(input);

			// Navigate away and back without reloading: lazy CSS and history remain parent-owned.
			await navLink(page, 'Guida');
			await page.getByRole('heading', { name: 'Guida', exact: true }).waitFor();
			const returnGate = h.hold();
			await page.goBack();
			await page.getByRole('heading', { name: f.heading, exact: true }).waitFor();
			const returnRead = await returnGate.arrived.promise;
			const returnMonth = f.id === 'budget' ? b : now;
			checkURL(f, returnRead, returnMonth);
			returnGate.release.resolve();
			assert.equal(await returnGate.completed.promise, 'fulfilled');
			await f.ready(page).waitFor();
			assert.equal(await input.inputValue(), returnMonth);
			if (f.id === 'budget') await f.verifyUI(page, b);
			assert.equal(new URL(page.url()).hash, f.id === 'budget' ? '#budget?month=' + b : initialHash);
			await input.focus();
			geometry.warm = await snapshot(input);
			const warmHistory = await page.evaluate(() => history.length);
			await select(h, f, input, first);
			assert.equal(await page.evaluate(() => history.length), warmHistory);
			assert.equal(new URL(page.url()).hash, f.id === 'budget' ? '#budget?month=' + first : initialHash);
			geometry.warmSelected = await snapshot(input);
			assert.equal(h.requests.length, 6);
			assert.deepEqual(h.posts, []);
			assert.deepEqual(h.errors, []);
			assert.deepEqual(await rows(), beforeRows);
			assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true);
			console.log('MONTH_FILTER_GEOMETRY ' + JSON.stringify({ name: f.name, width, geometry }));
		} finally {
			await h.close();
		}
	});
}
