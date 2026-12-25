import { test } from 'node:test';
import assert from 'node:assert/strict';
import { chromium } from 'playwright';
import { startAuthenticatedStage } from './helpers/authenticated-stage.mjs';
const day = '2026-10-15',
	endpoint = '/api/v2/nutrition/day',
	food = 'Integratore prova';
for (const mode of ['manual', 'portion'])
	test(`Nutrition ${mode} draft survives ordinary same-day refresh failure and recovers exactly once`, async () => {
		const s = await startAuthenticatedStage(),
			b = await chromium.launch({ channel: 'chrome', headless: true });
		let release;
		try {
			if (mode === 'portion') {
				await s.DB.prepare(
					"INSERT INTO web_foods(id,name,family,basis,not_declared,micro,updated_at) VALUES('draft-food',?,'supplement','g',1,?,'2026-10-01T12:00:00Z')",
				)
					.bind(food, JSON.stringify({ magnesium: 3500 }))
					.run();
				await s.DB.prepare("INSERT INTO web_foods_app VALUES('draft-food',?)")
					.bind(JSON.stringify({ supplementUnit: 'capsule' }))
					.run();
			}
			const p = await b.newPage({ viewport: { width: 375, height: 900 } });
			p.setDefaultTimeout(7500);
			await s.authorize(p);
			await p.goto(s.url + '/#nutrition?day=' + day);
			const count = async () => (await s.DB.prepare('SELECT count(*) n FROM web_food_diary WHERE deleted=0').first()).n;
			const before = await count();
			const posts = [];
			p.on('request', (r) => {
				if (r.method() === 'POST' && new URL(r.url()).pathname === endpoint) posts.push(r.postDataJSON());
			});
			const open = p.getByRole('button', { name: mode === 'manual' ? 'Macro a mano' : 'Aggiungi voce', exact: true });
			await open.click();
			const names = mode === 'manual' ? ['Nome voce', 'Proteine (g)', 'Carboidrati (g)', 'Grassi (g)', 'Ora'] : ['Quantit\u00e0', 'Ora'];
			const expected = mode === 'manual' ? ['Bozza sintetica', '27.5', '48', '13', '09:47'] : ['2', '09:47'];
			if (mode === 'portion') {
				await p.getByLabel('Cerca alimento', { exact: true }).fill(food);
				await p.getByRole('button', { name: food, exact: true }).click();
			}
			const fields = names.map((name) => p.getByLabel(name, { exact: true }));
			for (let i = 0; i < fields.length; i++) await fields[i].fill(expected[i]);
			const values = () => Promise.all(fields.map((f) => f.inputValue()));
			assert.deepEqual(await values(), expected);
			const save = p.getByRole('button', { name: mode === 'manual' ? 'Registra macro' : 'Registra voce', exact: true });
			let reads = 0,
				entered;
			const hold = new Promise((resolve) => (release = resolve)),
				held = new Promise((resolve) => (entered = resolve));
			await p.route('**' + endpoint + '?day=' + day, async (r) => {
				if (++reads === 1) await r.fulfill({ status: 503, body: 'Unavailable' });
				else if (reads === 2) {
					const result = await r.fetch();
					entered();
					await hold;
					await r.fulfill({ response: result });
				} else await r.continue();
			});
			const refresh = p.getByRole('button', { name: 'Aggiorna', exact: true });
			assert.equal(await refresh.isEnabled(), true);
			await refresh.click();
			await p.getByText('Dati non disponibili. Riprova.', { exact: true }).waitFor();
			assert.equal(await fields[0].count(), 1, 'active draft must remain mounted');
			assert.deepEqual(await values(), expected);
			await p.getByText('Bozza conservata. Riprova per verificare il diario prima di salvare.', { exact: true }).waitFor();
			assert.equal(await save.isDisabled(), true);
			assert.equal(await p.getByRole('heading', { name: 'Diario registrato', exact: true }).count(), 0);
			for (const field of fields) assert.equal(await field.isDisabled(), true);
			assert.equal(posts.length, 0);
			assert.equal(await count(), before);
			assert.equal(await p.getByLabel('Giorno', { exact: true }).inputValue(), day);
			await refresh.click();
			await held;
			assert.deepEqual(await values(), expected);
			assert.equal(await save.isDisabled(), true);
			assert.equal(await p.getByRole('heading', { name: 'Diario registrato', exact: true }).count(), 0);
			release();
			await save.and(p.locator('button:enabled')).waitFor();
			assert.deepEqual(await values(), expected);
			if (mode === 'portion') assert.equal(await p.getByText(food, { exact: true }).count(), 1);
			assert.equal(reads, 2);
			assert.equal(posts.length, 0);
			const receipt = p.waitForResponse((r) => r.request().method() === 'POST' && new URL(r.url()).pathname === endpoint);
			await save.click();
			const r = await receipt;
			assert.equal(r.status(), 200);
			assert.equal((await r.json()).status, 'applied');
			const entry = p.locator('[data-diary-entry]').filter({ hasText: mode === 'manual' ? expected[0] : food });
			await entry.waitFor();
			assert.equal(posts.length, 1);
			assert.equal(await count(), before + 1);
			if (mode === 'manual') {
				assert.equal(posts[0].protein, 27.5);
				assert.equal(posts[0].carbohydrate, 48);
				assert.equal(posts[0].fat, 13);
				assert.equal(posts[0].name, expected[0]);
				assert.match(await entry.innerText(), /419 kcal/);
			} else {
				assert.equal(posts[0].foodId, 'draft-food');
				assert.equal(posts[0].quantity, 2);
				assert.match(await entry.innerText(), /2 capsule/);
			}
			assert.equal(posts[0].day, day);
			assert.equal(posts[0].time, '09:47');
			await open.click();
			if (mode === 'manual') await fields[0].fill('Other day draft');
			else {
				await p.getByLabel('Cerca alimento', { exact: true }).fill(food);
				await p.getByRole('button', { name: food, exact: true }).click();
				await fields[0].fill('3');
			}
			await p.getByLabel('Giorno', { exact: true }).fill('2026-10-16');
			await p.getByRole('heading', { name: 'Diario registrato', exact: true }).waitFor();
			assert.equal(await save.count(), 0);
			assert.equal(posts.length, 1);
			await open.click();
			assert.equal(await fields[0].inputValue(), '');
			assert.equal(await p.getByLabel('Giorno', { exact: true }).inputValue(), '2026-10-16');
		} finally {
			release?.();
			await b.close();
			await s.close();
		}
	});
