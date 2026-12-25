import { test } from 'node:test';
import assert from 'node:assert/strict';
import { webkit, devices } from 'playwright';
import { startAuthenticatedStage } from './helpers/authenticated-stage.mjs';
const routes = [
	'dashboard',
	'calendar',
	'activities',
	'nutrition',
	'overview',
	'bloom',
	'stats',
	'movements',
	'budget',
	'plans',
	'analysis',
	'catalog',
	'alerts',
	'guide',
];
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
			for (const route of routes) {
				await page.goto(stage.url + '/?webkit=' + colorScheme + '-' + route + '#' + route);
				await page.locator('main h1').waitFor();
				if (route === 'catalog') await page.getByText('Benzina', { exact: true }).waitFor();
				await page.waitForFunction(
					() => !Array.from(document.querySelectorAll('[role=status]')).some((e) => e.textContent?.startsWith('Aggiornamento')),
				);
				const measure = await page.evaluate(() => ({
					width: innerWidth,
					scroll: document.documentElement.scrollWidth,
					nav: getComputedStyle(document.querySelector('.navigation')).position,
				}));
				if (measure.scroll > measure.width || measure.nav !== 'fixed') results.push({ route, colorScheme, ...measure });
			}
		}
		assert.deepEqual(results, []);
		await page.goto(stage.url + '/#nutrition');
		await page.getByLabel('Giorno', { exact: true }).fill('2026-10-15');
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
