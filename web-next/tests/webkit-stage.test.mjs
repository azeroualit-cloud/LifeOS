import { test } from 'node:test';
import assert from 'node:assert/strict';
import { webkit, devices } from 'playwright';
import { startAuthenticatedStage } from './helpers/authenticated-stage.mjs';
// A rendered heading is only a route shell. Explicitly await the eager reads
// and the populated/validated fixture content before taking measurements or navigating.
const layoutRead = (route) => `/api/v2/settings/web-layout?page=${route}`;
const routes = {
	dashboard: { reads: ['/api/v2/dashboard', layoutRead('dashboard')], ready: (p) => p.locator('[data-dashboard-metric]').first() },
	calendar: {
		reads: ['/api/v2/activities', '/api/v2/personal-events'],
		ready: (p) => p.getByRole('heading', { name: 'Mese selezionato', exact: true }),
	},
	activities: { reads: ['/api/v2/activities', layoutRead('activities')], ready: (p) => p.locator('.catalog-grid') },
	nutrition: {
		reads: ['/api/v2/nutrition/day', layoutRead('nutrition'), layoutRead('nutrition-pins'), '/api/v2/nutrition/stacks'],
		ready: (p) => p.getByRole('heading', { name: 'Diario registrato', exact: true }),
	},
	overview: {
		reads: ['/api/v2/finance/overview', layoutRead('overview')],
		ready: (p) => p.getByRole('heading', { name: 'Patrimonio dei conti', exact: true }),
	},
	bloom: { reads: ['/api/v2/bloom', layoutRead('bloom')], ready: (p) => p.getByRole('button', { name: 'Nota esempio', exact: true }) },
	stats: {
		reads: ['/api/v2/health', '/api/v2/health/tdee', layoutRead('stats')],
		ready: (p) =>
			p
				.locator('.nutrition-chart')
				.or(p.getByText('Nessuna osservazione per Peso nel periodo selezionato.', { exact: true }))
				.first(),
	},
	movements: {
		reads: ['/api/v2/finance/movements', layoutRead('movements')],
		ready: (p) => p.getByRole('heading', { name: 'Registro', exact: true }),
	},
	budget: {
		reads: ['/api/v2/finance/budget', '/api/v2/finance/budget-settings', layoutRead('budget')],
		ready: (p) => p.locator('[data-budget-value="remaining"]'),
	},
	plans: {
		reads: ['/api/v2/finance/plans', layoutRead('plans')],
		ready: (p) => p.getByRole('button', { name: 'Nuovo piano', exact: true }).and(p.locator('button:enabled')),
	},
	analysis: {
		reads: ['/api/v2/finance/period', layoutRead('analysis')],
		ready: (p) => p.getByRole('heading', { name: 'Riepilogo del periodo', exact: true }),
	},
	catalog: {
		reads: ['/api/v2/finance/catalog', '/api/v2/settings/app-layout', layoutRead('catalog')],
		ready: (p) => p.getByText('Benzina', { exact: true }),
	},
	alerts: {
		reads: ['/api/v2/alerts', '/api/v2/alerts/settings', '/api/v2/alerts/drafts', layoutRead('alerts')],
		ready: (p) => p.getByRole('heading', { name: "Spese da tenere d'occhio", exact: true }),
	},
	guide: { reads: [], ready: (p) => p.getByRole('heading', { name: 'Sincronizzazione', exact: true }) },
};
function matches(response, path) {
	const actual = new URL(response.url());
	const expected = new URL(path, 'http://fixture.invalid');
	return (
		response.request().method() === 'GET' &&
		actual.pathname === expected.pathname &&
		[...expected.searchParams].every(([k, v]) => actual.searchParams.get(k) === v)
	);
}
async function read(page, path, eligible = () => true) {
	const response = await page.waitForResponse((r) => eligible(r.request()) && matches(r, path));
	assert.ok(response.ok(), `${path}: HTTP ${response.status()}`);
	assert.equal(await response.finished(), null, `${path}: response body not finished`);
	const body = await response.json();
	assert.ok(body && typeof body === 'object', `${path}: missing JSON body`);
}
async function navigateReady(page, url, route) {
	const spec = routes[route],
		requests = new Set();
	// Only accept API requests actually initiated by this new document. A late response
	// from the preceding route (calendar/activities share a path) cannot satisfy readiness.
	let committed = false;
	const onNavigation = (frame) => {
		if (frame === page.mainFrame() && frame.url() === new URL(url).href) committed = true;
	};
	const onRequest = (request) => {
		if (committed && request.frame() === page.mainFrame()) requests.add(request);
	};
	page.on('framenavigated', onNavigation);
	page.on('request', onRequest);
	try {
		await Promise.all([Promise.all(spec.reads.map((path) => read(page, path, (request) => requests.has(request)))), page.goto(url)]);
	} finally {
		page.off('framenavigated', onNavigation);
		page.off('request', onRequest);
	}
	await page.locator('main h1').waitFor();
	if (route === 'calendar') {
		await page.getByRole('heading', { name: 'Giorno selezionato', exact: true }).waitFor();
		await page.getByRole('button', { name: 'Agenda del mese', exact: true }).click();
	}
	await spec.ready(page).waitFor();
	if (spec.reads.includes(layoutRead(route))) await page.getByLabel('Densit\u00e0 vista', { exact: true }).waitFor({ state: 'attached' });
	if (route === 'nutrition') await page.getByLabel('Aggiungi micronutriente', { exact: true }).waitFor({ state: 'attached' });
	if (route === 'catalog') await page.getByLabel('Quinta scheda iPhone', { exact: true }).waitFor({ state: 'attached' });
	if (route === 'stats')
		await page
			.locator('[data-testid="tdee-value"]')
			.or(page.getByText('Stima non disponibile: pesate o copertura calorica insufficienti.', { exact: true }))
			.first()
			.waitFor();
	if (route === 'alerts') await page.getByRole('button', { name: 'Nuova regola', exact: true }).waitFor();
	await page.waitForFunction(
		() =>
			!Array.from(document.querySelectorAll('main [role=status]')).some((e) =>
				/^(Aggiornamento|Caricamento|Calcolo TDEE)/.test(e.textContent ?? ''),
			),
	);
}
test('WebKit mobile emulation reads all routes and records canonical supplement, floating material has usable fallback', async () => {
	const stage = await startAuthenticatedStage();
	let browser;
	try {
		await stage.DB.prepare(
			"INSERT INTO web_foods(id,name,family,basis,not_declared,micro,updated_at) VALUES('webkit-mg','Magnesio fixture','supplement','g',1,'{\"magnesium\":3500}','2026-10-15T10:00:00Z')",
		).run();
		await stage.DB.prepare('INSERT INTO web_foods_app VALUES(\'webkit-mg\',\'{"supplementUnit":"capsule"}\')').run();
		browser = await webkit.launch({ headless: true });
		const context = await browser.newContext({ ...devices['iPhone 15 Pro'], reducedMotion: 'reduce' }),
			page = await context.newPage();
		page.setDefaultTimeout(10000);
		await stage.authorize(page);
		const errors = [];
		page.on('pageerror', (e) => errors.push(e.message));
		const results = [];
		for (const colorScheme of ['light', 'dark']) {
			await page.emulateMedia({ colorScheme });
			for (const route of Object.keys(routes)) {
				await navigateReady(page, stage.url + '/?webkit=' + colorScheme + '-' + route + '#' + route, route);
				const measure = await page.evaluate(() => ({
					width: innerWidth,
					scroll: document.documentElement.scrollWidth,
					nav: getComputedStyle(document.querySelector('.navigation')).position,
				}));
				if (measure.scroll > measure.width || measure.nav !== 'sticky') results.push({ route, colorScheme, ...measure });
			}
		}
		assert.deepEqual(results, []);
		await navigateReady(page, stage.url + '/#nutrition', 'nutrition');
		await Promise.all([read(page, '/api/v2/nutrition/day?day=2026-10-15'), page.getByLabel('Giorno', { exact: true }).fill('2026-10-15')]);
		await page.getByRole('button', { name: 'Aggiungi voce', exact: true }).click();
		await page.getByLabel('Cerca alimento', { exact: true }).fill('Magnesio fixture');
		await page.getByRole('button', { name: 'Magnesio fixture', exact: true }).click();
		await page.getByLabel('Quantità', { exact: true }).fill('2');
		await page.getByLabel('Ora', { exact: true }).fill('09:30');
		await page.getByRole('button', { name: 'Registra voce', exact: true }).click();
		await page.locator('[data-diary-entry]').filter({ hasText: 'Magnesio fixture' }).waitFor();
		await page.getByText('Tutti i 30 micronutrienti', { exact: true }).click();
		await page.locator('[data-nutrient-row="magnesium"]').getByText('20%', { exact: true }).waitFor();
		assert.equal((await stage.DB.prepare('SELECT COUNT(*) n FROM web_food_diary WHERE deleted=0').first()).n, 1);
		const material = await page.evaluate(() => {
			const e = document.querySelector('.navigation'),
				style = getComputedStyle(e);
			return { background: style.backgroundColor, filter: style.backdropFilter || style.webkitBackdropFilter || 'none' };
		});
		assert.notEqual(material.background, 'rgba(0, 0, 0, 0)');
		assert.deepEqual(errors, []);
		console.log('WebKit fallback material', material);
	} finally {
		await browser?.close();
		await stage.close();
	}
});

