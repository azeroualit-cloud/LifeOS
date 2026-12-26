import { test } from 'node:test';
import assert from 'node:assert/strict';
import { chromium } from 'playwright';
import { startAuthenticatedStage } from './helpers/authenticated-stage.mjs';
import {
	seedCatalog,
	longGroup,
	longCategory,
	archivedGroup,
	archivedCategory,
} from '../../backend/finance-catalog/tests/catalog-layout-fixture.mjs';

test('category groups and guide destinations have priority and accessible geometry', async () => {
	const stage = await startAuthenticatedStage();
	let browser;
	try {
		await seedCatalog(stage.DB);
		browser = await chromium.launch({ channel: 'chrome', headless: true });
		const page = await browser.newPage({ viewport: { width: 375, height: 900 }, reducedMotion: 'reduce' });
		await stage.authorize(page);
		await page.goto(stage.url + '/#catalog');
		await page.getByText(longCategory, { exact: true }).waitFor();
		await page.getByRole('button', { name: 'Nuovo gruppo', exact: true }).and(page.locator('button:enabled')).waitFor();
		const grid = page.locator('main > .catalog-grid');
		const before = await stage.DB.prepare('SELECT * FROM finance_categories_v2 ORDER BY id').all();
		const revision = page.getByText(/^Revisione \d+$/);
		for (const width of [320, 375, 1440, 2560]) {
			await page.setViewportSize({ width, height: 900 });
			const header = await page.locator('main > header').boundingBox();
			const groups = await grid.boundingBox();
			assert.ok(groups.y - header.y - header.height <= 18, 'idle status and metadata must not consume primary space');
			assert.ok((await revision.boundingBox()).y >= groups.y + groups.height, 'revision belongs below groups');
			assert.equal(await page.locator('main > [role=status]').count(), 1, 'live region stays mounted');
			assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true);
		}
		await grid.getByRole('heading', { name: longGroup, exact: true }).waitFor();
		const archived = grid.locator('.panel').filter({ has: page.getByRole('heading', { name: archivedGroup, exact: true }) });
		await archived.getByText(archivedCategory, { exact: false }).waitFor();
		assert.equal(await archived.getByRole('button', { name: 'Modifica', exact: true }).isDisabled(), true);
		assert.deepEqual(await stage.DB.prepare('SELECT * FROM finance_categories_v2 ORDER BY id').all(), before);
		await page.goto(stage.url + '/#guide');
		await page.getByRole('heading', { name: 'Guida', exact: true }).waitFor();
		const links = page.locator('main > .catalog-grid .panel > a');
		for (const width of [320, 375, 1440, 2560]) {
			await page.setViewportSize({ width, height: 900 });
			const geometry = await links.evaluateAll((es) =>
				es.map((e) => {
					const r = e.getBoundingClientRect(),
						panel = e.parentElement.getBoundingClientRect();
					return {
						name: e.textContent,
						href: e.getAttribute('href'),
						w: r.width,
						h: r.height,
						panelY: panel.y,
						bottomInset: panel.bottom - r.bottom,
					};
				}),
			);
			assert.deepEqual(
				geometry.map((g) => g.href),
				['#dashboard', '#overview', '#nutrition', '#bloom', '#alerts'],
			);
			assert.ok(
				geometry.every((g) => g.w >= 44 && g.h >= 44 && g.bottomInset >= 0),
				'navigation links are touch sized',
			);
			const firstRow = geometry.filter((g) => Math.abs(g.panelY - geometry[0].panelY) < 1);
			assert.ok(
				firstRow.every((g) => Math.abs(g.bottomInset - firstRow[0].bottomInset) < 1),
				'guide links align at the bottom of their cards',
			);
			assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true);
		}
		await links.first().focus();
		await page.keyboard.press('Enter');
		await page.getByRole('heading', { name: 'Dashboard', exact: true }).waitFor();
	} finally {
		await browser?.close();
		await stage.close();
	}
});
