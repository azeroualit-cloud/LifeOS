import { test } from 'node:test';
import assert from 'node:assert/strict';
import { chromium } from 'playwright';
import { startAuthenticatedStage } from './helpers/authenticated-stage.mjs';

const cases = [
	{
		id: 'nutrition',
		hash: 'nutrition?day=2026-10-15',
		endpoint: 'nutrition/day',
		value: '[data-layout-value]',
		absent: 'Nessuna voce registrata.',
		panel: '[data-diary-entry]',
	},
	{
		id: 'overview',
		hash: 'overview',
		endpoint: 'finance/overview',
		value: '[data-finance-flow]',
		absent: 'Flussi non disponibili.',
		panel: '[data-overview-total]',
	},
	{
		id: 'budget',
		hash: 'budget',
		endpoint: 'finance/budget',
		value: '[data-budget-value]',
		absent: 'Nessun piano registrato.',
		panel: '.budget-number',
	},
];

for (const screen of cases) {
	test(screen.id + ' cold data load reserves noninteractive geometry, same-key refresh retains values, failure is not empty', async () => {
		const stage = await startAuthenticatedStage();
		let browser, release;
		try {
			browser = await chromium.launch({ channel: 'chrome', headless: true });
			const page = await browser.newPage({ viewport: { width: 375, height: 900 }, reducedMotion: 'reduce' });
			page.setDefaultTimeout(7500);
			await stage.authorize(page);
			let hold = new Promise((resolve) => {
				release = resolve;
			});
			let fail = false;
			await page.route('**/api/v2/' + screen.endpoint + '?*', async (route) => {
				await hold;
				if (fail) await route.fulfill({ status: 503, body: 'Unavailable' });
				else await route.continue();
			});
			await page.goto(stage.url + '/#' + screen.hash);
			await page.getByText(/^Aggiornamento(?:\.|\u2026)$/).waitFor();
			const skeleton = page.locator('[data-cold-skeleton="' + screen.id + '"]');
			assert.equal(await skeleton.count(), 1, 'cold load must reserve screen geometry');
			assert.equal(await skeleton.getAttribute('aria-hidden'), 'true');
			assert.equal(await skeleton.locator('a,button,input,select,[tabindex],progress,[role=button]').count(), 0);
			assert.equal((await skeleton.textContent()).trim(), '', 'do not fabricate metric labels or values');
			assert.equal(await page.locator(screen.value + ',' + screen.panel).count(), 0);
			assert.equal(await page.getByText(screen.absent, { exact: true }).count(), 0);
			for (const width of [320, 375, 1440, 2560]) {
				await page.setViewportSize({ width, height: 900 });
				assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true);
				assert.ok((await skeleton.boundingBox()).height > 100, 'geometry rather than a tiny decoration');
			}
			release();
			await page.locator(screen.value).first().waitFor();
			assert.equal(await skeleton.count(), 0);
			const before = await page.locator(screen.value).allTextContents();
			const refresh = page.getByRole('button', { name: 'Aggiorna', exact: true });
			hold = new Promise((resolve) => {
				release = resolve;
			});
			fail = true;
			await refresh.click();
			await page.getByText(/^Aggiornamento(?:\.|\u2026)$/).waitFor();
			assert.equal(await skeleton.count(), 0);
			assert.deepEqual(await page.locator(screen.value).allTextContents(), before);
			release();
			await page.getByText('Dati non disponibili. Riprova.', { exact: true }).waitFor();
			assert.equal(await skeleton.count(), 0);
			assert.equal(await page.locator(screen.value).count(), 0);
			assert.equal(await page.getByText(screen.absent, { exact: true }).count(), 0);
			fail = false;
			await refresh.click();
			await page.locator(screen.value).first().waitFor();
			assert.equal(await skeleton.count(), 0);
		} finally {
			release?.();
			await browser?.close();
			await stage.close();
		}
	});
}
