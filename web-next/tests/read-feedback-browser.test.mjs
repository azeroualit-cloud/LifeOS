import { test } from 'node:test';
import assert from 'node:assert/strict';
import { chromium } from 'playwright';
import { startAuthenticatedStage } from './helpers/authenticated-stage.mjs';

const errorMessage = 'Dati non disponibili. Riprova.';
const fixtures = [
	{
		name: 'TDEE',
		path: '/api/v2/health/tdee',
		route: '/#stats',
		title: 'TDEE',
		open: 'Criteri TDEE',
		loading: 'Calcolo TDEE.',
		retry: 'Riprova TDEE',
		save: 'Salva criteri TDEE',
		field: 'Energia per kg (kcal)',
		initial: '7700',
		draft: '8000',
		external: '7900',
		conflict: 'Criteri cambiati. Scarta la bozza.',
		seed: async (db, value) => {
			await db
				.prepare(
					"INSERT INTO web_settings(key,doc,modified) VALUES('tdee-criteria-v1',?,?) ON CONFLICT(key) DO UPDATE SET doc=excluded.doc,modified=excluded.modified",
				)
				.bind(
					JSON.stringify({ criteria: { days: 14, energyPerKG: Number(value), maxMissingPercent: 15, slope: 'median' } }),
					value === '7700' ? 1 : 2,
				)
				.run();
		},
		fail: async (db) => db.prepare("UPDATE web_settings SET doc='{}' WHERE key='tdee-criteria-v1'").run(),
		trigger: async (page, panel, n) => page.getByLabel('Giorno', { exact: true }).fill('2026-10-0' + n),
	},
	{
		name: 'Planning',
		path: '/api/v2/finance/planning-settings',
		route: '/#overview',
		title: 'Pianificazione',
		open: 'Obiettivi risparmio',
		loading: 'Aggiornamento obiettivi.',
		retry: 'Riprova',
		save: 'Salva obiettivi risparmio',
		field: 'Risparmio mensile',
		initial: '300',
		draft: '450',
		external: '400',
		conflict: 'Obiettivi cambiati altrove. Scarta la bozza prima di salvare.',
		seed: async (db, value) => {
			await db
				.prepare(
					"INSERT INTO source_rows(sheet,row_number,values_json) VALUES('Budget',14,?) ON CONFLICT(sheet,row_number) DO UPDATE SET values_json=excluded.values_json",
				)
				.bind(JSON.stringify(['keep', ...Array(13).fill(''), Number(value)]))
				.run();
		},
		fail: async (db) => db.prepare("UPDATE source_rows SET values_json='{}' WHERE sheet='Budget' AND row_number=14").run(),
		trigger: async (page, panel) => {
			const button = panel.getByRole('button', { name: 'Obiettivi risparmio', exact: true });
			await button.click();
			await button.click();
		},
	},
];

