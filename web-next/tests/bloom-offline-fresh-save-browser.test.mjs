import { test } from 'node:test';
import assert from 'node:assert/strict';
import { chromium } from 'playwright';
import { startAuthenticatedStage } from './helpers/authenticated-stage.mjs';

const exact = (name) => ({ name, exact: true });
const path = '/api/v2/bloom/item';
const frame = (page) => page.evaluate(() => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve))));
const journal = (page) =>
	page.evaluate(() =>
		[sessionStorage, localStorage].some((storage) =>
			Object.keys(storage).some((key) => key.startsWith('lifeos:v2:') && key.endsWith(':bloom')),
		),
	);
const noteRows = (stage) => stage.DB.prepare('SELECT id,title,body,notes,tags,files FROM web_bloom_items ORDER BY id').all();

for (const flow of ['create', 'edit']) {
	test('Bloom ' + flow + ' keeps fresh offline draft editable, never journals or auto-replays', async () => {
		const stage = await startAuthenticatedStage();
		const browser = await chromium.launch({ channel: 'chrome', headless: true });
		const context = await browser.newContext({ viewport: { width: 375, height: 900 } });
		const page = await context.newPage();
		page.setDefaultTimeout(7500);
		const writes = [];
		page.on('request', (r) => {
			if (r.method() === 'POST' && new URL(r.url()).pathname === path) writes.push(r.postDataJSON());
		});
		try {
			const before = await noteRows(stage);
			await stage.authorize(page);
			await page.goto(stage.url + '/#bloom');
			await page.getByRole('button', exact(flow === 'create' ? 'Nuova nota' : 'Nota esempio')).click();
			const title = page.getByLabel('Titolo', { exact: true }),
				body = page.getByLabel('Testo', { exact: true });
			await title.fill('Synthetic offline ' + flow);
			await body.fill('Draft before offline');
			const save = page.getByRole('button', exact('Salva nota'));
			await save.and(page.locator('button:enabled')).waitFor();
			await context.setOffline(true);
			await page.waitForFunction(() => navigator.onLine === false);
			await frame(page);
			assert.equal(await save.isDisabled(), true, 'Known offline must block fresh note save');
			await page
				.getByRole('status')
				.filter({ hasText: /offline/i })
				.waitFor();
			assert.equal(await title.isEnabled(), true);
			assert.equal(await body.isEnabled(), true);
			const back = page.getByRole('button', exact('Torna alla lista'));
			assert.equal(await back.isEnabled(), true);
			page.once('dialog', (d) => d.dismiss());
			await back.click();
			assert.equal(await title.inputValue(), 'Synthetic offline ' + flow);
			await body.fill('Draft while offline');
			await title.press('Enter');
			await title.locator('xpath=ancestor::form').evaluate((form) => form.requestSubmit());
			await frame(page);
			assert.equal(writes.length, 0);
			assert.equal(await journal(page), false);
			assert.deepEqual(await noteRows(stage), before);
			await context.setOffline(false);
			await page.waitForFunction(() => navigator.onLine === true);
			await frame(page);
			assert.equal(writes.length, 0);
			assert.equal(await journal(page), false);
			assert.equal(await body.inputValue(), 'Draft while offline');
			await save.and(page.locator('button:enabled')).waitFor();
			const receipt = page.waitForResponse((r) => r.request().method() === 'POST' && new URL(r.url()).pathname === path);
			await save.click();
			assert.equal((await receipt).status(), 200);
			await page.getByText('Modifica salvata.', { exact: true }).waitFor();
			assert.equal(writes.length, 1);
			assert.equal(writes[0].type, flow);
			assert.equal(await journal(page), false);
			assert.equal(
				(
					await stage.DB.prepare('SELECT body FROM web_bloom_items WHERE title=?')
						.bind('Synthetic offline ' + flow)
						.first()
				).body,
				'Draft while offline',
			);
		} finally {
			await context.setOffline(false);
			await browser.close();
			await stage.close();
		}
	});
}

test('Bloom offline note lifecycle commands are disabled, but cancel and back stay available', async () => {
	const stage = await startAuthenticatedStage(),
		browser = await chromium.launch({ channel: 'chrome', headless: true }),
		context = await browser.newContext();
	const page = await context.newPage();
	page.setDefaultTimeout(7500);
	const writes = [];
	page.on('request', (r) => {
		if (r.method() === 'POST' && new URL(r.url()).pathname === path) writes.push(r.postDataJSON());
	});
	try {
		await stage.authorize(page);
		await page.goto(stage.url + '/#bloom');
		await page.getByRole('button', exact('Nota esempio')).click();
		const archive = page.getByRole('button', exact('Archivia')),
			trash = page.getByRole('button', exact('Sposta nel cestino'));
		await trash.and(page.locator('button:enabled')).click();
		const confirm = page.getByRole('button', exact('Conferma cestino'));
		await confirm.waitFor();
		await context.setOffline(true);
		await page.waitForFunction(() => navigator.onLine === false);
		await frame(page);
		for (const action of [archive, trash, confirm]) assert.equal(await action.isDisabled(), true);
		assert.equal(await page.getByRole('button', exact('Torna alla lista')).isEnabled(), true);
		await page.getByRole('button', exact('Annulla')).click();
		assert.equal(await confirm.count(), 0);
		assert.equal(writes.length, 0);
		assert.equal(await journal(page), false);
		await context.setOffline(false);
		await page.waitForFunction(() => navigator.onLine === true);
		await frame(page);
		assert.equal(writes.length, 0);
		await archive.and(page.locator('button:enabled')).waitFor();
		const receipt = page.waitForResponse((r) => r.request().method() === 'POST' && new URL(r.url()).pathname === path);
		await archive.click();
		assert.equal((await receipt).status(), 200);
		await page.getByText('Modifica salvata.', { exact: true }).waitFor();
		assert.equal(writes.length, 1);
		assert.equal(writes[0].type, 'archive');
	} finally {
		await context.setOffline(false);
		await browser.close();
		await stage.close();
	}
});
