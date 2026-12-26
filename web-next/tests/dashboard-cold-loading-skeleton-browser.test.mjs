import { test } from 'node:test';
import assert from 'node:assert/strict';
import { chromium } from 'playwright';
import { startAuthenticatedStage } from './helpers/authenticated-stage.mjs';

test('Dashboard cold load reserves honest noninteractive layout; refresh retains data and error does not imply empty', async () => {
	const stage = await startAuthenticatedStage();
	let browser, release;
	try {
		browser = await chromium.launch({ channel: 'chrome', headless: true });
		const page = await browser.newPage({ viewport: { width: 375, height: 812 }, reducedMotion: 'reduce' });
		await stage.authorize(page);
		page.setDefaultTimeout(7500);
		let hold = new Promise((resolve) => { release = resolve; });
		let error = false;
		await page.route('**/api/v2/dashboard?*', async (route) => {
			await hold;
			if (error) await route.fulfill({ status: 503, body: 'Unavailable' });
			else await route.continue();
		});
		await page.goto(stage.url + '/#dashboard?day=2026-10-15');
		await page.getByText('Aggiornamento.', { exact: true }).waitFor();
		const skeleton = page.locator('[data-dashboard-skeleton]');
		assert.equal(await skeleton.count(), 1, 'cold load must reserve screen geometry');
		assert.equal(await skeleton.getAttribute('aria-hidden'), 'true');
		assert.equal(await skeleton.locator('a,button,input,select,[tabindex],progress,[role=button]').count(), 0);
		assert.equal((await skeleton.textContent()).trim(), '', 'do not fabricate metric values or data');
		assert.equal(await page.locator('[data-dashboard-metric],.habit-row').count(), 0);
		for (const width of [320, 375, 1440, 2560]) {
			await page.setViewportSize({ width, height: 900 });
			assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true);
			assert.ok((await skeleton.boundingBox()).height > 100, 'geometry rather than a tiny decoration');
		}
		release();
		await page.locator('[data-dashboard-metric]').first().waitFor();
		assert.equal(await skeleton.count(), 0);
		const before = await page.locator('[data-dashboard-metric]').allTextContents();
		const refresh = page.getByRole('button', { name: 'Aggiorna', exact: true });
		hold = new Promise((resolve) => { release = resolve; });
		error = true;
		await refresh.click();
		await page.getByText('Aggiornamento.', { exact: true }).waitFor();
		assert.equal(await skeleton.count(), 0, 'same-key refresh must retain actual content');
		assert.deepEqual(await page.locator('[data-dashboard-metric]').allTextContents(), before);
		release();
		await page.getByText('Dati non disponibili. Riprova.', { exact: true }).waitFor();
		assert.equal(await skeleton.count(), 0);
		assert.equal(await page.locator('[data-dashboard-metric]').count(), 0);
		assert.equal(await page.getByText('Nessuna abitudine prevista.', { exact: true }).count(), 0);
		error = false;
		await refresh.click();
		await page.locator('[data-dashboard-metric]').first().waitFor();
		assert.equal(await skeleton.count(), 0);
	} finally {
		release?.();
		await browser?.close();
		await stage.close();
	}
});