function deferred() {
	let resolve;
	const promise = new Promise((r) => (resolve = r));
	return { promise, resolve };
}
async function feedbackGeometry(locator) {
	const markup = await locator.ariaSnapshot();
	const dom = await locator.evaluate((el) => {
		const rect = el.getBoundingClientRect(),
			parent = el.parentElement,
			pr = parent.getBoundingClientRect();
		return {
			tag: el.tagName,
			role: el.getAttribute('role'),
			className: el.className,
			text: el.innerText,
			typeAttr: el.getAttribute('type'),
			type: el.type ?? null,
			parent: parent.tagName + '.' + parent.className,
			index: [...parent.children].indexOf(el),
			x: rect.x - pr.x,
			y: rect.y - pr.y,
			w: rect.width,
			h: rect.height,
		};
	});
	return { markup, dom };
}
for (const f of fixtures) {
	test(f.name + ' status, actual 503, keyboard retry and stale draft behavior remain identical', { timeout: 30000 }, async () => {
		const app = await startAuthenticatedStage();
		const browser = await chromium.launch({ channel: 'chrome', headless: true });
		const page = await browser.newPage({
			viewport: { width: Number(process.env.READ_FEEDBACK_WIDTH ?? 375), height: process.env.READ_FEEDBACK_WIDTH ? 900 : 812 },
		});
		await app.authorize(page);
		page.setDefaultTimeout(7500);
		const calls = { GET: 0, POST: 0 };
		let held = null;
		const gates = new Set();
		try {
			await f.seed(app.DB, f.initial);
			// Hold actual authenticated Workerd responses; no fabricated status, bodies or tokens.
			await page.route(
				(url) => url.pathname === f.path,
				async (route) => {
					const method = route.request().method();
					calls[method]++;
					const gate = held;
					const response = await route.fetch();
					if (gate) {
						held = null;
						gate.arrived.resolve(response.status());
						await gate.release.promise;
					}
					await route.fulfill({ response });
				},
			);
			const hold = () => {
				const gate = { arrived: deferred(), release: deferred() };
				held = gate;
				gates.add(gate);
				return gate;
			};
			const initialGate = hold();
			await page.goto(app.url + f.route);
			const panel = page.getByRole('heading', { name: f.title, exact: true }).locator('..');
			await panel.waitFor();
			const open = panel.getByRole('button', { name: f.open, exact: true });
			await open.click();
			const loading = panel.getByRole('status').filter({ hasText: f.loading });
			const error = panel.getByRole('alert').filter({ hasText: errorMessage });
			const retry = panel.getByRole('button', { name: f.retry, exact: true });
			const field = panel.getByLabel(f.field, { exact: true });
			const save = panel.getByRole('button', { name: f.save, exact: true });
			assert.equal(await initialGate.arrived.promise, 200);
			await loading.waitFor();
			const geometry = { initialLoading: await feedbackGeometry(loading) };
			initialGate.release.resolve();
			await field.waitFor();
			assert.equal(await field.inputValue(), f.initial);
			await field.fill(f.draft);
			assert.equal(await save.isEnabled(), true);
			assert.deepEqual(calls, { GET: 1, POST: 0 });

			await f.fail(app.DB);
			const failedGate = hold();
			await f.trigger(page, panel, 1);
			assert.equal(await failedGate.arrived.promise, 503);
			await loading.waitFor();
			assert.equal(await field.inputValue(), f.draft);
			assert.equal(await save.isDisabled(), true);
			geometry.refreshLoading = await feedbackGeometry(loading);
			failedGate.release.resolve();
			await error.waitFor();
			await retry.waitFor();
			assert.equal(await field.inputValue(), f.draft);
			assert.equal(await save.isDisabled(), true);
			assert.equal(await loading.count(), 0);
			assert.deepEqual(calls, { GET: 2, POST: 0 });
			geometry.error = await feedbackGeometry(error);
			geometry.retry = await feedbackGeometry(retry);
			assert.equal(geometry.error.dom.index + 1, geometry.retry.dom.index);
			assert.equal(geometry.error.dom.parent, geometry.retry.dom.parent);
			assert.equal(geometry.retry.dom.tag, 'BUTTON');
			assert.equal(geometry.retry.dom.typeAttr, null);
			assert.equal(geometry.retry.dom.type, 'submit');

			await f.seed(app.DB, f.initial);
			const recovery = hold();
			await retry.focus();
			await retry.press('Enter');
			assert.equal(await recovery.arrived.promise, 200);
			await loading.waitFor();
			assert.equal(await save.isDisabled(), true);
			assert.equal(await field.inputValue(), f.draft);
			assert.equal(await error.count(), 0);
			assert.deepEqual(calls, { GET: 3, POST: 0 });
			geometry.retryLoading = await feedbackGeometry(loading);
			recovery.release.resolve();
			await page.waitForFunction(
				(name) => [...document.querySelectorAll('button')].some((b) => b.textContent === name && !b.disabled),
				f.save,
			);
			assert.equal(await field.inputValue(), f.draft);
			assert.equal(await loading.count(), 0);
			assert.equal(await error.count(), 0);
			assert.equal(await retry.count(), 0);
			assert.deepEqual(calls, { GET: 3, POST: 0 });

			await f.seed(app.DB, f.external);
			const fresh = hold();
			await f.trigger(page, panel, 2);
			assert.equal(await fresh.arrived.promise, 200);
			fresh.release.resolve();
			await panel.getByRole('alert').filter({ hasText: f.conflict }).waitFor();
			assert.equal(await field.inputValue(), f.draft);
			assert.equal(await save.isDisabled(), true);
			assert.deepEqual(calls, { GET: 4, POST: 0 });
			await panel.getByRole('button', { name: 'Annulla', exact: true }).click();
			assert.equal(await field.inputValue(), f.external);
			await field.fill(f.draft);
			assert.equal(await save.isEnabled(), true);
			assert.deepEqual(calls, { GET: 4, POST: 0 });
			console.log('FEEDBACK_GEOMETRY ' + JSON.stringify({ name: f.name, geometry }));
		} finally {
			for (const gate of gates) gate.release.resolve();
			await browser.close();
			await app.close();
		}
	});
}