const deferred = () => {
	let resolve;
	const promise = new Promise((r) => (resolve = r));
	return { promise, resolve };
};
test('WebKit Analysis readiness waits for held actual reads that old loading predicate misses', async () => {
	const stage = await startAuthenticatedStage();
	let browser, page;
	const release = deferred();
	try {
		browser = await webkit.launch({ headless: true });
		page = await browser.newPage({ ...devices['iPhone 15 Pro'], reducedMotion: 'reduce' });
		page.setDefaultTimeout(10000);
		await stage.authorize(page);
		const errors = [],
			failed = [],
			arrived = [deferred(), deferred()];
		page.on('pageerror', (e) => errors.push(e.message));
		page.on('requestfailed', (r) => failed.push(r.url()));
		const paths = ['/api/v2/settings/web-layout?page=analysis', '/api/v2/finance/period'];
		for (const [i, path] of paths.entries()) {
			const pattern = '**' + new URL(path, 'http://fixture.invalid').pathname + '?*';
			await page.route(pattern, async (route) => {
				const upstream = await route.fetch();
				arrived[i].resolve(upstream.status());
				await release.promise;
				await route.fulfill({ response: upstream });
			});
		}
		let completed = false;
		const ready = navigateReady(page, stage.url + '/?held-analysis#analysis', 'analysis').then(() => {
			completed = true;
		});
		assert.deepEqual(await Promise.all(arrived.map((x) => x.promise)), [200, 200]);
		await page.locator('main h1').waitFor();
		// The previous predicate incorrectly allowed navigating right here.
		await page.waitForFunction(
			() => !Array.from(document.querySelectorAll('[role=status]')).some((e) => e.textContent?.startsWith('Aggiornamento')),
		);
		await page.getByText('Caricamento…', { exact: true }).waitFor();
		assert.equal(await page.getByRole('heading', { name: 'Riepilogo del periodo', exact: true }).count(), 0);
		assert.equal(completed, false);
		release.resolve();
		await ready;
		assert.equal(completed, true);
		await navigateReady(page, stage.url + '/?after-analysis#catalog', 'catalog');
		assert.deepEqual(errors, []);
		assert.deepEqual(failed, []);
	} finally {
		release.resolve();
		await page?.unrouteAll({ behavior: 'wait' });
		await browser?.close();
		await stage.close();
	}
});
