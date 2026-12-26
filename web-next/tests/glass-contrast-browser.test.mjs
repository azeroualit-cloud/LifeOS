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
		await page.goto(s.url + '/?mobileNav=legacy');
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
				const controls = [...nav.querySelectorAll('a,button,select,.theme-control label > span')].map((e) => {
					const layers = [];
					for (let node = e; node && node !== nav; node = node.parentElement) layers.unshift(parse(getComputedStyle(node).backgroundColor));
					const composite = (under, above) => under.map((v, i) => v * (1 - (above[3] ?? 1)) + above[i] * (above[3] ?? 1));
					const fore = parse(getComputedStyle(e).color);
					const ratios = [0, 255].map((extreme) => contrast(fore, layers.reduce(composite, composite([extreme, extreme, extreme], bg))));
					return { label: e.getAttribute('aria-label') || e.textContent.trim(), worst: Math.min(...ratios) };
				});
				return { alpha, ink, bg, worst: Math.min(...worst), controls };
			});
			results.push({ colorScheme, ...result });
		}
		assert.deepEqual(
			results.filter((x) => x.worst < 4.5 || x.controls.some((c) => c.worst < 4.5)),
			[],
		);
	} finally {
		await browser?.close();
		await s.close();
	}
});
