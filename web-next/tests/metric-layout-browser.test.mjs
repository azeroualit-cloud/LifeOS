import { test } from 'node:test';
import assert from 'node:assert/strict';
import { chromium } from 'playwright';
import { startLocal } from '../../backend/finance-catalog/local/server.mjs';
test('metric labels and amounts share stacked geometry, mobile nutrition navigation uses available width without squeezing labels', async () => {
	const s = await startLocal();
	let browser;
	try {
		browser = await chromium.launch({ channel: 'chrome', headless: true });
		const page = await browser.newPage({ viewport: { width: 1440, height: 940 }, reducedMotion: 'reduce' });
		page.setDefaultTimeout(5000);
		await page.goto(s.url + '/#overview');
		await page.getByText('Flussi di cassa del mese', { exact: true }).waitFor();
		const metrics = await page.locator('.metric-grid > div').evaluateAll((rows) =>
			rows.map((r) => {
				const label = r.firstElementChild,
					value = r.querySelector('strong');
				const a = label.getBoundingClientRect(),
					b = value.getBoundingClientRect();
				return {
					label: label.textContent,
					vertical: b.top >= a.bottom + 2,
					aligned: Math.abs(a.x - b.x) <= 1,
					font: parseFloat(getComputedStyle(value).fontSize),
				};
			}),
		);
		assert.ok(metrics.length >= 7);
		assert.deepEqual(
			metrics.filter((m) => !m.vertical || !m.aligned || m.font < 18),
			[],
		);
		// Programmatic heading focus remains for screen-reader navigation without
		// drawing a distracting rectangle around static heading content.
		assert.equal(await page.locator('h1').evaluate((e) => getComputedStyle(e).outlineStyle), 'none');
		for (const width of [320, 375]) {
			await page.setViewportSize({ width, height: 812 });
			await page.goto(s.url + '/#nutrition');
			await page.getByRole('heading', { name: 'Nutrizione', exact: true }).waitFor();
			const group = page.getByRole('group', { name: 'Vista nutrizione' });
			const info = await group.locator('button').evaluateAll((bs) =>
				bs.map((b) => {
					const r = b.getBoundingClientRect();
					const text = document.createRange();
					text.selectNodeContents(b);
					const t = text.getBoundingClientRect();
					return {
						x: r.x,
						y: r.y,
						w: r.width,
						h: r.height,
						labelFits: t.left >= r.left && t.right <= r.right && t.top >= r.top && t.bottom <= r.bottom,
					};
				}),
			);
			const rowCounts = [...new Set(info.map((b) => Math.round(b.y)))].map((y) => info.filter((b) => Math.round(b.y) === y).length);
			// The quality-bar update deliberately uses one row when all four labels fit.
			assert.deepEqual(rowCounts, width === 320 ? [2, 2] : [4]);
			assert.ok(info.every((b) => b.h >= 44 && b.w >= 44 && b.labelFits));
			if (width === 320) assert.ok(info.every((b) => Math.abs(b.w - info[0].w) < 1));
			assert.deepEqual(await group.locator('button').allTextContents(), ['Diario', 'Statistiche', 'Catalogo alimenti', 'Obiettivi']);
			assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true);
		}
	} finally {
		await browser?.close();
		await s.close();
	}
});
