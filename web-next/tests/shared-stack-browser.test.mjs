import { test } from 'node:test';
import assert from 'node:assert/strict';
import { chromium } from 'playwright';
import { startAuthenticatedStage } from './helpers/authenticated-stage.mjs';

const stackMetrics = (locator) =>
	locator.evaluate((e) => {
		const s = getComputedStyle(e),
			r = e.getBoundingClientRect();
		return { display: s.display, gap: s.gap, minInlineSize: s.minInlineSize, width: r.width, height: r.height };
	});
async function openStack(page, route) {
	if (route === 'stats') {
		await page.getByRole('button', { name: 'Criteri TDEE', exact: true }).click();
		await page.getByLabel('Giorni di calibrazione', { exact: true }).waitFor();
		return page.locator('.nutrition-stack').filter({ has: page.getByLabel('Giorni di calibrazione', { exact: true }) });
	}
	if (route === 'movements') {
		await page.getByLabel('Mese', { exact: true }).fill('2026-10');
		await page.getByRole('button', { name: 'Riclassifica spese', exact: true }).click();
		await page.getByLabel('Categoria destinazione multipla', { exact: true }).waitFor();
		return page.locator('.nutrition-stack').filter({ has: page.getByLabel('Categoria destinazione multipla', { exact: true }) });
	}
	await page.getByRole('button', { name: 'Strumenti', exact: true }).click();
	await page.getByText(/^Cestino: \d/).waitFor();
	return page.locator('.nutrition-stack').filter({ has: page.getByRole('button', { name: 'Esporta luoghi KML', exact: true }) });
}
const routeLabels = { stats: 'Salute', movements: 'Movimenti', bloom: 'Bloom' };
for (const width of [375, 1440])
	test(`shared stack geometry does not depend on visiting Nutrition first at ${width}px`, async () => {
		const app = await startAuthenticatedStage();
		let browser;
		try {
			browser = await chromium.launch({ channel: 'chrome', headless: true });
			const findings = [];
			for (const route of Object.keys(routeLabels)) {
				const page = await browser.newPage({ viewport: { width, height: 900 }, colorScheme: 'dark' });
				page.setDefaultTimeout(7500);
				await app.authorize(page);
				await page.goto(app.url + '/#' + route);
				const cold = await stackMetrics(await openStack(page, route));
				await page.getByRole('link', { name: 'Nutrizione', exact: true }).click();
				await page.getByRole('heading', { name: 'Nutrizione', exact: true }).waitFor();
				await page.getByRole('link', { name: routeLabels[route], exact: true }).click();
				const warm = await stackMetrics(await openStack(page, route));
				findings.push({ route, cold, warm });
				await page.close();
			}
			console.log(JSON.stringify({ width, findings }, null, 2));
			for (const { route, cold, warm } of findings) {
				assert.deepEqual(cold, warm, `${route}: cold/warm geometry drift`);
				assert.equal(cold.display, 'grid');
				assert.equal(cold.gap, '16px');
				assert.equal(cold.minInlineSize, '0px');
			}
		} finally {
			await browser?.close();
			await app.close();
		}
	});

for (const width of [375, 1440])
	test(`Nutrition's own pre-existing stack style survives shared ownership at ${width}px`, async () => {
		const app = await startAuthenticatedStage();
		let browser;
		try {
			browser = await chromium.launch({ channel: 'chrome', headless: true });
			const page = await browser.newPage({ viewport: { width, height: 900 }, colorScheme: 'dark' });
			page.setDefaultTimeout(7500);
			await app.authorize(page);
			await page.goto(app.url + '/#nutrition');
			const stack = page.locator('.nutrition-stack[data-layout-group="diary"]');
			await stack.waitFor();
			const before = await stackMetrics(stack);
			console.log(JSON.stringify({ width, nutrition: before }));
			assert.equal(before.display, 'grid');
			assert.equal(before.gap, '16px');
			assert.equal(before.minInlineSize, '0px');
			await page.getByRole('link', { name: 'Salute', exact: true }).click();
			await page.getByRole('heading', { name: 'Salute e statistiche', exact: true }).waitFor();
			await page.getByRole('link', { name: 'Nutrizione', exact: true }).click();
			await stack.waitFor();
			assert.deepEqual(await stackMetrics(stack), before);
		} finally {
			await browser?.close();
			await app.close();
		}
	});
