import { test } from 'node:test';
import assert from 'node:assert/strict';
import { chromium } from 'playwright';
import { startAuthenticatedStage } from './helpers/authenticated-stage.mjs';

const path = '/api/v2/activities',
	month = '2026-10';
const exact = (name) => ({ name, exact: true });
test('Ordinary existing calendar series edit draft survives same-month 503 and explicit recovery', { timeout: 45000 }, async () => {
	const app = await startAuthenticatedStage();
	let browser;
	try {
		browser = await chromium.launch({ channel: 'chrome', headless: true });
		const page = await browser.newPage({ viewport: { width: 375, height: 812 } });
		await app.authorize(page);
		page.setDefaultTimeout(7500);
		const post = [],
			reads = [];
		page.on('request', (r) => {
			if (new URL(r.url()).pathname !== path) return;
			if (r.method() === 'POST') post.push(r.postDataJSON());
			else if (r.method() === 'GET') reads.push(r.url());
		});
		const read = () => page.waitForResponse((r) => new URL(r.url()).pathname === path && r.request().method() === 'GET');
		const state = async () =>
			Promise.all(
				['os_events', 'os_event_repeat', 'os_event_occurrences', 'os_activity_requests'].map(
					async (table) => (await app.DB.prepare('SELECT * FROM ' + table + ' ORDER BY 1').all()).results,
				),
			);
		const before = await state();
		const initialRead = read();
		await page.goto(app.url + '/#calendar?month=' + month);
		const initial = await (await initialRead).json();
		const opening = initial.events.find((e) => e.day === '2026-10-18' && e.title === 'Serie prova');
		assert.ok(opening);
		await page.getByRole('button', exact('Agenda del mese')).click();
		const cell = page.getByRole('region', exact('2026-10-18'));
		await cell.getByRole('button', exact('Apri incontro Serie prova')).click();
		await page.getByRole('button', exact('Da questa occorrenza')).click();
		const fields = [
			'Titolo incontro',
			'Data incontro',
			'Categoria incontro',
			'Scadenza',
			'Ora inizio',
			'Ora fine',
			'Ricorrenza',
			'Fino al',
			'Luogo',
			'Note incontro',
		].map((name) =>
			name === 'Note incontro'
				? page.locator('label').filter({ hasText: 'Note incontro' }).locator('textarea')
				: page.getByLabel(name, { exact: true }),
		);
		const expected = [
			'Synthetic revised series',
			'2026-10-18',
			'wishlist',
			'2026-10-22',
			'12:30',
			'13:25',
			'weekly',
			'2026-11-29',
			'Synthetic location',
			'Synthetic draft note',
		];
		for (let i = 0; i < fields.length; i++) {
			if (i === 2 || i === 6) await fields[i].selectOption(expected[i]);
			else await fields[i].fill(expected[i]);
		}
		const values = () => Promise.all(fields.map((f) => f.inputValue()));
		assert.deepEqual(await values(), expected);
		const save = page.getByRole('button', exact('Salva nuova serie')),
			refresh = page.getByRole('button', exact('Aggiorna'));
		assert.equal(await save.isEnabled(), true);
		const identity = await app.DB.prepare("SELECT uid,metadata FROM os_activity_identity WHERE kind='task' AND source_id=1").first();
		if (identity) await app.DB.prepare('UPDATE os_activity_identity SET metadata=? WHERE uid=?').bind('{', identity.uid).run();
		else
			await app.DB.prepare(
				"INSERT INTO os_activity_identity(uid,kind,source_id,metadata) VALUES('synthetic-read-fault','task',1,'{')",
			).run();
		const failed = read();
		await refresh.click();
		assert.equal((await failed).status(), 503);
		await page.getByRole('alert').filter({ hasText: 'Dati non disponibili. Riprova.' }).waitFor();
		const afterFailure = { editor: await fields[0].count(), save: await save.count(), posts: post.length };
		console.log('SERIES_AFTER_503 ' + JSON.stringify(afterFailure));
		assert.equal(post.length, 0);
		assert.deepEqual(await state(), before);
		assert.equal(afterFailure.editor, 1, 'ordinary unsaved series editor must remain mounted');
		assert.deepEqual(await values(), expected);
		assert.equal(await save.isDisabled(), true);
		await page.getByRole('status').filter({ hasText: 'Bozza conservata. Aggiorna il calendario prima di salvare la serie.' }).waitFor();
		assert.equal(await page.getByText('La serie \u00e8 cambiata altrove: chiudi e riaprila prima di salvare.', { exact: true }).count(), 0);
		await fields[0].locator('xpath=ancestor::form').evaluate((form) => form.requestSubmit());
		await page.evaluate(() => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve))));
		assert.equal(post.length, 0);
		assert.equal(
			await page.evaluate(() =>
				[localStorage, sessionStorage].some((storage) =>
					Object.keys(storage).some((key) => key.startsWith('lifeos:v2:') && key.endsWith(':activities') && storage.getItem(key)),
				),
			),
			false,
		);
		if (identity)
			await app.DB.prepare('UPDATE os_activity_identity SET metadata=? WHERE uid=?').bind(identity.metadata, identity.uid).run();
		else await app.DB.prepare("DELETE FROM os_activity_identity WHERE uid='synthetic-read-fault'").run();
		const readCount = reads.length,
			recovered = read();
		await refresh.click();
		assert.equal((await recovered).status(), 200);
		await save.and(page.locator('button:enabled')).waitFor();
		assert.equal(reads.length, readCount + 1);
		const afterRecovery = await values();
		console.log(
			'SERIES_AFTER_RECOVERY ' +
				JSON.stringify({
					values: afterRecovery,
					splitSave: await save.count(),
					editSave: await page.getByRole('button', exact('Salva incontro')).count(),
					posts: post.length,
				}),
		);
		assert.equal(post.length, 0);
		assert.deepEqual(await state(), before);
		assert.equal(afterFailure.editor, 1, 'ordinary unsaved series editor must remain mounted');
		assert.deepEqual(afterRecovery, expected, 'explicit same-month recovery must preserve exact multi-field draft');
		assert.equal(await save.isEnabled(), true);
		const written = page.waitForResponse((r) => new URL(r.url()).pathname === path && r.request().method() === 'POST');
		await save.click();
		const response = await written;
		assert.equal(response.status(), 200);
		assert.equal((await response.json()).status, 'applied');
		await cell.getByRole('button', exact('Apri incontro Synthetic revised series')).waitFor();
		assert.equal(post.length, 1);
		const { requestId, ...command } = post[0];
		assert.ok(requestId);
		assert.deepEqual(command, {
			type: 'event_split',
			sourceId: opening.id,
			uid: opening.uid,
			expectedToken: opening.seriesToken,
			from: '2026-10-18',
			title: expected[0],
			day: expected[1],
			category: expected[2],
			dueDate: expected[3],
			startTime: expected[4],
			endTime: expected[5],
			frequency: expected[6],
			untilDay: expected[7],
			location: expected[8],
			notes: expected[9],
		});
		const after = await state();
		assert.equal(after[0].length, before[0].length + 1);
		assert.deepEqual(
			after[0].find((x) => x.id === opening.id),
			before[0].find((x) => x.id === opening.id),
		);
		const child = after[0].find((x) => x.title === expected[0]);
		assert.ok(child);
		assert.deepEqual(
			[child.day, child.start_time, child.end_time, child.location, child.notes],
			[expected[1], expected[4], expected[5], expected[8], expected[9]],
		);
		assert.equal(after[1].find((x) => x.event_id === opening.id).until_day, '2026-10-17');
		assert.deepEqual(
			after[1].find((x) => x.event_id === child.id),
			{ event_id: child.id, frequency: 'weekly', until_day: expected[7] },
		);
		assert.deepEqual(after[2], before[2]);
		assert.equal(after[3].length, before[3].length + 1);
		const metadata = JSON.parse(
			(await app.DB.prepare("SELECT metadata FROM os_activity_identity WHERE kind='event' AND source_id=?").bind(child.id).first())
				.metadata,
		);
		assert.equal(metadata.list_kind, expected[2]);
		assert.equal(metadata.due_date, expected[3]);
		await page.getByRole('region', exact('2026-10-04')).getByRole('button', exact('Apri incontro Serie prova')).waitFor();
		assert.equal(await page.getByRole('region', exact('2026-10-11')).getByRole('button', exact('Apri incontro Serie prova')).count(), 0);
	} finally {
		await browser?.close();
		await app.close();
	}
});
