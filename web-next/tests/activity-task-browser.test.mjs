import { navLink } from './helpers/navigation.mjs';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { chromium } from 'playwright';
import { startLocal } from '../../backend/finance-catalog/local/server.mjs';
test('task drag previews new ordering and persists only on drop; explicit deletion preserves other rows', async () => {
	const s = await startLocal();
	let browser;
	try {
		await s.DB.prepare(
			"INSERT INTO os_tasks(title,list_kind,status,sort_order) VALUES('Seconda prova','action','todo',2),('Terza prova','action','todo',3)",
		).run();
		browser = await chromium.launch({ channel: 'chrome', headless: true });
		const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
		page.setDefaultTimeout(5000);
		await page.goto(s.url);
		await navLink(page, 'Attività');
		await page.getByRole('button', { name: 'Riordina attività', exact: true }).click();
		const first = page.locator('.reorder-handle[title="Trascina Attivita prova"]'),
			last = page.locator('.reorder-row').filter({ hasText: 'Terza prova' });
		const a = await first.boundingBox(),
			b = await last.boundingBox();
		assert.ok(a && b);
		await page.mouse.move(a.x + a.width / 2, a.y + a.height / 2);
		await page.mouse.down();
		await page.mouse.move(b.x + b.width / 2, b.y + b.height / 2, { steps: 10 });
		assert.equal(await page.locator('.reorder-row--lift').count(), 1);
		assert.deepEqual(
			(await s.DB.prepare("SELECT id FROM os_tasks WHERE list_kind='action' AND status='todo' ORDER BY sort_order,id").all()).results.map(
				(r) => r.id,
			),
			[1, 2, 3],
		);
		await page.mouse.up();
		await page.getByText('Modifica salvata.', { exact: true }).waitFor();
		assert.deepEqual(
			(await s.DB.prepare("SELECT id FROM os_tasks WHERE list_kind='action' AND status='todo' ORDER BY sort_order,id").all()).results.map(
				(r) => r.id,
			),
			[2, 3, 1],
		);
		await page.getByRole('button', { name: 'Fine riordino', exact: true }).click();
		await page.getByRole('button', { name: 'Elimina attività Seconda prova', exact: true }).click();
		await page.getByRole('button', { name: 'Conferma eliminazione attività', exact: true }).click();
		await page.getByRole('button', { name: 'Elimina attività Seconda prova', exact: true }).waitFor({ state: 'detached' });
		assert.equal((await s.DB.prepare('SELECT COUNT(*) AS n FROM os_tasks').first()).n, 2);
	} finally {
		await browser?.close();
		await s.close();
	}
});
