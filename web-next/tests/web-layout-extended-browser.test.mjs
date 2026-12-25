import { test } from 'node:test';
import assert from 'node:assert/strict';
import { chromium } from 'playwright';
import { startLocal } from '../../backend/finance-catalog/local/server.mjs';

async function edit(page, changes) {
	await page.getByText('Personalizza vista', { exact: true }).click();
	await page.getByLabel('Densità vista').waitFor();
	await changes(page);
	const response = page.waitForResponse((r) => r.url().includes('/api/v2/settings/web-layout') && r.request().method() === 'POST');
	await page.getByRole('button', { name: 'Salva vista', exact: true }).click();
	assert.equal((await response).status(), 200);
	await page.getByText('Configurazione salvata.', { exact: true }).waitFor();
	await page.getByText('Personalizza vista', { exact: true }).click();
}
const visible = (p, name) => p.getByRole('heading', { name, exact: true }).count();
test('finance, health and activities layouts preserve controls and persist independently', async () => {
	const app = await startLocal();
	let b;
	try {
		b = await chromium.launch({ channel: 'chrome', headless: true });
		const p = await b.newPage({ viewport: { width: 1440, height: 950 } });
		p.setDefaultTimeout(5000);
		await p.goto(app.url + '/#overview');
		await p.getByRole('heading', { name: 'Patrimonio dei conti', exact: true }).waitFor();
		await edit(p, async (p) => {
			await p.getByLabel('Colonne Patrimonio e budget').selectOption('1');
			await p.getByLabel('Mostra Budget residuo', { exact: true }).uncheck();
		});
		await p.locator('[data-layout-group="balances"][data-web-columns="1"]').waitFor();
		assert.equal(await visible(p, 'Budget residuo'), 0);
		await p.reload();
		await p.locator('[data-layout-group="balances"][data-web-columns="1"]').waitFor();
		assert.equal(await visible(p, 'Budget residuo'), 0);
		assert.equal(await p.getByRole('button', { name: 'Aggiorna' }).count(), 1);
		await p.goto(app.url + '/#analysis');
		await p.getByRole('heading', { name: 'Riepilogo del periodo', exact: true }).waitFor();
		await edit(p, async (p) => await p.getByLabel('Mostra Riepilogo del periodo', { exact: true }).uncheck());
		assert.equal(await visible(p, 'Riepilogo del periodo'), 0);
		assert.equal(await visible(p, 'Periodo'), 1);
		await p.goto(app.url + '/#stats');
		await p.getByLabel('Indicatore').waitFor();
		await edit(p, async (p) => await p.getByLabel('Mostra Media osservata', { exact: true }).uncheck());
		await p.locator('.metric').getByText('Media osservata', { exact: true }).waitFor({ state: 'detached' });
		assert.equal(await p.locator('.metric').getByText('Media osservata', { exact: true }).count(), 0);
		assert.equal(await p.getByLabel('Indicatore').count(), 1);
		await p.goto(app.url + '/#activities');
		await p.getByRole('button', { name: 'Nuova attività', exact: true }).waitFor();
		await edit(p, async (p) => await p.getByLabel('Colonne Categorie attività').selectOption('1'));
		await p.locator('[data-layout-group="categories"][data-web-columns="1"]').waitFor();
		assert.equal(await p.getByRole('button', { name: 'Nuova attività', exact: true }).count(), 1);
		await p.goto(app.url + '/#bloom');
		await p.getByRole('button', { name: 'Nota esempio', exact: true }).waitFor();
		assert.ok(await p.locator('.bloom-list-preview').count());
		await edit(p, async (p) => await p.getByLabel('Mostra Anteprima nota', { exact: true }).uncheck());
		await p.locator('.bloom-list-preview').first().waitFor({ state: 'detached' });
		await p.getByRole('button', { name: 'Nota esempio', exact: true }).click();
		assert.equal(await p.getByLabel('Testo', { exact: true }).inputValue(), 'Testo lungo originale');
		await p.setViewportSize({ width: 320, height: 820 });
		assert.equal(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true);
	} finally {
		await b?.close();
		await app.close();
	}
});
