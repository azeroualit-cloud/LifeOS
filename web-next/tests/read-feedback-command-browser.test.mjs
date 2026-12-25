import { test } from 'node:test';
import assert from 'node:assert/strict';
import { chromium } from 'playwright';
import { startAuthenticatedStage } from './helpers/authenticated-stage.mjs';

const errorMessage = 'Dati non disponibili. Riprova.';
const fixtures = [
	{
		name: 'Budget',
		path: '/api/v2/finance/budget-settings',
		route: '/#budget',
		title: 'Stime',
		open: 'Stime ricorrenti',
		loading: 'Aggiornamento stime.',
		pending: 'Riprova stima',
		save: 'Salva stima',
		cancel: 'Annulla stima',
		field: 'Importo stima',
		draft: '600',
		initial: '500',
		external: '650',
		conflict: 'Scarta e rileggi prima di salvare.',
		select: async (panel) => panel.getByLabel('Categoria stima', { exact: true }).selectOption('rent'),
		seed: (db) =>
			db
				.prepare(
					"INSERT INTO finance_budget_utility_v2(account_id,category_id,base_cents,changes_json) VALUES('synthetic','water',5000,'[]')",
				)
				.run(),
		externalCommand: (data) => ({
			requestId: crypto.randomUUID(),
			expectedRevision: data.profileRevision,
			catalogRevision: data.catalogRevision,
			categoryId: 'rent',
			fromMonth: data.currentMonth,
			estimateCents: 65000,
		}),
		fault: async (db) => {
			const row = await db
				.prepare("SELECT category_id,changes_json FROM finance_budget_utility_v2 WHERE account_id='synthetic' ORDER BY category_id LIMIT 1")
				.first();
			assert.ok(row);
			const put = (raw) =>
				db
					.prepare("UPDATE finance_budget_utility_v2 SET changes_json=? WHERE account_id='synthetic' AND category_id=?")
					.bind(raw, row.category_id)
					.run();
			await put('{}');
			return () => put(row.changes_json);
		},
		verify: async (db) => {
			const row = await db
				.prepare("SELECT estimate_cents FROM finance_budget_fixed_changes_v2 WHERE account_id='synthetic' AND category_id='rent'")
				.first();
			assert.equal(row.estimate_cents, 65000);
			assert.equal(
				(await db.prepare("SELECT COUNT(*) n FROM finance_budget_settings_receipts_v2 WHERE account_id='synthetic'").first()).n,
				1,
			);
		},
		hideOnFailure: true,
	},
];
const deferred = () => {
	let resolve;
	const promise = new Promise((r) => (resolve = r));
	return { promise, resolve };
};
async function snapshot(locator) {
	return {
		aria: await locator.ariaSnapshot(),
		dom: await locator.evaluate((el) => {
			const rect = el.getBoundingClientRect(),
				parent = el.parentElement,
				p = parent.getBoundingClientRect();
			return {
				tag: el.tagName,
				role: el.getAttribute('role'),
				className: el.className,
				text: el.innerText,
				typeAttr: el.getAttribute('type'),
				type: el.type ?? null,
				parent: parent.tagName + '.' + parent.className,
				index: [...parent.children].indexOf(el),
				x: rect.x - p.x,
				y: rect.y - p.y,
				w: rect.width,
				h: rect.height,
			};
		}),
	};
}
for (const f of fixtures) {
	test(
		f.name + ' preserves distinct durable draft and receipt controls through actual stale write and read 503',
		{ timeout: 30000 },
		async () => {
			const app = await startAuthenticatedStage();
			const browser = await chromium.launch({ channel: 'chrome', headless: true });
			const page = await browser.newPage({
				viewport: { width: Number(process.env.READ_FEEDBACK_WIDTH ?? 375), height: process.env.READ_FEEDBACK_WIDTH ? 900 : 812 },
			});
			await app.authorize(page);
			page.setDefaultTimeout(7500);
			const calls = { GET: 0, POST: 0 },
				gates = new Set();
			let heldGet = null,
				heldPost = null,
				failNext = false,
				initial = null;
			const hold = (method) => {
				const gate = { arrived: deferred(), release: deferred() };
				gates.add(gate);
				if (method === 'GET') heldGet = gate;
				else heldPost = gate;
				return gate;
			};
			try {
				await f.seed?.(app.DB);
				await page.route(
					(url) => url.pathname === f.path,
					async (route) => {
						const req = route.request(),
							method = req.method();
						if (method === 'GET' && f.query && !req.url().includes('?' + f.query)) {
							await route.continue();
							return;
						}
						calls[method]++;
						const gate = method === 'GET' ? heldGet : heldPost;
						if (method === 'GET') heldGet = null;
						else heldPost = null;
						const fault = method === 'GET' && failNext ? await f.fault(app.DB) : null;
						if (fault) failNext = false;
						let response;
						try {
							response = await route.fetch();
						} finally {
							if (fault) await fault();
						}
						if (method === 'GET' && response.status() === 200 && !initial) initial = await response.json();
						if (gate) {
							gate.arrived.resolve({ status: response.status(), body: await response.json() });
							await gate.release.promise;
						}
						await route.fulfill({ response });
					},
				);
				const initialGate = hold('GET');
				await page.goto(app.url + f.route);
				await page.getByRole('button', { name: f.open, exact: true }).click();
				const panel = page.getByRole('heading', { name: f.title, exact: true }).locator('..');
				const loading = panel.getByRole('status').filter({ hasText: f.loading });
				const error = panel.getByRole('alert').filter({ hasText: errorMessage });
				const retry = panel.getByRole('button', { name: 'Riprova', exact: true });
				const pending = panel.getByRole('button', { name: f.pending, exact: true });
				const save = panel.getByRole('button', { name: f.save, exact: true });
				const field = panel.getByLabel(f.field, { exact: true });
				assert.equal((await initialGate.arrived.promise).status, 200);
				await loading.waitFor();
				const geometry = { initialLoading: await snapshot(loading) };
				initialGate.release.resolve();
				await f.select(panel, f.initial);
				assert.equal(await field.inputValue(), f.initial);
				await field.fill(f.draft);
				assert.equal(await save.isEnabled(), true);
				assert.deepEqual(calls, { GET: 1, POST: 0 });

				// A second, normally authorized synthetic client updates the same object.
				const auth = 'Basic ' + Buffer.from('nas:' + app.password).toString('base64');
				const ex = await app.mf.dispatchFetch('http://localhost' + f.path, {
					method: 'POST',
					headers: {
						authorization: auth,
						origin: 'http://localhost',
						'content-type': 'application/json',
						'x-lifeos-scope': initial.clientScope,
					},
					body: JSON.stringify(f.externalCommand(initial)),
				});
				assert.equal(ex.status, 200);
				assert.equal((await ex.json()).status, 'applied');
				const stale = hold('POST');
				await save.click();
				const staleResponse = await stale.arrived.promise;
				assert.equal(staleResponse.status, 409);
				assert.equal(staleResponse.body.status, 'stale');
				await pending.waitFor();
				assert.equal(await pending.isDisabled(), true);
				assert.equal(await save.isDisabled(), true);
				assert.equal(await retry.count(), 0);
				assert.deepEqual(calls, { GET: 1, POST: 1 });

				failNext = true;
				const failed = hold('GET');
				stale.release.resolve();
				assert.equal((await failed.arrived.promise).status, 503);
				await loading.waitFor();
				assert.equal(await field.inputValue(), f.draft);
				assert.equal(await save.isDisabled(), true);
				geometry.refreshLoading = await snapshot(loading);
				failed.release.resolve();
				await error.waitFor();
				await retry.waitFor();
				assert.equal(await pending.count(), 0);
				if (f.hideOnFailure) {
					assert.equal(await field.count(), 0);
					assert.equal(await save.count(), 0);
				} else {
					assert.equal(await field.inputValue(), f.draft);
					assert.equal(await save.isDisabled(), true);
				}
				assert.deepEqual(calls, { GET: 2, POST: 1 });
				geometry.error = await snapshot(error);
				geometry.retry = await snapshot(retry);
				assert.equal(geometry.error.dom.index + 1, geometry.retry.dom.index);
				assert.equal(geometry.error.dom.parent, geometry.retry.dom.parent);
				assert.equal(geometry.retry.dom.tag, 'BUTTON');
				assert.equal(geometry.retry.dom.typeAttr, null);
				assert.equal(geometry.retry.dom.type, 'submit');

				const recovery = hold('GET');
				await retry.focus();
				await retry.press('Enter');
				assert.equal((await recovery.arrived.promise).status, 200);
				await loading.waitFor();
				geometry.retryLoading = await snapshot(loading);
				assert.equal(await error.count(), 0);
				assert.deepEqual(calls, { GET: 3, POST: 1 });
				recovery.release.resolve();
				await loading.waitFor({ state: 'detached' });
				// Existing stale conflict text and preserved draft become visible after revalidation.
				await panel.getByRole('alert').filter({ hasText: f.conflict }).waitFor();
				assert.equal(await field.inputValue(), f.draft);
				assert.equal(await save.isDisabled(), true);
				assert.equal(await retry.count(), 0);
				assert.equal(await pending.count(), 0);
				assert.deepEqual(calls, { GET: 3, POST: 1 });
				const cancel = panel.getByRole('button', { name: f.cancel, exact: true });
				assert.equal(await cancel.isEnabled(), true);
				await cancel.click();
				await f.select(panel, f.external);
				assert.equal(await field.inputValue(), f.external);
				await field.fill(f.draft);
				assert.equal(await save.isEnabled(), true);
				assert.deepEqual(calls, { GET: 3, POST: 1 });
				await f.verify(app.DB);
				console.log('FEEDBACK_EXTENSION_GEOMETRY ' + JSON.stringify({ name: f.name, geometry }));
			} finally {
				for (const gate of gates) gate.release.resolve();
				await browser.close();
				await app.close();
			}
		},
	);
}
