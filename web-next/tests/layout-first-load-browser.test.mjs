import { test } from 'node:test';
import assert from 'node:assert/strict';
import { chromium } from 'playwright';
import { startLocal } from '../../backend/finance-catalog/local/server.mjs';

for (const [view, endpoint, content] of [
	['dashboard', '/api/v2/dashboard', '.dashboard-metrics'],
	['nutrition', '/api/v2/nutrition/day', '.nutrition-macros'],
])
	test(view + ' trailing layout settings wait for primary first read and keep an open draft after settlement', async () => {
		const app = await startLocal();
		let browser, release;
		try {
			browser = await chromium.launch({ channel: 'chrome', headless: true });
			const page = await browser.newPage({ viewport: { width: 375, height: 812 }, reducedMotion: 'reduce' });
			page.setDefaultTimeout(5000);
			const pref = page.waitForResponse(
				(r) => r.url().includes('/api/v2/settings/web-layout?page=' + view) && r.request().method() === 'GET',
			);
			const hold = new Promise((resolve) => {
				release = resolve;
			});
			let first = true,
				failed = false;
			await page.route('**' + endpoint + '?*', async (route) => {
				if (first) {
					first = false;
					await hold;
				} else if (failed) {
					await route.fulfill({ status: 503, contentType: 'application/json', body: '{}' });
					return;
				}
				await route.continue();
			});
			await page.goto(app.url + '/#' + view);
			await page.getByText('Aggiornamento.', { exact: true }).waitFor();
			assert.equal((await pref).status(), 200);
			await page.evaluate(() => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve))));
			const settings = page.locator('main > details.web-layout-settings');
			assert.equal(await settings.count(), 0, 'trailing control must not paint before first primary read settles');
			release();
			await page.locator(content).waitFor();
			const summary = settings.locator('summary');
			await summary.focus();
			await page.keyboard.press('Enter');
			const density = page.getByLabel(/Densit.*vista/);
			await density.selectOption('compact');
			const original = await settings.elementHandle();
			failed = true;
			await page.getByRole('button', { name: 'Aggiorna', exact: true }).click();
			await page.getByText('Dati non disponibili. Riprova.', { exact: true }).waitFor();
			assert.equal(await settings.evaluate((e, old) => e === old, original), true);
			assert.equal(await density.inputValue(), 'compact');
			assert.equal(await settings.getAttribute('open'), '');
			failed = false;
			await page.getByRole('button', { name: 'Aggiorna', exact: true }).click();
			await page.locator(content).waitFor();
			assert.equal(await density.inputValue(), 'compact');
			assert.equal(await settings.evaluate((e, old) => e === old, original), true);
			const post = page.waitForResponse(
				(r) => r.url().includes('/api/v2/settings/web-layout?page=' + view) && r.request().method() === 'POST',
			);
			await page.getByRole('button', { name: 'Salva vista', exact: true }).click();
			assert.equal((await post).status(), 200);
			await page.getByText('Configurazione salvata.', { exact: true }).waitFor();
			await page.reload();
			await page.locator(content).waitFor();
			assert.equal(await page.locator(content).getAttribute('data-web-density'), 'compact');
			// Cold first error still exposes configuration and ordinary primary retry.
			failed = true;
			await page.reload();
			await page.getByText('Dati non disponibili. Riprova.', { exact: true }).waitFor();
			await settings.locator('summary').waitFor();
			failed = false;
			await page.getByRole('button', { name: 'Aggiorna', exact: true }).click();
			await page.locator(content).waitFor();
			assert.equal(await page.locator(content).getAttribute('data-web-density'), 'compact');
		} finally {
			release?.();
			await browser?.close();
			await app.close();
		}
	});
