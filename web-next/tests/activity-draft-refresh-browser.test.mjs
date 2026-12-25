import { test } from 'node:test';
import assert from 'node:assert/strict';
import { chromium } from 'playwright';
import { startAuthenticatedStage } from './helpers/authenticated-stage.mjs';
const month = '2026-10',
	day = '2026-10-15',
	endpoint = '/api/v2/activities';
for (const calendar of [true, false])
	test(`${calendar ? 'Calendar recurring event' : 'Ordinary task'} draft remains on transient refresh and saves once`, async () => {
		const s = await startAuthenticatedStage(),
			b = await chromium.launch({ channel: 'chrome', headless: true });
		let release;
		try {
			const p = await b.newPage({ viewport: { width: 375, height: 900 } });
			p.setDefaultTimeout(7500);
			await s.authorize(p);
			await p.clock.setFixedTime(new Date(day + 'T12:00:00Z'));
			await p.goto(s.url + (calendar ? '/#calendar?month=' + month : '/#activities'));
			const table = calendar ? 'os_events' : 'os_tasks';
			const count = async () => (await s.DB.prepare('SELECT count(*) n FROM ' + table).first()).n;
			const before = await count();
			const posts = [];
			p.on('request', (r) => {
				if (r.method() === 'POST' && new URL(r.url()).pathname === endpoint) posts.push(r.postDataJSON());
			});
			if (calendar) await p.getByLabel('Giorno calendario', { exact: true }).fill(day);
			const open = p.getByRole('button', { name: calendar ? 'Nuovo incontro' : 'Nuova attivit\u00e0', exact: true });
			await open.click();
			const form = p.locator('form').filter({ has: p.getByLabel('Titolo', { exact: true }) });
			const fields = {
				title: form.getByLabel('Titolo', { exact: true }),
				notes: form.locator('textarea'),
				category: form.locator('select').first(),
				date: form.getByLabel('Data incontro', { exact: true }),
				due: form.getByLabel('Scadenza', { exact: true }),
				start: form.getByLabel('Ora inizio', { exact: true }),
				end: form.getByLabel('Ora fine', { exact: true }),
				location: form.getByLabel('Luogo', { exact: true }),
				repeat: form.locator('select:has(option[value=weekly])'),
				until: form.getByLabel('Ripeti fino a', { exact: true }),
			};
			const title = calendar ? 'Evento sintetico' : 'Compito sintetico';
			await fields.title.fill(title);
			await fields.notes.fill('Bozza sintetica non salvata');
			const category = await fields.category.inputValue();
			assert.ok(category);
			const used = calendar
				? ['title', 'notes', 'category', 'date', 'due', 'start', 'end', 'location', 'repeat', 'until']
				: ['title', 'notes', 'category', 'date', 'due'];
			if (calendar) {
				await fields.start.fill('09:47');
				await fields.end.fill('10:33');
				await fields.location.fill('Luogo prova');
				await fields.repeat.selectOption('weekly');
				await fields.until.fill('2026-11-12');
			} else await fields.due.fill('2026-10-20');
			const values = () => Promise.all(used.map((k) => fields[k].inputValue()));
			const expected = calendar
				? [title, 'Bozza sintetica non salvata', category, day, '', '09:47', '10:33', 'Luogo prova', 'weekly', '2026-11-12']
				: [title, 'Bozza sintetica non salvata', category, '', '2026-10-20'];
			assert.deepEqual(await values(), expected);
			let reads = 0,
				entered;
			const hold = new Promise((r) => (release = r)),
				held = new Promise((r) => (entered = r));
			await p.route('**' + endpoint + '?month=' + month, async (r) => {
				if (++reads === 1) await r.fulfill({ status: 503, body: 'Unavailable' });
				else if (reads === 2) {
					const res = await r.fetch();
					entered();
					await hold;
					await r.fulfill({ response: res });
				} else await r.continue();
			});
			const refresh = p.getByRole('button', { name: 'Aggiorna', exact: true }),
				save = form.getByRole('button', { name: 'Salva attivit\u00e0', exact: true });
			assert.equal(await refresh.isEnabled(), true);
			await refresh.click();
			await p.getByText('Dati non disponibili. Riprova.', { exact: true }).waitFor();
			assert.equal(await fields.title.count(), 1, 'active ordinary draft must remain mounted');
			assert.deepEqual(await values(), expected);
			assert.equal(await save.isDisabled(), true);
			for (const field of used) assert.equal(await fields[field].isDisabled(), true);
			assert.equal(posts.length, 0);
			assert.equal(await count(), before);
			if (calendar) {
				assert.equal(await p.getByLabel('Giorno calendario', { exact: true }).inputValue(), day);
				assert.equal(await p.getByLabel('Giorno calendario', { exact: true }).isDisabled(), true);
			}
			await refresh.click();
			await held;
			assert.deepEqual(await values(), expected);
			assert.equal(await save.isDisabled(), true);
			release();
			await save.and(p.locator('button:enabled')).waitFor();
			assert.deepEqual(await values(), expected);
			assert.equal(reads, 2);
			assert.equal(posts.length, 0);
			const receipt = p.waitForResponse((r) => r.request().method() === 'POST' && new URL(r.url()).pathname === endpoint);
			await save.click();
			const r = await receipt;
			assert.equal(r.status(), 200);
			assert.equal((await r.json()).status, 'applied');
			await p.getByText(title, { exact: true }).waitFor();
			assert.equal(posts.length, 1);
			assert.equal(await count(), before + 1);
			assert.equal(posts[0].title, title);
			assert.equal(posts[0].category, category);
			assert.equal(posts[0].notes, 'Bozza sintetica non salvata');
			if (calendar) {
				assert.equal(posts[0].day, day);
				assert.equal(posts[0].startTime, '09:47');
				assert.equal(posts[0].endTime, '10:33');
				assert.equal(posts[0].location, 'Luogo prova');
				assert.equal(posts[0].frequency, 'weekly');
				assert.equal(posts[0].untilDay, '2026-11-12');
				const row = await s.DB.prepare('SELECT day,start_time,end_time,location,notes FROM os_events WHERE title=?').bind(title).first();
				assert.deepEqual(row, {
					day,
					start_time: '09:47',
					end_time: '10:33',
					location: 'Luogo prova',
					notes: 'Bozza sintetica non salvata',
				});
			} else assert.equal(posts[0].dueDate, '2026-10-20');
		} finally {
			release?.();
			await b.close();
			await s.close();
		}
	});

