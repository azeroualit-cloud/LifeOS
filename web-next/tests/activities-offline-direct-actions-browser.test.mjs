import { test } from 'node:test';
import assert from 'node:assert/strict';
import { chromium } from 'playwright';
import { startAuthenticatedStage } from './helpers/authenticated-stage.mjs';
import { romeDay } from '../../backend/common/civil-date.mjs';
const exact = (name) => ({ name, exact: true });
async function switchOffline(context, page, offline) {
	await context.setOffline(offline);
	await page.waitForFunction((value) => navigator.onLine !== value, offline);
	await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
}
function watch(page) {
	const posts = [];
	page.on('request', (r) => {
		if (r.method() === 'POST' && new URL(r.url()).pathname === '/api/v2/activities') posts.push(r.postDataJSON());
	});
	return posts;
}
test('Known offline disables task status and active reorder, not edit or exiting reorder, and reconnect does not replay', async () => {
	const s = await startAuthenticatedStage();
	let browser, context;
	try {
		await s.DB.prepare(
			"INSERT INTO os_tasks(title,list_kind,status,sort_order) VALUES('Compito sintetico secondo','action','todo',2)",
		).run();
		browser = await chromium.launch({ channel: 'chrome', headless: true });
		context = await browser.newContext({ viewport: { width: 375, height: 900 } });
		const p = await context.newPage();
		await s.authorize(p);
		await p.goto(s.url + '/#activities');
		const posts = watch(p),
			complete = p.getByRole('button', exact('Completa Attivita prova'));
		await complete.and(p.locator('button:enabled')).waitFor();
		await switchOffline(context, p, true);
		assert.equal(await complete.isDisabled(), true, 'Fresh task completion must not look actionable offline');
		const row = p.locator('.task-row').filter({ hasText: 'Attivita prova' });
		const edit = row.getByRole('button', exact('Modifica'));
		assert.equal(await edit.isEnabled(), true);
		await edit.click();
		await p.getByLabel('Titolo', exact('Titolo')).fill('Bozza sintetica');
		await p.getByRole('button', exact('Annulla')).click();
		assert.equal(posts.length, 0);
		assert.equal((await s.DB.prepare("SELECT status FROM os_tasks WHERE title='Attivita prova'").first()).status, 'todo');
		await switchOffline(context, p, false);
		await complete.and(p.locator('button:enabled')).waitFor();
		assert.equal(posts.length, 0);
		await p.getByRole('button', exact('Riordina attivit\u00e0')).click();
		const exit = p.getByRole('button', exact('Fine riordino'));
		await exit.waitFor();
		await switchOffline(context, p, true);
		assert.equal(await exit.isEnabled(), true);
		const reorderButtons = p.getByRole('button', { name: /^Sposta (su|giù) / });
		assert.ok((await reorderButtons.count()) > 0);
		for (const button of await reorderButtons.all()) assert.equal(await button.isDisabled(), true);
		await exit.click();
		assert.equal(posts.length, 0);
	} finally {
		await context?.setOffline(false);
		await browser?.close();
		await s.close();
	}
});
test('Known offline disables direct event completion and shift painting while keeping event editor, shift date and close usable', async () => {
	const s = await startAuthenticatedStage();
	let browser, context;
	try {
		const day = romeDay();
		await s.DB.prepare("INSERT INTO os_events(title,day,location) VALUES('Incontro sintetico offline',?,'Test')").bind(day).run();
		browser = await chromium.launch({ channel: 'chrome', headless: true });
		context = await browser.newContext({ viewport: { width: 375, height: 900 } });
		const p = await context.newPage();
		await s.authorize(p);
		await p.goto(s.url + '/#calendar?month=' + day.slice(0, 7));
		const posts = watch(p),
			complete = p.getByRole('button', exact('Completa incontro Incontro sintetico offline')),
			edit = p.getByRole('button', exact('Apri incontro Incontro sintetico offline'));
		await complete.and(p.locator('button:enabled')).waitFor();
		await switchOffline(context, p, true);
		assert.equal(await complete.isDisabled(), true, 'Fresh event completion must not look actionable offline');
		assert.equal(await edit.isEnabled(), true);
		await edit.click();
		await p.getByRole('button', exact('Annulla')).click();
		await p.getByRole('button', exact('Modifica turno')).click();
		const shift = p.getByRole('button', exact('Pomeriggio'));
		assert.equal(await shift.isDisabled(), true);
		assert.equal(await p.getByLabel('Giorno del turno', { exact: true }).isEnabled(), true);
		assert.equal(await p.getByRole('button', exact('Chiudi')).isEnabled(), true);
		await p.getByRole('button', exact('Chiudi')).click();
		assert.equal(posts.length, 0);
		await switchOffline(context, p, false);
		await complete.and(p.locator('button:enabled')).waitFor();
		assert.equal(posts.length, 0);
		await p.getByRole('button', exact('Modifica turno')).click();
		await shift.and(p.locator('button:enabled')).waitFor();
		await p.getByRole('button', exact('Chiudi')).click();
		assert.equal(posts.length, 0);
	} finally {
		await context?.setOffline(false);
		await browser?.close();
		await s.close();
	}
});
