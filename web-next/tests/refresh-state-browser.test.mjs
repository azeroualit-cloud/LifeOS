import { test } from 'node:test';
import assert from 'node:assert/strict';
import { chromium, webkit } from 'playwright';
import { startAuthenticatedStage } from './helpers/authenticated-stage.mjs';
for (const engine of [chromium, webkit])
	test(engine.name() + ' refresh announces only an actual read without moving the date field', async () => {
		const stage = await startAuthenticatedStage();
		let browser, release;
		try {
			browser = await engine.launch(engine === chromium ? { channel: 'chrome' } : {});
			const p = await browser.newPage({ viewport: { width: 375, height: 812 }, reducedMotion: 'reduce' });
			await stage.authorize(p);
			p.setDefaultTimeout(6000);
			const wait = new Promise((resolve) => {
				release = resolve;
			});
			await p.goto(stage.url + '/#dashboard');
			await p.locator('.dashboard-metrics').waitFor();
			const refresh = p.getByRole('button', { name: 'Aggiorna', exact: true });
			const box = await refresh.boundingBox();
			await p.route('**/api/v2/dashboard*', async (route) => {
				await wait;
				await route.continue();
			});
			const req = p.waitForRequest('**/api/v2/dashboard*');
			await refresh.click();
			await req;
			await p.locator('.page-header button:disabled').first().waitFor();
			assert.equal(await refresh.getAttribute('aria-busy'), 'true');
			assert.deepEqual(await refresh.boundingBox(), box);
			assert.equal(await refresh.evaluate((e) => getComputedStyle(e, '::after').animationName), 'none');
			release();
			await p.locator('.page-header button:enabled').first().waitFor();
			assert.notEqual(await refresh.getAttribute('aria-busy'), 'true');
			assert.deepEqual(await refresh.boundingBox(), box);
		} finally {
			release?.();
			await browser?.close();
			await stage.close();
		}
	});
