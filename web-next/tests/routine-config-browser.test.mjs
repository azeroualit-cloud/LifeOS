import { navLink } from './helpers/navigation.mjs';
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
		await navLink(page, 'Attività');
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
		const r = await s.DB.prepare("SELECT id,schedule_json FROM os_routines WHERE title='Lavaggio modificato'").first();
		assert.ok(r);
		const readArchive = () => s.DB.prepare('SELECT archive_day FROM os_routine_archive WHERE routine_id=?').bind(r.id).first();
		assert.equal(await readArchive(), null, 'opening the confirmation does not archive a routine');
		// The list button is already detached when the confirmation opens. Wait for
		// the actual matching archive receipt and subsequent authoritative refresh.
		const archiveResponse = page.waitForResponse((response) => {
			const request = response.request();
			if (request.method() !== 'POST' || new URL(response.url()).pathname !== '/api/v2/habits') return false;
			const command = request.postDataJSON();
			return command.type === 'routine_archive' && command.id === r.id;
		});
		await page.getByRole('button', { name: 'Conferma archiviazione abitudine', exact: true }).click();
		const response = await archiveResponse;
		assert.equal(response.status(), 200);
		const receipt = await response.json();
		assert.equal(receipt.status, 'applied');
		assert.equal(receipt.id, r.id);
		assert.match(receipt.effectiveDay, /^20\d\d-\d\d-\d\d$/);
		await page.getByText('Archiviate', { exact: true }).waitFor();
		await page.getByRole('button', { name: 'Archivia Lavaggio modificato', exact: true }).waitFor({ state: 'detached' });
		const after = await s.DB.prepare("SELECT id,schedule_json FROM os_routines WHERE title='Lavaggio modificato'").first();
		assert.deepEqual(after, r);
		assert.deepEqual(JSON.parse(after.schedule_json).weekdays, [1, 4]);
		assert.deepEqual(await readArchive(), { archive_day: receipt.effectiveDay });
		assert.equal((await s.DB.prepare('SELECT COUNT(*) AS n FROM os_routine_versions WHERE routine_id=?').bind(r.id).first()).n, 2);
	} finally {
		await browser?.close();
		await s.close();
	}
});
