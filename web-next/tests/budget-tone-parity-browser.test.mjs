import { test } from 'node:test';
import assert from 'node:assert/strict';
import { chromium } from 'playwright';
import { startLocal } from '../../backend/finance-catalog/local/server.mjs';
test('The same complete budget amount uses the same semantic tone in Dashboard, Overview and Budget', async () => {
	const app = await startLocal();
	let b;
	try {
		await app.DB.batch([
			app.DB.prepare(
				"INSERT INTO movements(source_row,category,amount,actual_date,account,status,movement_type) VALUES(2,'Stipendio',1200,'2026-10-10','Trade Republic','Eseguito','Entrata')",
			),
			app.DB.prepare("INSERT INTO finance_movement_category_v2 VALUES('synthetic',2,'salary','Stipendio','manual',1)"),
		]);
		b = await chromium.launch({ channel: 'chrome', headless: true });
		const p = await b.newPage({ viewport: { width: 375, height: 900 }, reducedMotion: 'reduce' });
		for (const [hash, selector, label, period] of [
			['overview', '.overview-primary:not([data-overview-total])', 'Giorno', '2026-10-15'],
			['dashboard', '[data-dashboard-metric=budget] strong', 'Giorno', '2026-10-15'],
			['budget', '[data-budget-value=remaining]', 'Mese', '2026-10'],
		]) {
			await p.goto(app.url + '/#' + hash);
			await p.getByLabel(label, { exact: true }).fill(period);
			const metric = p.locator(selector);
			await metric.getByLabel('615,00 €', { exact: true }).waitFor();
			assert.equal(await metric.getAttribute('data-value-tone'), 'positive', hash);
			await p.getByRole('button', { name: 'Nascondi importi', exact: true }).click();
			assert.equal(await metric.getAttribute('data-value-tone'), 'neutral');
			await p.getByRole('button', { name: 'Nascondi importi', exact: true }).click();
		}
		await p.close();
	} finally {
		await b?.close();
		await app.close();
	}
});
