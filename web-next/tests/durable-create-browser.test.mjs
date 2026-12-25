import { test } from 'node:test';
import assert from 'node:assert/strict';
import { chromium } from 'playwright';
import { startAuthenticatedStage } from './helpers/authenticated-stage.mjs';

test('lost create receipt survives a closed tab and explicit retry creates no duplicate debit', async () => {
	const app = await startAuthenticatedStage();
	let browser;
	try {
		browser = await chromium.launch({ channel: 'chrome', headless: true });
		const context = await browser.newContext({extraHTTPHeaders:{authorization:'Basic '+Buffer.from('nas:'+app.password).toString('base64')}});
		let page = await context.newPage();
		page.setDefaultTimeout(7500);
		await page.goto(app.url + '/#movements');
		await page.getByRole('button', { name: 'Nuovo movimento', exact: true }).click();
		await page.getByLabel('Descrizione', { exact: true }).fill('Receipt recovery fixture');
		await page.getByLabel('Importo', { exact: true }).fill('12,34');
		await page.getByLabel('Categoria movimento', { exact: true }).selectOption('service');
		const second = await context.newPage();
		second.setDefaultTimeout(7500);
		await second.goto(app.url + '/#movements');
		await second.getByRole('button', { name: 'Nuovo movimento', exact: true }).click();
		await second.getByLabel('Descrizione', { exact: true }).fill('Different tab draft');
		await second.getByLabel('Importo', { exact: true }).fill('99');
		await second.getByLabel('Categoria movimento', { exact: true }).selectOption('service');
		let competingPosts = 0;
		await second.route('**/api/v2/finance/movements/create', async (route) => {
			competingPosts++;
			await route.continue();
		});
		let sent;
		await page.route('**/api/v2/finance/movements/create', async (route) => {
			sent = route.request().postDataJSON();
			const response = await route.fetch();
			assert.equal(response.status(), 200);
			await route.abort();
		});
		await page.getByRole('button', { name: 'Registra movimento', exact: true }).click();
		await page.getByRole('button', { name: 'Riprova registrazione', exact: true }).waitFor();
		await page.close();
		await second.getByRole('button', { name: 'Registra movimento', exact: true }).click();
		await second.getByText('Salvataggio aperto in un’altra scheda.', { exact: false }).waitFor();
		assert.equal(competingPosts, 0);
		assert.equal(await second.getByLabel('Descrizione', { exact: true }).inputValue(), 'Different tab draft');
		await second.close();
		const changedScope = await context.newPage();
		changedScope.setDefaultTimeout(7500);
		await changedScope.route('**/api/v2/finance/movements?*', async (route) => {
			const response = await route.fetch();
			const json = await response.json();
			json.clientScope = 'a'.repeat(64);
			await route.fulfill({ response, json });
		});
		await changedScope.goto(app.url + '/#movements');
		await changedScope.getByRole('alert').filter({hasText:'Impossibile verificare'}).waitFor();
		assert.equal(await changedScope.getByRole('button',{name:'Nuovo movimento',exact:true}).isEnabled(),false);
		assert.equal(await changedScope.getByRole('button', { name: 'Riprova registrazione', exact: true }).count(), 0);
		await changedScope.close();
		page = await context.newPage();
		page.setDefaultTimeout(7500);
		const requests = [];
		await page.route('**/api/v2/finance/movements/create', async (route) => {
			requests.push(route.request().postDataJSON());
			await route.continue();
		});
		await page.goto(app.url + '/#movements');
		const retry = page.getByRole('button', { name: 'Riprova registrazione', exact: true });
		await retry.waitFor();
		assert.equal(requests.length, 0);
		await retry.click();
		await retry.waitFor({ state: 'detached' });
		assert.deepEqual(requests, [sent]);
		assert.equal((await app.DB.prepare("SELECT count(*) n FROM movements WHERE description='Receipt recovery fixture'").first()).n, 1);
		assert.equal((await app.DB.prepare('SELECT count(*) n FROM finance_ledger_create_receipts_v2').first()).n, 1);
		assert.equal(
			(
				await app.DB.prepare(
					"SELECT count(*) n FROM account_balance_events WHERE movement_source_row IN (SELECT source_row FROM movements WHERE description='Receipt recovery fixture')",
				).first()
			).n,
			1,
		);
		await page.close();
		page = await context.newPage();
		await page.goto(app.url + '/#movements');
		await page.getByRole('button', { name: 'Nuovo movimento', exact: true }).waitFor();
		assert.equal(await page.getByRole('button', { name: 'Riprova registrazione', exact: true }).count(), 0);
	} finally {
		await browser?.close();
		await app.close();
	}
});
