import { test } from 'node:test';
import assert from 'node:assert/strict';
import { chromium } from 'playwright';
import { startLocal } from '../../backend/finance-catalog/local/server.mjs';

const endpoint = '/api/v2/settings/web-layout';
const ids = (page, selector, attr) => page.locator(selector).evaluateAll((els, name) => els.map((e) => e.getAttribute(name)), attr);
const columns = (page, selector) => page.locator(selector).evaluate((e) => getComputedStyle(e).gridTemplateColumns.split(' ').length);
const noOverflow = (page) => page.evaluate(() => document.documentElement.scrollWidth <= innerWidth);
async function open(page) {
	await page.getByText('Personalizza vista', { exact: true }).click();
	await page.getByLabel('Densità vista').waitFor();
}
async function save(page) {
	const receipt = page.waitForResponse((r) => r.url().includes(endpoint) && r.request().method() === 'POST');
	await page.getByRole('button', { name: 'Salva vista', exact: true }).click();
	assert.equal((await receipt).status(), 200);
	await page.getByText('Configurazione salvata.', { exact: true }).waitFor();
	await page.getByText('Personalizza vista', { exact: true }).click();
}

test('dashboard and nutrition render saved layout, keep page settings independent, and reset without changing data', async () => {
	const app = await startLocal();
	let browser;
	try {
		browser = await chromium.launch({ channel: 'chrome', headless: true });
		const p = await browser.newPage({ viewport: { width: 1440, height: 950 }, colorScheme: 'dark' });
		p.setDefaultTimeout(5000);
		await p.goto(app.url + '/#dashboard');
		await p.locator('[data-dashboard-metric="budget"]').waitFor();
		assert.deepEqual(await ids(p, '[data-dashboard-metric]', 'data-dashboard-metric'), ['budget', 'calories', 'tasks', 'events']);
		await open(p);
		await p.getByLabel('Densità vista').selectOption('compact');
		await p.getByLabel('Colonne Indicatori').selectOption('2');
		await p.getByLabel('Mostra Appuntamenti', { exact: true }).uncheck();
		await p.getByRole('button', { name: 'Sposta su Nutrizione', exact: true }).click();
		await p.getByLabel('Mostra Agenda del giorno', { exact: true }).uncheck();
		await save(p);
		await p.locator('.dashboard-metrics[data-web-columns="2"]').waitFor();
		assert.deepEqual(await ids(p, '[data-dashboard-metric]', 'data-dashboard-metric'), ['calories', 'budget', 'tasks']);
		assert.equal(await columns(p, '.dashboard-metrics'), 2);
		assert.equal(await p.locator('.dashboard-columns > section').count(), 1);
		assert.equal(await p.locator('.dashboard-metrics').getAttribute('data-web-density'), 'compact');
		await p.reload();
		await p.locator('.dashboard-metrics[data-web-columns="2"]').waitFor();
		assert.deepEqual(await ids(p, '[data-dashboard-metric]', 'data-dashboard-metric'), ['calories', 'budget', 'tasks']);
		await p.setViewportSize({ width: 320, height: 820 });
		assert.equal(await noOverflow(p), true);
		await open(p);
		assert.equal(await noOverflow(p), true);
		await p.getByText('Personalizza vista', { exact: true }).click();
		await p.getByRole('link', { name: 'Nutrizione', exact: true }).first().click();
		await p.locator('.nutrition-macros').waitFor();
		assert.deepEqual(await ids(p, '[data-layout-value]', 'data-layout-value'), ['calories', 'protein', 'carbohydrate', 'fat', 'fibre']);
		const before = await app.DB.prepare('SELECT count(*) n FROM web_food_diary').first();
		await open(p);
		await p.getByLabel('Mostra Proteine', { exact: true }).uncheck();
		await p.getByLabel('Colonne Valori del diario').selectOption('2');
		await p.getByRole('button', { name: 'Sposta su Diario alimentare', exact: true }).click();
		await p.getByLabel('Mostra Apple Salute', { exact: true }).uncheck();
		await p.getByLabel('Colonne Zone della pagina').selectOption('1');
		await save(p);
		await p.locator('.nutrition-layout[data-web-columns="1"]').waitFor();
		assert.deepEqual(await ids(p, '[data-layout-value]', 'data-layout-value'), ['calories', 'carbohydrate', 'fat', 'fibre']);
		assert.deepEqual(await ids(p, '.nutrition-layout > [data-layout-group]', 'data-layout-group'), ['diary', 'summary']);
		assert.equal(await p.getByRole('heading', { name: 'Apple Salute', exact: true }).count(), 0);
		assert.equal(await noOverflow(p), true);
		assert.deepEqual(await app.DB.prepare('SELECT count(*) n FROM web_food_diary').first(), before);
		await p.reload();
		await p.locator('.nutrition-layout[data-web-columns="1"]').waitFor();
		await open(p);
		await p.getByRole('button', { name: 'Ripristina predefiniti', exact: true }).click();
		await save(p);
		await p.locator('.nutrition-layout[data-web-columns="auto"]').waitFor();
		assert.deepEqual(await ids(p, '[data-layout-value]', 'data-layout-value'), ['calories', 'protein', 'carbohydrate', 'fat', 'fibre']);
		await p.getByRole('link', { name: 'Dashboard', exact: true }).click();
		await p.locator('.dashboard-metrics[data-web-columns="2"]').waitFor();
		assert.deepEqual(await ids(p, '[data-dashboard-metric]', 'data-dashboard-metric'), ['calories', 'budget', 'tasks']);
		await open(p);
		await p.getByRole('button', { name: 'Ripristina predefiniti', exact: true }).click();
		await save(p);
		await p.locator('.dashboard-metrics[data-web-columns="auto"]').waitFor();
		assert.deepEqual(await ids(p, '[data-dashboard-metric]', 'data-dashboard-metric'), ['budget', 'calories', 'tasks', 'events']);
	} finally {
		await browser?.close();
		await app.close();
	}
});
