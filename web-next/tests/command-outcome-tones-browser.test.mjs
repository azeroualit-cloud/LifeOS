import { test } from 'node:test';
import assert from 'node:assert/strict';
import { chromium } from 'playwright';
import { startAuthenticatedStage } from './helpers/authenticated-stage.mjs';
const exact = (name) => ({ name, exact: true }),
	path = '/api/v2/finance/plans';
const reply = (p) => p.waitForResponse((r) => r.request().method() === 'POST' && new URL(r.url()).pathname === path);
const notice = (p, s) => p.getByRole('status').filter({ hasText: s });
async function tone(p, s, want) {
	const n = notice(p, s);
	await n.waitFor();
	assert.equal(await n.getAttribute('data-state-tone'), want);
	const result = await n.evaluate((el, want) => {
		const probe = document.createElement('span');
		probe.style.color = `var(--tone-${want})`;
		el.append(probe);
		const out = [getComputedStyle(el).color, getComputedStyle(probe).color];
		probe.remove();
		return out;
	}, want);
	assert.equal(result[0], result[1]);
}
test('Actual command outcomes carry explicit tones: applied, uncertain exact retry, real rejection', { timeout: 45000 }, async () => {
	const s = await startAuthenticatedStage();
	const b = await chromium.launch({ channel: 'chrome', headless: true });
	const p = await b.newPage({ viewport: { width: 375, height: 900 }, reducedMotion: 'reduce' });
	p.setDefaultTimeout(7500);
	let release;
	try {
		await s.authorize(p);
		await p.goto(s.url + '/#plans');
		await p.getByRole('button', exact('Nuovo piano')).click();
		await p.getByLabel('Nome piano', { exact: true }).fill('Receipt outcome fixture');
		await p.getByLabel('Categoria piano', { exact: true }).selectOption('service');
		await p.getByLabel('Importo piano', { exact: true }).fill('100');
		let res = reply(p);
		await p.getByRole('button', exact('Crea piano')).click();
		assert.equal(await (await res).status(), 200);
		await tone(p, 'Modifica salvata.', 'positive');
		const row = p.locator('.panel').filter({ has: p.getByRole('heading', exact('Receipt outcome fixture')) });
		await row.getByRole('button', exact('Rinomina piano')).click();
		await p.getByLabel('Nome piano', { exact: true }).fill('Uncertain receipt fixture');
		const posts = [];
		p.on('request', (r) => {
			if (r.method() === 'POST' && new URL(r.url()).pathname === path) posts.push(r.postDataJSON());
		});
		let entered;
		const held = new Promise((r) => (entered = r)),
			hold = new Promise((r) => (release = r));
		const trap = async (r) => {
			entered();
			await hold;
			await r.abort('failed');
		};
		await p.route('**' + path, trap);
		await p.getByRole('button', exact('Salva nome piano')).click();
		await held;
		assert.equal(await notice(p, 'Modifica salvata.').count(), 0, 'previous success cleared while request held');
		assert.equal(await p.locator('[data-state-tone="positive"]').count(), 0);
		release();
		await tone(p, 'Risposta non ricevuta. Riprova lo stesso salvataggio senza duplicarlo.', 'attention');
		await p.unroute('**' + path, trap);
		assert.equal(posts.length, 1);
		res = reply(p);
		await p.getByRole('button', exact('Riprova')).click();
		assert.equal(await (await res).status(), 200);
		await tone(p, 'Modifica salvata.', 'positive');
		assert.equal(posts.length, 2);
		assert.deepEqual(posts[0], posts[1]);
		await p.getByRole('heading', exact('Uncertain receipt fixture')).waitFor();
		await p.getByRole('button', exact('Rinomina piano')).click();
		await p.getByLabel('Nome piano', { exact: true }).fill('x'.repeat(121));
		res = reply(p);
		await p.getByRole('button', exact('Salva nome piano')).click();
		assert.equal(await (await res).status(), 400);
		await tone(p, 'Modifica non valida o non autorizzata. Correggi la bozza.', 'negative');
		assert.equal(await p.getByLabel('Nome piano', { exact: true }).inputValue(), 'x'.repeat(121));
		assert.equal(await p.getByRole('heading', exact('Uncertain receipt fixture')).count(), 1);
	} finally {
		release?.();
		await b.close();
		await s.close();
	}
});
