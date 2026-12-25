import { test } from 'node:test';
import { chromium } from 'playwright';
import assert from 'node:assert/strict';
import { startAuthenticatedStage } from './helpers/authenticated-stage.mjs';
for (const variant of ['hide', 'reorder'])
	test(`Stack recovery remains visible after ${variant} and reload`, async () => {
		const app = await startAuthenticatedStage(),
			b = await chromium.launch({ channel: 'chrome', headless: true });
		try {
			for (const [id, name, micro] of [
				['stack-mg', 'Magnesio prova', { magnesium: 3500 }],
				['stack-k', 'Potassio prova', { potassium: 10500 }],
			]) {
				await app.DB.prepare(
					"INSERT INTO web_foods(id,name,family,basis,not_declared,micro,updated_at) VALUES(?,?,'supplement','g',1,?,'2026-12-01T12:00:00Z')",
				)
					.bind(id, name, JSON.stringify(micro))
					.run();
				await app.DB.prepare('INSERT INTO web_foods_app VALUES(?,?)')
					.bind(id, JSON.stringify({ supplementUnit: 'capsule' }))
					.run();
			}
			const p = await b.newPage({ viewport: { width: 375, height: 900 } });
			p.setDefaultTimeout(7500);
			await app.authorize(p);
			await p.goto(app.url + '/#nutrition');
			await p.getByRole('button', { name: 'Stack integratori', exact: true }).click();
			await p.getByRole('button', { name: 'Nuova stack', exact: true }).click();
			await p.getByLabel('Nome stack', { exact: true }).fill('Mattina');
			await p.getByRole('button', { name: 'Aggiungi Magnesio prova', exact: true }).click();
			await p.getByLabel('Dose Magnesio prova', { exact: true }).fill('2');
			await p.getByRole('button', { name: 'Aggiungi Potassio prova', exact: true }).click();
			await p.getByLabel('Dose Potassio prova', { exact: true }).fill('1');
			await p.getByRole('button', { name: 'Salva stack', exact: true }).click();
			await p.getByText('Mattina', { exact: true }).waitFor();
			await p.getByLabel('Ora stack', { exact: true }).fill('09:30');
			let posts = [];
			await p.route('**/api/v2/nutrition/stacks/record', async (r) => {
				posts.push(r.request().postDataJSON());
				if (posts.length > 1) return r.continue();
				const reply = await r.fetch();
				assert.equal(reply.status(), 200);
				await r.abort();
			});
			await p.getByRole('button', { name: 'Registra Mattina', exact: true }).click();
			await p.getByText('Risposta non ricevuta. Riprova lo stesso salvataggio senza duplicarlo.', { exact: true }).waitFor();
			const count = () => app.DB.prepare('SELECT count(*) n FROM web_food_diary WHERE deleted=0').first();
			const journal = () =>
				p.evaluate(() =>
					Object.keys(sessionStorage)
						.filter((k) => k.endsWith(':supplement-stack'))
						.map((k) => sessionStorage.getItem(k)),
				);
			const prior = await journal();
			assert.equal(prior.length, 1);
			assert.equal((await count()).n, 2);
			const retry = p.getByRole('button', { name: 'Riprova stack', exact: true });
			const add = p.getByRole('button', { name: 'Aggiungi voce', exact: true });
			await p.getByRole('button', { name: 'Stack integratori', exact: true }).click();
			await retry.waitFor();
			assert.equal(await retry.count(), 1);
			assert.equal(posts.length, 1);
			await p.getByText('Personalizza vista', { exact: true }).click();
			if (variant === 'hide') await p.getByLabel('Mostra Stack integratori', { exact: true }).uncheck();
			else await p.getByRole('button', { name: 'Sposta su Stack integratori', exact: true }).click();
			const refreshed = p.waitForResponse((r) => r.url().includes('web-layout?page=nutrition') && r.request().method() === 'GET');
			const response = p.waitForResponse((r) => r.url().includes('web-layout?page=nutrition') && r.request().method() === 'POST');
			await p.getByRole('button', { name: 'Salva vista', exact: true }).click();
			assert.equal((await response).status(), 200);
			const stored = await refreshed;
			assert.equal(stored.status(), 200);
			await stored.finished();
			const layout = (await stored.json()).layout;
			assert.equal(layout.groups.diary.hidden.includes('stacks'), variant === 'hide');
			if (variant === 'reorder') assert.ok(layout.groups.diary.order.indexOf('stacks') < layout.groups.diary.order.indexOf('supplements'));
			if (variant === 'hide') await p.getByRole('button', { name: 'Stack integratori', exact: true }).waitFor({ state: 'detached' });
			await retry.waitFor();
			assert.equal(await retry.count(), 1);
			assert.equal(await add.isDisabled(), true);
			assert.deepEqual(await journal(), prior);
			assert.equal(posts.length, 1);
			await p.reload();
			await retry.waitFor();
			assert.equal(await retry.count(), 1);
			assert.equal(await add.isDisabled(), true);
			assert.deepEqual(await journal(), prior);
			assert.equal(posts.length, 1);
			if (variant === 'hide') assert.equal(await p.getByRole('button', { name: 'Stack integratori', exact: true }).count(), 0);
			const receipt = p.waitForResponse((r) => r.url().endsWith('/nutrition/stacks/record') && r.status() === 200);
			await retry.click();
			await receipt;
			await p.waitForFunction(() => !Object.keys(sessionStorage).some((k) => k.endsWith(':supplement-stack')));
			await retry.waitFor({ state: 'detached' });
			await p.waitForFunction(() =>
				[...document.querySelectorAll('button')].some((b) => b.textContent.trim() === 'Aggiungi voce' && !b.disabled),
			);
			assert.equal(posts.length, 2);
			assert.deepEqual(posts[1], posts[0]);
			assert.equal((await count()).n, 2);
			await p.getByText('Personalizza vista', { exact: true }).click();
			assert.equal(await p.getByLabel('Mostra Stack integratori', { exact: true }).isChecked(), variant !== 'hide');
			assert.deepEqual(
				JSON.parse((await app.DB.prepare("SELECT doc FROM web_settings WHERE key='web-layout-v1:nutrition'").first()).doc),
				layout,
			);
		} finally {
			await b.close();
			await app.close();
		}
	});
