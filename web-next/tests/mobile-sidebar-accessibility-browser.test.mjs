import { test } from 'node:test';
import assert from 'node:assert/strict';
import { chromium } from 'playwright';
import { createRequire } from 'node:module';
import { startAuthenticatedStage } from './helpers/authenticated-stage.mjs';
const axe = createRequire(import.meta.url).resolve('axe-core/axe.min.js');
test('mobile navigation drawer uses accessible name, modal keyboard containment and AA contrast in both themes', async () => {
	const stage = await startAuthenticatedStage();
	let browser;
	try {
		browser = await chromium.launch({ channel: 'chrome', headless: true });
		const violations = [];
		for (const width of [320, 375])
			for (const colorScheme of ['light', 'dark']) {
				const page = await browser.newPage({ viewport: { width, height: 812 }, colorScheme, reducedMotion: 'reduce' });
				await stage.authorize(page);
				await page.addInitScript({ path: axe });
				await page.goto(stage.url + '/#nutrition');
				await page.getByRole('heading', { name: 'Nutrizione', exact: true }).waitFor();
				const button = page.getByRole('button', { name: 'Menu, apri navigazione', exact: true });
				await button.focus();
				await button.press('Enter');
				const drawer = page.getByRole('dialog', { name: 'Navigazione LifeOS' });
				await drawer.waitFor();
				const result = await page.evaluate(() =>
					window.axe.run({ runOnly: { type: 'tag', values: ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'] } }),
				);
				violations.push(...result.violations.map((v) => ({ width, colorScheme, id: v.id, nodes: v.nodes.map((n) => n.target) })));
				for (let i = 0; i < 20; i++) {
					await page.keyboard.press('Tab');
					assert.ok(
						await page.evaluate(
							() => document.activeElement?.closest('.mobile-sidebar-dialog') !== null || document.activeElement === document.body,
						),
					);
				}
				await page.keyboard.press('Escape');
				await drawer.waitFor({ state: 'hidden' });
				assert.equal(await button.evaluate((e) => document.activeElement === e), true);
				await page.close();
			}
		assert.deepEqual(violations, []);
	} finally {
		await browser?.close();
		await stage.close();
	}
});
