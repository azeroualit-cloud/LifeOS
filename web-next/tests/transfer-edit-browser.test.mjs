import { test } from 'node:test';
import assert from 'node:assert/strict';
import { chromium } from 'playwright';
import { startAuthenticatedStage } from './helpers/authenticated-stage.mjs';
import { romeDay } from '../../backend/common/civil-date.mjs';
test('mobile transfer edit and confirmed delete operate on both rows and tell the user', async () => {
	const app = await startAuthenticatedStage();
	let browser;
	try {
		const db = app.DB,
			day = romeDay();
		await db
			.prepare(
				"INSERT INTO finance_category_groups_v2(account_id,id,name,sort_order) VALUES('synthetic','fixture-transfer-group','Trasferimenti',20)",
			)
			.run();
		await db
			.prepare(
				"INSERT INTO finance_categories_v2(account_id,id,group_id,name,normalized_name,kind,sort_order) VALUES('synthetic','fixture-transfer','fixture-transfer-group','Trasferimento','trasferimento','transfer',1)",
			)
			.run();
		for (const [id, amount, account, counterpart, name] of [
			[11, -50, 'Trade Republic', 'Revolut', 'Transfer fixture sent'],
			[12, 50, 'Revolut', 'Trade Republic', 'Transfer fixture received'],
		]) {
			await db
				.prepare(
					"INSERT INTO movements(source_row,category,amount,actual_date,account,status,movement_type,counterparty_account,source_name,transfer_id,description) VALUES(?,'Altro',?,? ,?,'Eseguito','Trasferimento',?,'App 4.0','PAIR-FIXTURE',?)",
				)
				.bind(id, amount, day, account, counterpart, name)
				.run();
			await db
				.prepare("INSERT INTO finance_movement_category_v2 VALUES('synthetic',?,'fixture-transfer','Altro','manual',1)")
				.bind(id)
				.run();
		}
		browser = await chromium.launch({ channel: 'chrome', headless: true });
		const page = await browser.newPage({ viewport: { width: 375, height: 812 } });
		page.setDefaultTimeout(7500);
		await app.authorize(page);await page.goto(app.url + '/#movements');
		const row = page.getByRole('listitem').filter({ hasText: 'Transfer fixture sent' });
		await row.getByRole('button', { name: 'Modifica movimento', exact: true }).click();
		await page.getByText('Importo e data verranno aggiornati su entrambe le registrazioni.', { exact: false }).waitFor();
		await page.getByLabel('Importo modifica').fill('65');
		await page.getByRole('button', { name: 'Salva movimento', exact: true }).click();
		await page.getByRole('heading', { name: 'Modifica movimento' }).waitFor({ state: 'detached' });
		assert.deepEqual((await db.prepare('SELECT amount FROM movements WHERE source_row IN (11,12) ORDER BY source_row').all()).results, [
			{ amount: -65 },
			{ amount: 65 },
		]);
		await row.getByRole('button', { name: 'Modifica movimento', exact: true }).click();
		await page.getByRole('button', { name: 'Elimina movimento', exact: true }).click();
		await page.getByText('Verranno eliminate entrambe le registrazioni del trasferimento.', { exact: false }).waitFor();
		await page.getByRole('button', { name: 'Conferma eliminazione', exact: true }).click();
		await row.waitFor({ state: 'detached' });
		assert.equal((await db.prepare('SELECT count(*) n FROM movements WHERE source_row IN (11,12)').first()).n, 0);
		assert.equal((await db.prepare('SELECT count(*) n FROM account_balance_events WHERE movement_source_row IN (11,12)').first()).n, 6);
	} finally {
		await browser?.close();
		await app.close();
	}
});
