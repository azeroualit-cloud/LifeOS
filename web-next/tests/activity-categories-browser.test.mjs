import { navLink } from './helpers/navigation.mjs';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { chromium } from 'playwright';
import { startLocal } from '../../backend/finance-catalog/local/server.mjs';
test('activities category UI adds, reorders, renames and moves existing tasks on explicit deletion', async () => {
	const s = await startLocal();
	let browser;
	try {
		browser = await chromium.launch({ channel: 'chrome', headless: true });
		const page = await browser.newPage({ viewport: { width: 375, height: 812 } });
		page.setDefaultTimeout(5000);
		await page.goto(s.url);
		await navLink(page, 'Attività');
		await page.getByRole('button', { name: 'Gestisci categorie', exact: true }).click();
		await page.getByRole('button', { name: 'Nuova categoria attività', exact: true }).click();
		await page.getByLabel('Nome categoria attività', { exact: true }).fill('Casa prova');
		await page.getByRole('button', { name: 'Salva categoria', exact: true }).click();
		await page.getByRole('button', { name: 'Rinomina Casa prova', exact: true }).waitFor();
		const cat = await s.DB.prepare("SELECT key FROM os_categories WHERE label='Casa prova'").first();
		await s.DB.prepare('UPDATE os_tasks SET list_kind=? WHERE id=1').bind(cat.key).run();
		const [reorder] = await Promise.all([
			page.waitForResponse((r) => r.url().endsWith('/api/v2/activities') && r.request().method() === 'POST'),
			page.getByRole('button', { name: 'Sposta su Casa prova', exact: true }).click(),
		]);
		assert.equal(reorder.status(), 200);
		assert.equal((await reorder.json()).status, 'applied');
		await page.getByRole('button', { name: 'Rinomina Casa prova', exact: true }).waitFor();
		assert.equal((await s.DB.prepare('SELECT position FROM os_categories WHERE key=?').bind(cat.key).first()).position, 1);
		await page.getByRole('button', { name: 'Rinomina Casa prova', exact: true }).click();
		await page.getByLabel('Nome categoria attività', { exact: true }).fill('Casa rinominata');
		await page.getByRole('button', { name: 'Salva categoria', exact: true }).click();
		await page.getByRole('button', { name: 'Elimina Casa rinominata', exact: true }).click();
		await page.getByLabel('Sposta attività in', { exact: true }).selectOption('wishlist');
		// The old test waited for a list button already detached by opening the form.
		// Wait for the actual persisted command response and closure of the form.
		await page.route('**/api/v2/activities', async (route) => {
			if (route.request().method() === 'POST' && route.request().postDataJSON().type === 'category_delete')
				await new Promise((r) => setTimeout(r, 150));
			await route.continue();
		});
		const [deletion] = await Promise.all([
			page.waitForResponse((r) => r.url().endsWith('/api/v2/activities') && r.request().method() === 'POST'),
			page.getByRole('button', { name: 'Conferma eliminazione categoria', exact: true }).click(),
		]);
		assert.equal(deletion.status(), 200);
		assert.equal((await deletion.json()).status, 'applied');
		await page.getByRole('button', { name: 'Conferma eliminazione categoria', exact: true }).waitFor({ state: 'detached' });
		assert.equal(await s.DB.prepare('SELECT key FROM os_categories WHERE key=?').bind(cat.key).first(), null);
		await page.getByRole('button', { name: 'Elimina Casa rinominata', exact: true }).waitFor({ state: 'detached' });
		assert.equal((await s.DB.prepare('SELECT list_kind FROM os_tasks WHERE id=1').first()).list_kind, 'wishlist');
		assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true);
	} finally {
		await browser?.close();
		await s.close();
	}
});