test('A removed ordinary event category cannot be sent after fresh retry; choose a current category without discarding the draft', async () => {
	const s = await startAuthenticatedStage(),
		b = await chromium.launch({ channel: 'chrome', headless: true });
	try {
		await s.DB.prepare(
			"INSERT INTO os_categories(key,label,position) VALUES('draft-removable','Categoria sintetica da rimuovere',99)",
		).run();
		const p = await b.newPage({ viewport: { width: 375, height: 900 } });
		p.setDefaultTimeout(7500);
		await s.authorize(p);
		await p.goto(s.url + '/#calendar?month=' + month);
		await p.getByLabel('Giorno calendario', { exact: true }).fill(day);
		await p.getByRole('button', { name: 'Nuovo incontro', exact: true }).click();
		const form = p.locator('form').filter({ has: p.getByLabel('Titolo', { exact: true }) }),
			category = form.locator('select').first(),
			title = form.getByLabel('Titolo', { exact: true }),
			save = form.getByRole('button', { name: 'Salva attivit\u00e0', exact: true });
		await title.fill('Prova categoria');
		await category.selectOption('draft-removable');
		const fallback = await category.locator('option:not([value="draft-removable"])').first().getAttribute('value');
		assert.ok(fallback);
		const posts = [];
		p.on('request', (r) => {
			if (r.method() === 'POST' && new URL(r.url()).pathname === endpoint) posts.push(r.postDataJSON());
		});
		let reads = 0;
		await p.route('**' + endpoint + '?month=' + month, async (r) => {
			if (++reads === 1) await r.fulfill({ status: 503, body: 'Unavailable' });
			else await r.continue();
		});
		const refresh = p.getByRole('button', { name: 'Aggiorna', exact: true });
		await refresh.click();
		await p.getByText('Dati non disponibili. Riprova.', { exact: true }).waitFor();
		assert.equal(await title.inputValue(), 'Prova categoria');
		assert.equal(await save.isDisabled(), true);
		await s.DB.prepare("DELETE FROM os_categories WHERE key='draft-removable'").run();
		await refresh.click();
		await p.getByText('Categoria non pi\u00f9 disponibile. Scegline una prima di salvare.', { exact: true }).waitFor();
		assert.equal(await title.inputValue(), 'Prova categoria');
		assert.equal(await category.inputValue(), 'draft-removable');
		assert.equal(await save.isDisabled(), true);
		assert.equal(posts.length, 0);
		await category.selectOption(fallback);
		await save.and(p.locator('button:enabled')).waitFor();
		const result = p.waitForResponse((r) => r.request().method() === 'POST' && new URL(r.url()).pathname === endpoint);
		await save.click();
		assert.equal((await result).status(), 200);
		await p.getByText('Prova categoria', { exact: true }).waitFor();
		assert.equal(posts.length, 1);
		assert.equal(posts[0].category, fallback);
		assert.equal(
			(
				await s.DB.prepare(
					"SELECT json_extract(i.metadata,'$.list_kind') AS category FROM os_events e JOIN os_activity_identity i ON i.kind='event' AND i.source_id=e.id WHERE e.title='Prova categoria'",
				).first()
			).category,
			fallback,
		);
	} finally {
		await b.close();
		await s.close();
	}
});
