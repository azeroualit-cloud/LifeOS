import { test } from 'node:test';
import assert from 'node:assert/strict';
import { chromium } from 'playwright';
import { startLocal } from '../../backend/finance-catalog/local/server.mjs';
test('mobile routine manager creates weekly routine, changes future title and archives without erasing history', async () => {
	const s = await startLocal();
	let browser;
	try {
		browser = await chromium.launch({ channel: 'chrome', headless: true });
		const page = await browser.newPage({ viewport: { width: 320, height: 820 } });
		page.setDefaultTimeout(5000);
		await page.goto(s.url);
		await page.getByRole('link', { name: 'Attività', exact: true }).click();
		await page.getByRole('button', { name: 'Gestisci abitudini', exact: true }).click();
		await page.getByRole('button', { name: 'Nuova abitudine', exact: true }).click();
		await page.getByLabel('Nome abitudine', { exact: true }).fill('Lavaggio prova');
		await page.getByLabel('Frequenza abitudine', { exact: true }).selectOption('weekdays');
		await page.getByRole('checkbox', { name: 'Lunedì', exact: true }).check();
		await page.getByRole('checkbox', { name: 'Giovedì', exact: true }).check();
		await page.getByRole('button', { name: 'Salva abitudine', exact: true }).click();
		await page.getByRole('button', { name: 'Modifica Lavaggio prova', exact: true }).click();
		await page.getByLabel('Nome abitudine', { exact: true }).fill('Lavaggio modificato');
		assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true);
		await page.getByRole('button', { name: 'Salva abitudine', exact: true }).click();
		await page.getByRole('button', { name: 'Archivia Lavaggio modificato', exact: true }).click();
		await page.getByRole('button', { name: 'Conferma archiviazione abitudine', exact: true }).click();
		await page.getByRole('button', { name: 'Archivia Lavaggio modificato', exact: true }).waitFor({ state: 'detached' });
		const r = await s.DB.prepare("SELECT id,schedule_json FROM os_routines WHERE title='Lavaggio modificato'").first();
		assert.deepEqual(JSON.parse(r.schedule_json).weekdays, [1, 4]);
		assert.ok(await s.DB.prepare('SELECT archive_day FROM os_routine_archive WHERE routine_id=?').bind(r.id).first());
		assert.equal((await s.DB.prepare('SELECT COUNT(*) AS n FROM os_routine_versions WHERE routine_id=?').bind(r.id).first()).n, 2);
	} finally {
		await browser?.close();
		await s.close();
	}
});
