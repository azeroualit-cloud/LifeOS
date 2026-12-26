import { togglePrivacy } from './helpers/navigation.mjs';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { chromium } from 'playwright';
import { startLocal } from '../../backend/finance-catalog/local/server.mjs';
test('Budget residual uses positive or negative semantic color only for a complete known unmasked value', async () => {
	const app = await startLocal();
	let browser;
	try {
		browser = await chromium.launch({ channel: 'chrome', headless: true });
		const p = await browser.newPage({ viewport: { width: 375, height: 900 }, reducedMotion: 'reduce' });
		await p.goto(app.url + '/#budget');
		await p.getByLabel('Mese', { exact: true }).fill('2026-10');
		const residual = p.locator('[data-budget-value=remaining]');
		await p.getByText('Reddito non disponibile', { exact: true }).waitFor();
		assert.equal(await residual.getAttribute('data-value-tone'), 'neutral');
		await app.DB.batch([
			app.DB.prepare(
				"INSERT INTO movements(source_row,category,amount,actual_date,account,status,movement_type) VALUES(2,'Stipendio',1200,'2026-10-10','Trade Republic','Eseguito','Entrata')",
			),
			app.DB.prepare("INSERT INTO finance_movement_category_v2 VALUES('synthetic',2,'salary','Stipendio','manual',1)"),
		]);
		await p.getByRole('button', { name: 'Aggiorna', exact: true }).click();
		await residual.getByLabel('615,00 €', { exact: true }).waitFor();
		assert.equal(await residual.getAttribute('data-value-tone'), 'positive');
		await app.DB.prepare('UPDATE movements SET amount=100 WHERE source_row=2').run();
		await p.getByRole('button', { name: 'Aggiorna', exact: true }).click();
		await residual.getByLabel('-485,00 €', { exact: true }).waitFor();
		assert.equal(await residual.getAttribute('data-value-tone'), 'negative');
		await togglePrivacy(p);
		assert.equal(await residual.getAttribute('data-value-tone'), 'neutral');
		await p.close();
	} finally {
		await browser?.close();
		await app.close();
	}
});
