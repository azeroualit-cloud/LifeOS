import { test } from 'node:test';
import assert from 'node:assert/strict';
import { chromium } from 'playwright';
import { startAuthenticatedStage } from './helpers/authenticated-stage.mjs';
const month = '2026-10',
	path = '/api/v2/alerts',
	settings = path + '/settings',
	name = 'Regola sintetica disattiva';
async function openDraft(p) {
	await p.getByRole('button', { name: 'Nuova regola', exact: true }).click();
	const f = {
		name: p.getByLabel('Nome regola', { exact: true }),
		category: p.getByLabel('Categoria regola', { exact: true }),
		amount: p.getByLabel('Soglia euro', { exact: true }),
		time: p.getByLabel('Ora avviso', { exact: true }),
		delivery: p.getByLabel('Consegna', { exact: true }),
		active: p.getByLabel('Regola attiva', { exact: true }),
		save: p.getByRole('button', { name: 'Salva regola', exact: true }),
	};
	await f.name.fill(name);
	await f.category.selectOption('objects');
	await f.amount.fill('167');
	await f.time.fill('20:45');
	await f.delivery.selectOption('silent');
	assert.equal(await f.active.isChecked(), false);
	return f;
}
const values = (f) => Promise.all([f.name, f.category, f.amount, f.time, f.delivery].map((x) => x.inputValue()));
const expected = [name, 'objects', '167', '20:45', 'silent'];
for (const mode of ['draft', 'receipt'])
	test(`Global disabled alert ${mode} survives unrelated report transitions`, async () => {
		const s = await startAuthenticatedStage(),
			b = await chromium.launch({ channel: 'chrome', headless: true });
		let release;
		try {
			const p = await b.newPage({ viewport: { width: 375, height: 900 } });
			p.setDefaultTimeout(7500);
			await s.authorize(p);
			await p.clock.setFixedTime(new Date(month + '-15T12:00:00Z'));
			await p.goto(s.url + '/#alerts');
			const f = await openDraft(p);
			assert.deepEqual(await values(f), expected);
			const posts = [],
				settingsReads = [];
			p.on('request', (r) => {
				if (r.method() === 'POST' && new URL(r.url()).pathname === settings) posts.push(r.postDataJSON());
				if (r.method() === 'GET' && new URL(r.url()).pathname === settings) settingsReads.push(r.url());
			});
			const state = () => s.DB.prepare("SELECT doc,modified FROM web_settings WHERE key='alerts'").first();
			const log = async () => (await s.DB.prepare('SELECT count(*) n FROM web_alert_log').first()).n;
			const before = await state(),
				beforeLog = await log();
			const retry = p.getByRole('button', { name: 'Riprova salvataggio regola', exact: true });
			let entered;
			const hold = new Promise((r) => (release = r)),
				held = new Promise((r) => (entered = r));
			if (mode === 'draft') {
				let reads = 0;
				await p.route('**' + path + '?month=' + month, async (r) => {
					if (++reads === 1) await r.fulfill({ status: 503, body: 'Unavailable' });
					else if (reads === 2) {
						const res = await r.fetch();
						entered();
						await hold;
						await r.fulfill({ response: res });
					} else await r.continue();
				});
				const refresh = p.getByRole('button', { name: 'Aggiorna', exact: true });
				await refresh.click();
				await p.getByText('Dati non disponibili. Riprova.', { exact: true }).waitFor();
				assert.equal(await f.name.count(), 1, 'ordinary global rule editor remains mounted');
				assert.deepEqual(await values(f), expected);
				assert.equal(await f.save.isDisabled(), true);
				assert.equal(await p.getByRole('heading', { name: "Spese da tenere d'occhio", exact: true }).count(), 0);
				assert.equal(posts.length, 0);
				assert.deepEqual(await state(), before);
				await refresh.click();
				await held;
				assert.deepEqual(await values(f), expected);
				assert.equal(await f.save.isDisabled(), true);
				release();
				await f.save.and(p.locator('button:enabled')).waitFor();
				assert.deepEqual(await values(f), expected);
				const next = p.waitForResponse(
					(r) =>
						r.request().method() === 'GET' &&
						new URL(r.url()).pathname === path &&
						new URL(r.url()).searchParams.get('month') === '2026-11',
				);
				await p.getByLabel('Mese', { exact: true }).fill('2026-11');
				await next;
				await f.save.and(p.locator('button:enabled')).waitFor();
				assert.deepEqual(await values(f), expected);
				assert.equal(settingsReads.length, 0);
				assert.equal(posts.length, 0);
				const res = p.waitForResponse((r) => r.request().method() === 'POST' && new URL(r.url()).pathname === settings);
				await f.save.click();
				assert.equal((await res).status(), 200);
				await p.getByText('Configurazione salvata.', { exact: true }).waitFor();
				assert.equal(posts.length, 1);
			} else {
				let interrupted = false;
				await p.route('**' + settings, async (r) => {
					if (r.request().method() !== 'POST' || interrupted) return r.continue();
					interrupted = true;
					const res = await r.fetch();
					assert.equal(res.status(), 200);
					await r.abort();
				});
				await f.save.click();
				await p.getByText('Risposta non confermata. Riprova lo stesso salvataggio.', { exact: true }).waitFor();
				const saved = await state();
				const rule = JSON.parse(saved.doc).rules.find((r) => r.name === name);
				assert.equal(rule.enabled, false);
				assert.equal(posts.length, 1);
				assert.equal(await retry.count(), 1);
				await p.route('**' + path + '?month=2026-11', async (r) => {
					const res = await r.fetch();
					entered();
					await hold;
					await r.fulfill({ response: res });
				});
				await p.getByLabel('Mese', { exact: true }).fill('2026-11');
				await held;
				assert.equal(await retry.count(), 1, 'uncertain button persists while report changes');
				assert.equal(await retry.isDisabled(), true);
				assert.deepEqual(await state(), saved);
				assert.equal(posts.length, 1);
				release();
				await retry.and(p.locator('button:enabled')).waitFor();
				assert.equal(settingsReads.length, 0);
				assert.equal(posts.length, 1);
				const res = p.waitForResponse((r) => r.request().method() === 'POST' && new URL(r.url()).pathname === settings);
				await retry.click();
				const receipt = await res;
				assert.equal(receipt.status(), 200);
				assert.equal((await receipt.json()).status, 'applied');
				await p.getByText('Configurazione salvata.', { exact: true }).waitFor();
				assert.equal(posts.length, 2);
				assert.deepEqual(posts[1], posts[0]);
				assert.deepEqual(await state(), saved);
				await retry.waitFor({ state: 'detached' });
			}
			const final = JSON.parse((await state()).doc).rules.filter((r) => r.name === name);
			assert.equal(final.length, 1);
			assert.equal(final[0].enabled, false);
			assert.equal(final[0].params.categoryId, 'objects');
			assert.equal(final[0].params.amount, 167);
			assert.equal(final[0].time, '20:45');
			assert.equal(final[0].delivery, 'silent');
			assert.equal(await log(), beforeLog);
		} finally {
			release?.();
			await b.close();
			await s.close();
		}
	});
