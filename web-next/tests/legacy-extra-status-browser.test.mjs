import { test } from 'node:test';
import assert from 'node:assert/strict';
import { chromium } from 'playwright';
import { startLocal } from '../../backend/finance-catalog/local/server.mjs';
test('legacy expense status is explicit and updates both source and cycle in mobile Plans', async () => {
	const s = await startLocal();
	let browser;
	try {
		await s.DB.prepare(
			"INSERT INTO extraordinary(source_row,name,total,start_month,end_month,status,repeat_rule,payment_account) VALUES(2,'Legacy Cost',100,'2026-10','2026-12','Programmato','No','Trade Republic')",
		).run();
		await s.DB.prepare(
			"INSERT INTO extraordinary_cycles(id,extraordinary_source_row,start_month,end_month,total_cents,kind,status) VALUES(2,2,'2026-10','2026-12',10000,'expense','Programmato')",
		).run();
		browser = await chromium.launch({ channel: 'chrome', headless: true });
		const page = await browser.newPage({ viewport: { width: 320, height: 820 } });
		page.setDefaultTimeout(5000);
		await page.goto(s.url);
		await page.getByRole('link', { name: 'Finanza', exact: true }).click();
		await page.getByRole('link', { name: 'Piani', exact: true }).first().click();
		await page.getByRole('button', { name: 'Gestisci stati storici', exact: true }).click();
		await page.getByRole('button', { name: 'Modifica stato', exact: true }).click();
		await page.getByLabel('Nuovo stato storico', { exact: true }).selectOption('Annullato');
		assert.equal((await s.DB.prepare('SELECT status FROM extraordinary WHERE source_row=2').first()).status, 'Programmato');
		await page.getByRole('button', { name: 'Conferma stato storico', exact: true }).click();
		await page.getByText('Modifica salvata.', { exact: true }).waitFor();
		assert.equal((await s.DB.prepare('SELECT status FROM extraordinary WHERE source_row=2').first()).status, 'Annullato');
		assert.equal((await s.DB.prepare('SELECT status FROM extraordinary_cycles WHERE id=2').first()).status, 'Annullato');
		assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true);
	} finally {
		await browser?.close();
		await s.close();
	}
});
