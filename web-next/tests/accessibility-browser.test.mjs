import { test } from 'node:test';
import assert from 'node:assert/strict';
import { chromium } from 'playwright';
import { startAuthenticatedStage } from './helpers/authenticated-stage.mjs';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url),
	axe = require.resolve('axe-core/axe.min.js');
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
test('axe checks every route in both color schemes for WCAG A/AA automated violations', async () => {
	const s = await startAuthenticatedStage();
	let browser;
	try {
		browser = await chromium.launch({ channel: 'chrome', headless: true });
		const page = await browser.newPage({ viewport: { width: 375, height: 812 }, reducedMotion: 'reduce' });
		page.setDefaultTimeout(10000);
		await s.authorize(page);
		await page.addInitScript({ path: axe });
		const violations = [],
			incomplete = [];
		for (const colorScheme of ['light', 'dark']) {
			await page.emulateMedia({ colorScheme });
			for (const route of routes) {
				await page.goto(s.url + '/?axe=' + colorScheme + '-' + route + '#' + route);
				await page.locator('main h1').waitFor();
				if (route === 'catalog') await page.getByText('Benzina', { exact: true }).waitFor();
				await page.waitForFunction(
					() => !Array.from(document.querySelectorAll('[role=status]')).some((e) => e.textContent?.startsWith('Aggiornamento')),
				);
				const result = await page.evaluate(async () =>
					window.axe.run({ runOnly: { type: 'tag', values: ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'] } }),
				);
				for (const v of result.violations)
					violations.push({
						route,
						colorScheme,
						id: v.id,
						impact: v.impact,
						nodes: v.nodes.map((n) => ({ target: n.target, summary: n.failureSummary })),
					});
				for (const v of result.incomplete) incomplete.push({ route, colorScheme, id: v.id, nodes: v.nodes.length });
			}
		}
		console.log('axe incomplete/manual review', JSON.stringify(incomplete));
		assert.deepEqual(violations, []);
	} finally {
		await browser?.close();
		await s.close();
	}
});
