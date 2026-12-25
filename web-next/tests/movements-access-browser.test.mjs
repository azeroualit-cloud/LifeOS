import { test } from 'node:test';
import assert from 'node:assert/strict';
import { chromium, webkit } from 'playwright';
import { startMovementsAccessFixture } from './helpers/movements-access-fixture.mjs';

const listPath = '/api/v2/finance/movements';
async function runFixture(testBody) {
	const fixture = await startMovementsAccessFixture();
	let browser;
	try {
		browser =
			process.env.LIFEOS_MOVEMENT_BROWSER === 'webkit'
				? await webkit.launch({ headless: true })
				: await chromium.launch({ channel: 'chrome', headless: true });
		const page = await browser.newPage({ viewport: { width: 375, height: 812 } });
		page.setDefaultTimeout(7500);
		await page.goto(fixture.url + '/#movements');
		await page.getByRole('button', { name: 'Nuovo movimento', exact: true }).waitFor();
		await testBody(fixture, page);
	} finally {
		await browser?.close();
		await fixture.close();
	}
}

async function deniedList(f, page, code) {
	f.control.getMode = code === 401 ? 'session401' : 'session403';
	const denied = page.waitForResponse((r) => new URL(r.url()).pathname === listPath && r.status() === code);
	await page.getByRole('button', { name: 'Aggiorna', exact: true }).click();
	await denied;
	await page.getByRole('alert').filter({ hasText: 'Autenticazione richiesta' }).waitFor();
}

test('Movements session refusal hides previous category names and search, no stale filter access', async () => {
	await runFixture(async (f, page) => {
		const category = page.getByLabel('Categoria', { exact: true });
		const search = page.getByLabel('Cerca movimento', { exact: true });
		await category.locator('option').filter({ hasText: 'Benzina' }).waitFor({ state: 'attached' });
		await search.fill('Synthetic prior search');
		await page.getByText('Nessun movimento corrispondente ai filtri.', { exact: true }).waitFor();
		await deniedList(f, page, 401);
		const evidence = {
			categoryCount: await category.count(),
			searchValue: (await search.count()) ? await search.inputValue() : null,
			categoryEnabled: (await category.count()) ? await category.isEnabled() : false,
		};
		console.log(JSON.stringify({ kind: '401', ...evidence, statuses: f.calls.map((c) => c.status) }));
		assert.equal(evidence.categoryCount, 0, 'old catalog must not remain after confirmed denial');
	});
});

test('Movements lost exact create receipt cannot be retried after actual production adapter session denial', async () => {
	await runFixture(async (f, page) => {
		await page.getByRole('button', { name: 'Nuovo movimento', exact: true }).click();
		await page.getByLabel('Descrizione', { exact: true }).fill('Synthetic scope retry');
		await page.getByLabel('Importo', { exact: true }).fill('12,34');
		await page.getByLabel('Categoria movimento', { exact: true }).selectOption({ label: 'Benzina' });
		const createPath = listPath + '/create';
		await page.route(
			'**' + createPath,
			async (route) => {
				const result = await route.fetch();
				assert.equal(result.status(), 200);
				await route.abort();
			},
			{ times: 1 },
		);
		await page.getByRole('button', { name: 'Registra movimento', exact: true }).click();
		const retry = page.getByRole('button', { name: 'Riprova registrazione', exact: true });
		await retry.waitFor();
		const key = 'lifeos:v2:' + f.datasets.A.scope + ':create';
		const journalBefore = await page.evaluate((k) => localStorage.getItem(k), key);
		assert.ok(journalBefore);
		await deniedList(f, page, 403);
		const retryEnabled = (await retry.count()) ? await retry.isEnabled() : false;
		f.control.postMode = 'session403';
		if (retryEnabled) {
			const denied = page.waitForResponse((r) => new URL(r.url()).pathname === createPath && r.status() === 403);
			await retry.click();
			await denied;
		}
		const posts = f.calls.filter((c) => c.method === 'POST');
		const journalAfter = await page.evaluate((k) => localStorage.getItem(k), key);
		assert.equal(journalAfter, journalBefore);
		const count = (
			await f.datasets.A.stage.DB.prepare("SELECT count(*) n FROM movements WHERE description='Synthetic scope retry'").first()
		).n;
		console.log(
			JSON.stringify({
				kind: '403',
				retryEnabled,
				postStatuses: posts.map((c) => c.status),
				sameCommand: posts.length === 2 && JSON.stringify(posts[0].body) === JSON.stringify(posts[1].body),
				journalPreserved: true,
				count,
			}),
		);
		assert.equal(count, 1);
		assert.equal((await f.datasets.A.stage.DB.prepare('SELECT count(*) n FROM finance_ledger_create_receipts_v2').first()).n, 1);
		assert.equal(
			(
				await f.datasets.A.stage.DB.prepare(
					"SELECT count(*) n FROM account_balance_events WHERE movement_source_row IN (SELECT source_row FROM movements WHERE description='Synthetic scope retry')",
				).first()
			).n,
			1,
		);
		assert.equal(posts.length, 1, 'no additional POST may be emitted from denied UI');
		f.control.getMode = 'normal';
		f.control.postMode = 'normal';
		await page.getByRole('button', { name: 'Riprova accesso', exact: true }).click();
		await retry.waitFor();
		await retry.click();
		await retry.waitFor({ state: 'detached' });
		const reconciled = f.calls.filter((c) => c.method === 'POST');
		assert.equal(reconciled.length, 2);
		assert.deepEqual(reconciled[0].body, reconciled[1].body);
		assert.equal(
			(await f.datasets.A.stage.DB.prepare("SELECT count(*) n FROM movements WHERE description='Synthetic scope retry'").first()).n,
			1,
		);
	});
});

