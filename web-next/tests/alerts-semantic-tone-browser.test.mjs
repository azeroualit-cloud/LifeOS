import { test } from 'node:test';
import assert from 'node:assert/strict';
import { chromium } from 'playwright';
import { startAuthenticatedStage } from './helpers/authenticated-stage.mjs';
import { seedAlerts } from '../../backend/finance-catalog/tests/alerts-layout-fixture.mjs';

const panel = (p, title) => p.getByRole('heading', { name: title, exact: true }).locator('..');
const color = (l) => l.evaluate((e) => getComputedStyle(e).color);
test('Actual alert anomalies use attention only for visible amounts, while hypothetical results and masked values stay neutral', async () => {
	const s = await startAuthenticatedStage();
	let browser;
	try {
		await seedAlerts(s.DB);
		const original = await s.DB.prepare("SELECT * FROM web_settings WHERE key IN ('alerts-rule-drafts-v1','alerts') ORDER BY key").all();
		const log = await s.DB.prepare('SELECT * FROM web_alert_log').all();
		browser = await chromium.launch({ channel: 'chrome', headless: true });
		const p = await browser.newPage({ viewport: { width: 375, height: 900 }, colorScheme: 'dark' });
		await s.authorize(p);
		await p.goto(s.url + '/#alerts');
		const anomaly = panel(p, "Spese da tenere d'occhio"),
			recurring = panel(p, 'Spese ricorrenti fuori norma');
		const actuals = [anomaly, recurring].map((x) => x.locator('.category-row > strong').first());
		for (const actual of actuals) {
			await actual.waitFor();
			assert.equal(await actual.getAttribute('data-value-tone'), 'attention');
			assert.notEqual(await color(actual), await color(actual.locator('xpath=..').locator('div strong').first()));
		}
		await p.getByRole('button', { name: 'Nascondi importi', exact: true }).click();
		for (const actual of actuals) {
			assert.notEqual(await actual.getAttribute('data-value-tone'), 'attention');
			assert.equal(await color(actual), await color(actual.locator('xpath=..').locator('div strong').first()));
		}
		await p.getByRole('button', { name: 'Nascondi importi', exact: true }).click();
		await p.getByLabel('Variabile', { exact: true }).selectOption('magnesium');
		await p.getByLabel('Soglia', { exact: true }).fill('20');
		await p.getByLabel('Valore di prova', { exact: true }).fill('99');
		await p.getByRole('button', { name: 'Verifica regola', exact: true }).click();
		const result = p.getByText('La condizione scatta', { exact: true });
		await result.waitFor();
		assert.ok(!['attention', 'negative', 'positive'].includes(await result.getAttribute('data-state-tone')));
		assert.deepEqual(
			await s.DB.prepare("SELECT * FROM web_settings WHERE key IN ('alerts-rule-drafts-v1','alerts') ORDER BY key").all(),
			original,
		);
		assert.deepEqual(await s.DB.prepare('SELECT * FROM web_alert_log').all(), log);
	} finally {
		await browser?.close();
		await s.close();
	}
});
