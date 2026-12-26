import { test } from 'node:test';
import assert from 'node:assert/strict';
import { chromium } from 'playwright';
import { startAuthenticatedStage } from './helpers/authenticated-stage.mjs';

const geometry = (e) => {
	const r = e.getBoundingClientRect();
	return { x: r.x, y: r.y, w: r.width, h: r.height, right: r.right, bottom: r.bottom };
};
test('Finance prioritizes net flow and keeps contextual trends adjacent on wide screens without losing filters or missing-data cues', async () => {
	const s = await startAuthenticatedStage();
	let browser;
	try {
		browser = await chromium.launch({ channel: 'chrome', headless: true });
		for (const width of [375, 1440]) {
			const page = await browser.newPage({ viewport: { width, height: 900 }, reducedMotion: 'reduce' });
			page.setDefaultTimeout(5000);
			await s.authorize(page);
			await page.goto(s.url + '/#overview');
			await page.getByRole('heading', { name: 'Flussi di cassa del mese' }).waitFor();
			const flow = page.locator('.panel').filter({ has: page.getByRole('heading', { name: 'Flussi di cassa del mese' }) });
			await flow.getByText('Saldo netto', { exact: true }).waitFor();
			const metrics = await flow
				.locator('.metric')
				.evaluateAll((nodes) =>
					nodes.map((e) => ({
						label: e.querySelector('span').textContent,
						size: parseFloat(getComputedStyle(e.querySelector('strong')).fontSize),
					})),
				);
			assert.ok(metrics.find((n) => n.label === 'Saldo netto').size > metrics.find((n) => n.label === 'Entrate').size);
			const actions = await flow.locator('.finance-links a').evaluateAll((nodes) =>
				nodes.map((e) => {
					const r = e.getBoundingClientRect();
					return { w: r.width, h: r.height };
				}),
			);
			assert.equal(actions.length, 3);
			assert.ok(actions.every((a) => a.w >= 44 && a.h >= 44));
			if (width > 1000)
				assert.ok(
					actions.every((a) => a.w < 200),
					'short labels do not need giant buttons',
				);
			await page.getByText('Budget non disponibile', { exact: true }).waitFor();
			await flow.getByRole('link', { name: 'Analisi', exact: true }).click();
			await page.getByRole('heading', { name: 'Analisi', exact: true }).waitFor();
			await page.getByRole('heading', { name: 'Riepilogo del periodo' }).waitFor();
			const chart = page.locator('[data-analysis-section="trend"]'),
				summary = page.locator('[data-analysis-section="summary"]');
			await chart.waitFor();
			const a = await chart.evaluate(geometry),
				b = await summary.evaluate(geometry);
			if (width > 1000) {
				assert.ok(Math.abs(a.y - b.y) < 1 && a.right <= b.x && a.w > b.w, 'trend and totals share one readable row');
			} else assert.ok(b.y >= a.bottom, 'mobile retains reading sequence');
			assert.equal(await page.getByLabel('Categoria', { exact: true }).count(), 1);
			assert.equal(await page.getByLabel('Periodo', { exact: true }).count(), 1);
			assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true);
			await page.close();
		}
	} finally {
		await browser?.close();
		await s.close();
	}
});