test('Movements ordinary 503 preserves unsaved create form through same-scope recovery', async () => {
	await runFixture(async (f, page) => {
		await page.getByRole('button', { name: 'Nuovo movimento', exact: true }).click();
		const draft = page.getByLabel('Descrizione', { exact: true });
		await draft.fill('Synthetic unsaved 503 draft');
		f.control.getMode = 'transient';
		const failure = page.waitForResponse((r) => new URL(r.url()).pathname === listPath && r.status() === 503);
		await page.getByRole('button', { name: 'Aggiorna', exact: true }).click();
		await failure;
		await page.getByRole('alert').filter({ hasText: 'Dati non disponibili' }).waitFor();
		const formCountAfterError = await draft.count();
		assert.equal(await page.getByRole('button', { name: 'Registra movimento', exact: true }).isEnabled(), false);
		f.control.getMode = 'normal';
		await page.getByRole('button', { name: 'Aggiorna', exact: true }).click();
		await draft.waitFor();
		const valueAfterRecovery = await draft.inputValue();
		console.log(
			JSON.stringify({
				kind: '503',
				formCountAfterError,
				valueAfterRecovery,
				postCount: f.calls.filter((c) => c.method === 'POST').length,
			}),
		);
		assert.equal(
			valueAfterRecovery,
			'Synthetic unsaved 503 draft',
			'ordinary transport failure should not silently discard unsaved same-scope form',
		);
	});
});

test('Authenticated resource refusal on old-scope command cannot write into new dataset', async () => {
	await runFixture(async (f, page) => {
		await page.getByRole('button', { name: 'Nuovo movimento', exact: true }).click();
		await page.getByLabel('Descrizione', { exact: true }).fill('Synthetic wrong scope');
		await page.getByLabel('Importo', { exact: true }).fill('12,34');
		await page.getByLabel('Categoria movimento', { exact: true }).selectOption({ label: 'Benzina' });
		f.control.postDataset = 'B';
		const rejected = page.waitForResponse((r) => new URL(r.url()).pathname === listPath + '/create' && r.status() === 403);
		await page.getByRole('button', { name: 'Registra movimento', exact: true }).click();
		await rejected;
		const retry = page.getByRole('button', { name: 'Riprova registrazione', exact: true });
		await page.getByRole('alert').filter({ hasText: 'Movimenti non autorizzati' }).waitFor();
		const key = 'lifeos:v2:' + f.datasets.A.scope + ':create';
		assert.ok(await page.evaluate((k) => localStorage.getItem(k), key));
		const a = (await f.datasets.A.stage.DB.prepare("SELECT count(*) n FROM movements WHERE description='Synthetic wrong scope'").first()).n;
		const b = (await f.datasets.B.stage.DB.prepare("SELECT count(*) n FROM movements WHERE description='Synthetic wrong scope'").first()).n;
		console.log(
			JSON.stringify({
				kind: 'scope-resource-403',
				a,
				b,
				retryEnabled: (await retry.count()) ? await retry.isEnabled() : false,
				postCount: f.calls.filter((c) => c.method === 'POST').length,
			}),
		);
		assert.equal(a, 0);
		assert.equal(b, 0);
		assert.equal(await retry.count(), 0, 'resource refusal should gate its family until verified revalidation');
		await page.getByRole('link', { name: 'Calendario', exact: true }).click();
		await page.getByRole('heading', { name: 'Calendario', exact: true }).waitFor();
		await page.getByRole('button', { name: 'Nuovo incontro', exact: true }).waitFor();
		await page.getByRole('link', { name: 'Movimenti', exact: true }).click();
		await page.getByRole('alert').filter({ hasText: 'Movimenti non autorizzati' }).waitFor();
		f.control.postDataset = null;
		await page.getByRole('button', { name: 'Aggiorna', exact: true }).click();
		await retry.waitFor();
		await retry.click();
		await retry.waitFor({ state: 'detached' });
		const posts = f.calls.filter((c) => c.method === 'POST');
		assert.equal(posts.length, 2);
		assert.deepEqual(posts[0].body, posts[1].body);
	});
});

