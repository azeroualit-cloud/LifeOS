import { navLink } from './helpers/navigation.mjs';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { chromium } from 'playwright';
import { startLocal } from '../../backend/finance-catalog/local/server.mjs';
test('bulk completed action previews exact completed tasks and requires confirmation on mobile', async () => {
	const s = await startLocal();
	let browser;
	try {
		await s.DB.prepare(
			"INSERT INTO os_tasks(title,list_kind,status,sort_order) VALUES('Done A','action','done',2),('Done B','action','done',3)",
		).run();
		browser = await chromium.launch({ channel: 'chrome', headless: true });
		const page = await browser.newPage({ viewport: { width: 320, height: 820 } });
		page.setDefaultTimeout(5000);
		await page.goto(s.url);
		await navLink(page, 'Attività');
		await page.getByRole('button', { name: 'Elimina completate', exact: true }).click();
		await page.getByRole('group', { name: 'Conferma eliminazione completate' }).getByText('Done A', { exact: true }).waitFor();
		assert.equal((await s.DB.prepare("SELECT COUNT(*) n FROM os_tasks WHERE status='done'").first()).n, 2);
		await page.getByRole('button', { name: 'Conferma eliminazione completate', exact: true }).click();
		await page.getByText('Modifica salvata.', { exact: true }).waitFor();
		assert.equal((await s.DB.prepare("SELECT COUNT(*) n FROM os_tasks WHERE status='done'").first()).n, 0);
		assert.equal((await s.DB.prepare("SELECT COUNT(*) n FROM os_tasks WHERE status='todo'").first()).n, 1);
		assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true);
	} finally {
		await browser?.close();
		await s.close();
	}
});
