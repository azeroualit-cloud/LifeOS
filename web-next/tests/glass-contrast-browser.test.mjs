import { test } from 'node:test';
import assert from 'node:assert/strict';
import { chromium } from 'playwright';
import { startLocal } from '../../backend/finance-catalog/local/server.mjs';
test('floating nav ink remains AA under conservative black/white backdrop extremes', async () => {
	const s = await startLocal();
	let browser;
	try {
		browser = await chromium.launch({ channel: 'chrome', headless: true });
		const page = await browser.newPage({ viewport: { width: 375, height: 812 }, reducedMotion: 'reduce' });
		page.setDefaultTimeout(5000);
		await page.goto(s.url);
		await page.locator('nav[data-lifeos-glass-role="floating"]').waitFor();
		const results = [];
		for (const colorScheme of ['light', 'dark']) {
			await page.emulateMedia({ colorScheme });
			const result = await page.evaluate(() => {
				const nav = document.querySelector('.navigation'),
					link = nav.querySelector('a:not([aria-current])');
				const parse = (s) => s.match(/[\d.]+/g).map(Number);
				const bg = parse(getComputedStyle(nav).backgroundColor),
					ink = parse(getComputedStyle(link).color);
				const alpha = bg[3] ?? 1,
					lum = (c) =>
						c
							.slice(0, 3)
							.map((v) => v / 255)
							.map((v) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4))
							.reduce((a, v, i) => a + v * [0.2126, 0.7152, 0.0722][i], 0);
				const contrast = (a, b) => (Math.max(lum(a), lum(b)) + 0.05) / (Math.min(lum(a), lum(b)) + 0.05);
				const worst = [0, 255].map((extreme) =>
					contrast(
						ink,
						bg.slice(0, 3).map((v) => v * alpha + extreme * (1 - alpha)),
					),
				);
				return { alpha, ink, bg, worst: Math.min(...worst) };
			});
			results.push({ colorScheme, ...result });
		}
		assert.deepEqual(
			results.filter((x) => x.worst < 4.5),
			[],
		);
	} finally {
		await browser?.close();
		await s.close();
	}
});