test('A pending receipt held across a newer verified B view never rebinds B journals or editor', async () => {
	await runFixture(async (f, page) => {
		await page.getByRole('button', { name: 'Nuovo movimento', exact: true }).click();
		await page.getByLabel('Descrizione', { exact: true }).fill('Synthetic held receipt');
		await page.getByLabel('Importo', { exact: true }).fill('17,10');
		await page.getByLabel('Categoria movimento', { exact: true }).selectOption({ label: 'Benzina' });
		let entered, release;
		const arrived = new Promise((resolve) => {
				entered = resolve;
			}),
			wait = new Promise((resolve) => {
				release = resolve;
			});
		f.control.holdPost = { entered, wait };
		await page.getByRole('button', { name: 'Registra movimento', exact: true }).click();
		await arrived;
		const aKey = 'lifeos:v2:' + f.datasets.A.scope + ':create';
		const bKey = 'lifeos:v2:' + f.datasets.B.scope + ':create';
		assert.ok(await page.evaluate((k) => localStorage.getItem(k), aKey));
		f.control.dataset = 'B';
		await page.getByRole('link', { name: 'Categorie', exact: true }).click();
		await page.getByText('Benzina', { exact: true }).waitFor();
		await page.getByRole('link', { name: 'Movimenti', exact: true }).click();
		await page.getByRole('button', { name: 'Nuovo movimento', exact: true }).waitFor();
		assert.equal(await page.getByRole('button', { name: 'Riprova registrazione', exact: true }).count(), 0);
		release();
		await page.waitForTimeout(300);
		assert.equal(await page.getByRole('button', { name: 'Riprova registrazione', exact: true }).count(), 0);
		assert.equal(await page.getByLabel('Descrizione', { exact: true }).count(), 0);
		assert.equal(await page.evaluate((k) => localStorage.getItem(k), bKey), null);
		assert.ok(await page.evaluate((k) => localStorage.getItem(k), aKey));
		assert.equal(
			(await f.datasets.A.stage.DB.prepare("SELECT count(*) n FROM movements WHERE description='Synthetic held receipt'").first()).n,
			1,
		);
		assert.equal(
			(await f.datasets.B.stage.DB.prepare("SELECT count(*) n FROM movements WHERE description='Synthetic held receipt'").first()).n,
			0,
		);
	});
});

test('Optional suggestion keeps legacy request and modern same-scope request, refuses wrong supplied scope', async () => {
	await runFixture(async (f, page) => {
		const call = (scope) =>
			page.evaluate(async (scope) => {
				const r = await fetch('/api/v2/finance/suggest', {
					method: 'POST',
					headers: { 'content-type': 'application/json', ...(scope ? { 'x-lifeos-scope': scope } : {}) },
					body: JSON.stringify({ description: 'ESSO station' }),
				});
				return { status: r.status, body: await r.json() };
			}, scope);
		assert.equal((await call(null)).status, 200);
		assert.equal((await call(f.datasets.A.scope)).status, 200);
		const beforeA = (await f.datasets.A.stage.DB.prepare('SELECT count(*) n FROM movements').first()).n;
		const beforeB = (await f.datasets.B.stage.DB.prepare('SELECT count(*) n FROM movements').first()).n;
		f.control.dataset = 'B';
		assert.equal((await call(f.datasets.A.scope)).status, 403);
		assert.equal((await call(f.datasets.B.scope)).status, 200);
		assert.equal((await f.datasets.A.stage.DB.prepare('SELECT count(*) n FROM movements').first()).n, beforeA);
		assert.equal((await f.datasets.B.stage.DB.prepare('SELECT count(*) n FROM movements').first()).n, beforeB);
	});
});

test('A form refuses a quote authenticated for a different scope and explicit matching quote recovery enables saving', async () => {
	await runFixture(async (f, page) => {
		await page.getByRole('button', { name: 'Nuovo movimento', exact: true }).click();
		await page.getByLabel('Descrizione', { exact: true }).fill('Synthetic quote check');
		await page.getByLabel('Importo', { exact: true }).fill('12,34');
		f.control.quoteDataset = 'B';
		const q = page.waitForResponse((r) => new URL(r.url()).pathname === '/api/v2/finance/expense-routing' && r.status() === 200);
		await page.getByLabel('Categoria movimento', { exact: true }).selectOption({ label: 'Benzina' });
		const reply = await q;
		assert.equal(reply.headers()['x-lifeos-verified-scope'], f.datasets.B.scope);
		await page.getByText('Destinazioni non disponibili.', { exact: true }).waitFor();
		assert.equal(await page.getByRole('button', { name: 'Registra movimento', exact: true }).isEnabled(), false);
		assert.equal(await page.getByLabel('Descrizione', { exact: true }).inputValue(), 'Synthetic quote check');
		assert.equal(f.calls.filter((c) => c.method === 'POST').length, 0);
		f.control.quoteDataset = null;
		await page.getByRole('button', { name: 'Riprova destinazioni', exact: true }).click();
		await page.getByRole('button', { name: 'Registra movimento', exact: true }).click({ trial: true });
		assert.equal(await page.getByRole('button', { name: 'Registra movimento', exact: true }).isEnabled(), true);
	});
});
