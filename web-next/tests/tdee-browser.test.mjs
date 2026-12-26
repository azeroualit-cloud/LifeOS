import { navLink } from './helpers/navigation.mjs';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { chromium } from 'playwright';
import { startLocal } from '../../backend/finance-catalog/local/server.mjs';
import { romeDay } from '../../backend/common/civil-date.mjs';
test('mobile TDEE displays native model on synced fixture and explicit criteria with no hidden device parity claim', async () => {
	const s = await startLocal();
	let browser;
	try {
		const today = romeDay(),
			start = Date.parse(today + 'T12:00:00Z') - 14 * 86400000,
			stmts = [];
		for (let i = 0; i < 15; i++) {
			const day = new Date(start + i * 86400000).toISOString().slice(0, 10),
				time = day + 'T12:00:00Z';
			stmts.push(
				s.DB.prepare(
					"INSERT INTO web_health_samples(uuid,type,start,end,day,value,unit) VALUES(?,'HKQuantityTypeIdentifierBodyMass',?,?,?,?, 'kg')",
				).bind('tdee-weight-' + i, time, time, day, 80 - 0.04 * i),
			);
			if (i < 14)
				stmts.push(
					s.DB.prepare(
						"INSERT INTO web_health_samples(uuid,type,start,end,day,value,unit) VALUES(?,'HKQuantityTypeIdentifierDietaryEnergyConsumed',?,?,?,?, 'kcal')",
					).bind('tdee-calorie-' + i, time, time, day, 2200),
				);
		}
		await s.DB.batch(stmts);
		browser = await chromium.launch({ channel: 'chrome', headless: true });
		const page = await browser.newPage({ viewport: { width: 320, height: 820 } });
		page.setDefaultTimeout(5000);
		await page.goto(s.url);
		await navLink(page, 'Salute');
		await page.locator('[data-testid="tdee-value"] [aria-label="2508 kcal"]').waitFor();
		await page.getByRole('button', { name: 'Criteri TDEE', exact: true }).click();
		await page.getByLabel('Energia per kg (kcal)', { exact: true }).fill('8000');
		await page.getByLabel('Metodo TDEE', { exact: true }).selectOption('regression');
		await page.getByRole('button', { name: 'Salva criteri TDEE', exact: true }).click();
		await page.locator('[data-testid="tdee-value"] [aria-label="2520 kcal"]').waitFor();
		await page.getByRole('button', { name: 'Simula peso', exact: true }).click();
		await page.getByLabel('Introito ipotetico (kcal)', { exact: true }).fill('2520');
		await page.getByRole('button', { name: 'Calcola scenario peso', exact: true }).click();
		await page.getByRole('img', { name: 'Scenario condizionale del peso', exact: true }).waitFor();
		assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true);
	} finally {
		await browser?.close();
		await s.close();
	}
});
