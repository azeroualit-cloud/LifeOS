import { test } from 'node:test';
import assert from 'node:assert/strict';
import { chromium } from 'playwright';
import { startLocal } from '../../backend/finance-catalog/local/server.mjs';

test('approved physical glass only attaches to floating navigation and leaves content/geometry unchanged; resize and forced colors clean up', async () => {
	const app = await startLocal();
	let browser;
	try {
		browser = await chromium.launch({ channel: 'chrome', headless: true });
		const page = await browser.newPage({ viewport: { width: 393, height: 852 }, colorScheme: 'dark' });
		page.setDefaultTimeout(5000);
		await page.goto(app.url + '/?mobileNav=legacy');
		const nav = page.getByRole('navigation');
		await page.locator('.panel').first().waitFor();
		await nav.locator('[aria-current]').waitFor();
		await page.waitForFunction(() => document.querySelector('.navigation')?.hasAttribute('data-lifeos-glass-role'));
		const box = await nav.boundingBox();
		const panel = await page.locator('.panel').first().boundingBox();
		const actual = await page.evaluate(() => ({
			version: window.LiquidGlass?.version,
			supported: window.LiquidGlass?.supported,
			filter: getComputedStyle(document.querySelector('.navigation')).backdropFilter,
			card: getComputedStyle(document.querySelector('.panel')).backdropFilter,
		}));
		assert.equal(actual.version, '1.0.2');
		assert.equal(actual.card, 'none');
		assert.match(actual.filter, actual.supported ? /url\(/ : /blur\(/);
		await page.emulateMedia({ forcedColors: 'active' });
		await page.waitForFunction(() => !document.querySelector('.navigation')?.hasAttribute('data-lifeos-glass-role'));
		assert.deepEqual(await nav.boundingBox(), box);
		assert.deepEqual(await page.locator('.panel').first().boundingBox(), panel);
		assert.equal(await nav.evaluate((x) => getComputedStyle(x).backdropFilter), 'none');
		await page.emulateMedia({ forcedColors: 'none', reducedMotion: 'reduce' });
		await page.waitForFunction(() => document.querySelector('.navigation')?.hasAttribute('data-lifeos-glass-role'));
		assert.equal(
			await nav
				.locator('a')
				.first()
				.evaluate((x) => getComputedStyle(x).transitionDuration),
			'0s',
		);
		const link = page.locator('.dashboard-link');
		assert.equal(await link.evaluate((x) => getComputedStyle(x).transitionDuration), '0s');
		await page.emulateMedia({ contrast: 'more', reducedMotion: 'no-preference' });
		await page.waitForFunction(() => !document.querySelector('.navigation')?.hasAttribute('data-lifeos-glass-role'));
		assert.equal(await nav.evaluate((x) => getComputedStyle(x).backdropFilter), 'none');
		assert.equal(await nav.evaluate((x) => getComputedStyle(x).backgroundColor), 'rgb(27, 34, 42)');
		assert.notEqual(await link.evaluate((x) => getComputedStyle(x).transitionDuration), '0s');
		await page.emulateMedia({ contrast: 'no-preference' });
		await page.waitForFunction(() => document.querySelector('.navigation')?.hasAttribute('data-lifeos-glass-role'));
		await page.setViewportSize({ width: 1440, height: 900 });
		await page.waitForFunction(() => !document.querySelector('.navigation')?.hasAttribute('data-lifeos-glass-role'));
		assert.equal(await nav.evaluate((x) => getComputedStyle(x).backdropFilter), 'none');
		assert.equal(await page.evaluate(() => document.querySelectorAll('.panel[data-lifeos-glass-role]').length), 0);
	} finally {
		await browser?.close();
		await app.close();
	}
});
test('authenticated Workerd serves the physical engine, unsupported browser degrades to blur without glass in content', async () => {
	const { startStageWorker } = await import('../../backend/finance-catalog/local/stage-worker.mjs');
	const stage = await startStageWorker();
	let browser;
	try {
		const url = (await stage.mf.ready).origin;
		browser = await chromium.launch({ channel: 'chrome', headless: true });
		const page = await browser.newPage({ viewport: { width: 375, height: 812 }, colorScheme: 'light' });
		await page.addInitScript(() => Object.defineProperty(navigator, 'userAgentData', { configurable: true, value: { brands: [] } }));
		const errors = [];
		page.on('pageerror', (e) => errors.push(e.message));
		page.on('console', (m) => {
			if (m.type() === 'error' && /Content Security Policy/i.test(m.text())) errors.push(m.text());
		});
		await page.goto(url + '/?mobileNav=legacy');
		await page.getByLabel('Utente', { exact: true }).fill('nas');
		await page.getByLabel('Password', { exact: true }).fill(stage.password);
		await page.getByRole('button', { name: 'Accedi', exact: true }).click();
		await page.getByRole('heading', { name: 'Dashboard', exact: true }).waitFor();
		// Login intentionally returns to the default shell. Select the historical glass surface explicitly.
		await page.goto(url + '/?mobileNav=legacy');
		await page.getByRole('heading', { name: 'Dashboard', exact: true }).waitFor();
		await page.waitForFunction(() => document.querySelector('.navigation')?.hasAttribute('data-lifeos-glass-role'));
		assert.equal(await page.evaluate(() => window.LiquidGlass.supported), false);
		assert.match(await page.getByRole('navigation').evaluate((x) => getComputedStyle(x).backdropFilter), /blur\(/);
		assert.equal(
			await page
				.locator('.panel')
				.first()
				.evaluate((x) => getComputedStyle(x).backdropFilter),
			'none',
		);
		assert.deepEqual(errors, []);
		assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true);
		await page.screenshot({ path: process.env.TEMP + '/lifeos-rework-light-mobile.png' });
	} finally {
		await browser?.close();
		await stage.close();
	}
});

test('Decorative glass waits for the selected route module; fallback stays available', async () => {
	const app = await startLocal();
	let browser;
	let unblock;
	const held = new Promise((resolve) => {
		unblock = resolve;
	});
	try {
		browser = await chromium.launch({ channel: 'chrome', headless: true });
		const page = await browser.newPage({ viewport: { width: 375, height: 812 } });
		const fetched = [];
		page.on('request', (r) => {
			if (/\/assets\/liquid-glass-[^/]+\.js$/.test(new URL(r.url()).pathname)) fetched.push(r.url());
		});
		let reached;
		const requested = new Promise((resolve) => {
			reached = resolve;
		});
		await page.route('**/assets/NutritionPage-*.js', async (r) => {
			reached();
			await held;
			await r.continue();
		});
		await page.goto(app.url + '/?mobileNav=legacy#nutrition', { waitUntil: 'domcontentloaded' });
		await requested;
		await page.getByRole('navigation').waitFor({ timeout: 5000 });
		await page.waitForTimeout(500);
		assert.deepEqual(fetched, []);
		assert.match(await page.getByRole('navigation').evaluate((e) => getComputedStyle(e).backdropFilter), /blur\(/);
		unblock();
		await page.locator('.nutrition-macros').waitFor();
		await page.locator('[data-lifeos-glass-role="floating"]').waitFor();
		assert.equal(fetched.length, 1);
	} finally {
		unblock();
		await browser?.close();
		await app.close();
	}
});
