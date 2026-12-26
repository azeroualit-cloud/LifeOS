import { navLink } from './helpers/navigation.mjs';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { chromium } from 'playwright';
import { startLocal } from '../../backend/finance-catalog/local/server.mjs';

test('Activities distinguishes no categories/tasks, orphan tasks, empty categories, and unavailable reads', async () => {
	const app = await startLocal();
	let browser;
	try {
		browser = await chromium.launch({ channel: 'chrome', headless: true });
		const page = await browser.newPage({ viewport: { width: 375, height: 812 } });
		page.setDefaultTimeout(5000);
		let mode = 'empty';
		let releaseRefresh;
		const refreshGate = new Promise((resolve) => {
			releaseRefresh = resolve;
		});
		await page.route(/\/api\/v2\/activities\?/, async (route) => {
			if (mode === 'loading') await refreshGate;
			if (mode === 'error') return route.fulfill({ status: 503, body: 'unavailable' });
			const response = await route.fetch();
			const json = await response.json();
			return route.fulfill({
				response,
				json: {
					...json,
					categories: mode === 'empty' || mode === 'orphan' ? [] : json.categories,
					tasks: mode === 'orphan' ? json.tasks : [],
				},
			});
		});
		await page.goto(app.url + '/#activities');
		const empty = page.getByText('Nessuna categoria configurata.', { exact: true });
		await page.getByRole('button', { name: 'Gestisci categorie', exact: true }).waitFor();
		await page.getByRole('button', { name: 'Gestisci categorie', exact: true }).click();
		await page.getByRole('button', { name: 'Nuova categoria attività', exact: true }).waitFor();
		// Existing create path remains reachable when the list is genuinely empty.
		await page.getByRole('button', { name: 'Nuova categoria attività', exact: true }).click();
		await page.getByLabel('Nome categoria attività', { exact: true }).waitFor();
		await page.getByRole('button', { name: 'Annulla', exact: true }).click();
		await empty.waitFor();
		await page.getByRole('button', { name: 'Nuova attività', exact: true }).waitFor();
		mode = 'loading';
		await page.getByRole('button', { name: 'Aggiorna', exact: true }).click();
		await page.getByText('Aggiornamento.', { exact: true }).waitFor();
		assert.equal(await empty.count(), 0, 'old empty result must not announce confirmed empty during refresh');
		mode = 'orphan';
		releaseRefresh();
		await page.getByText('Categoria non disponibile:', { exact: false }).first().waitFor();
		assert.equal(await page.getByText('Nessuna attività registrata.', { exact: true }).count(), 0);
		mode = 'categories';
		await page.getByRole('button', { name: 'Aggiorna', exact: true }).click();
		await page.getByText('Nessuna attività', { exact: true }).first().waitFor();
		await page.getByText('Nessuna attività registrata.', { exact: true }).waitFor();
		assert.equal(await empty.count(), 0);
		mode = 'error';
		await page.getByRole('button', { name: 'Aggiorna', exact: true }).click();
		await page.getByRole('alert').filter({ hasText: 'Dati non disponibili' }).waitFor();
		assert.equal(await empty.count(), 0);
		assert.equal(await page.getByText('Nessuna attività registrata.', { exact: true }).count(), 0);
		await navLink(page, 'Calendario');
		await page.getByRole('heading', { name: 'Calendario', exact: true }).waitFor();
		assert.equal(await empty.count(), 0);
	} finally {
		await browser?.close();
		await app.close();
	}
});
