import { test } from 'node:test';
import assert from 'node:assert/strict';
import { chromium } from 'playwright';
import { startLocal } from '../../backend/finance-catalog/local/server.mjs';
test('mobile horizontal swipe completes only intended task; vertical swipe and cancel never mutate', async () => {
	const s = await startLocal();
	let browser;
	try {
		browser = await chromium.launch({ channel: 'chrome', headless: true });
		const context = await browser.newContext({
				viewport: { width: 375, height: 812 },
				hasTouch: true,
				isMobile: true,
				reducedMotion: 'reduce',
			}),
			page = await context.newPage();
		page.setDefaultTimeout(5000);
		await page.goto(s.url + '/#activities');
		const task = page.getByText('Attivita prova', { exact: true });
		await task.waitFor();
		const cdp = await context.newCDPSession(page);
		const swipe = async (dx, dy, cancel = false) => {
			await task.scrollIntoViewIfNeeded();
			const b = await task.boundingBox();
			assert.ok(b);
			const x = b.x + 20,
				y = b.y + b.height / 2;
			await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y }] });
			for (let i = 1; i <= 5; i++)
				await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: x + (dx * i) / 5, y: y + (dy * i) / 5 }] });
			await cdp.send('Input.dispatchTouchEvent', { type: cancel ? 'touchCancel' : 'touchEnd', touchPoints: [] });
		};
		await swipe(5, 45);
		assert.equal((await s.DB.prepare('SELECT status FROM os_tasks WHERE id=1').first()).status, 'todo');
		await swipe(100, 0, true);
		assert.equal((await s.DB.prepare('SELECT status FROM os_tasks WHERE id=1').first()).status, 'todo');
		await swipe(100, 0);
		await page.getByRole('button', { name: 'Riapri Attivita prova', exact: true }).waitFor();
		assert.equal((await s.DB.prepare('SELECT status FROM os_tasks WHERE id=1').first()).status, 'done');
		assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true);
	} finally {
		await browser?.close();
		await s.close();
	}
});

test('diary swipe opens editor without committing or losing the explicit action', async () => {
	const s = await startLocal();
	let browser;
	try {
		browser = await chromium.launch({ channel: 'chrome', headless: true });
		const context = await browser.newContext({ viewport: { width: 375, height: 812 }, hasTouch: true, isMobile: true });
		const page = await context.newPage();
		page.setDefaultTimeout(5000);
		await page.goto(s.url + '/#nutrition');
		await page.getByLabel('Giorno', { exact: true }).fill('2026-10-15');
		await page.getByRole('button', { name: 'Macro a mano', exact: true }).click();
		await page.getByLabel('Nome voce', { exact: true }).fill('Swipe meal fixture');
		await page.getByLabel('Proteine (g)', { exact: true }).fill('20');
		await page.getByRole('button', { name: 'Registra macro', exact: true }).click();
		const entry = page.locator('[data-diary-entry]').filter({ hasText: 'Swipe meal fixture' });
		await entry.waitFor();
		const before = await s.DB.prepare('SELECT * FROM web_food_diary').first();
		const target = entry.locator('strong');
		await target.scrollIntoViewIfNeeded();
		const b = await target.boundingBox();
		assert.ok(b);
		const x = b.x + b.width - 3,
			y = b.y + b.height / 2;
		const cdp = await context.newCDPSession(page);
		await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y }] });
		for (let i = 1; i <= 5; i++)
			await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: x - (100 * i) / 5, y }] });
		await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
		await page.getByRole('button', { name: 'Salva macro', exact: true }).waitFor();
		assert.deepEqual(await s.DB.prepare('SELECT * FROM web_food_diary').first(), before);
		await page.getByRole('button', { name: 'Annulla', exact: true }).click();
		await entry.getByRole('button', { name: 'Modifica macro', exact: true }).click();
		await page.getByRole('button', { name: 'Salva macro', exact: true }).waitFor();
		assert.deepEqual(await s.DB.prepare('SELECT * FROM web_food_diary').first(), before);
	} finally {
		await browser?.close();
		await s.close();
	}
});
