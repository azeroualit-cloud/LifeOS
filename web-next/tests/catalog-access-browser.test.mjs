import { test } from 'node:test';
import assert from 'node:assert/strict';
import { chromium } from 'playwright';
import { startCatalogAccessFixture } from './helpers/catalog-access-fixture.mjs';
import { READ_DEADLINE_MS } from '../src/core/readDeadline.ts';
const catalog = '/api/v2/finance/catalog';
async function open(page) {
	await page.goto(page.fixture.url + '/#catalog');
	await page.getByText('Benzina', { exact: true }).waitFor();
}
async function edit(page, name) {
	await page.getByText('Benzina', { exact: true }).locator('..').getByRole('button', { name: 'Modifica', exact: true }).click();
	await page.getByRole('textbox', { name: 'Nome', exact: true }).fill(name);
}
async function fixturePage(run) {
	const fixture = await startCatalogAccessFixture();
	let browser;
	try {
		browser = await chromium.launch({ channel: 'chrome', headless: true });
		const page = await browser.newPage({ viewport: { width: 375, height: 812 } });
		page.fixture = fixture;
		page.setDefaultTimeout(7500);
		await run(fixture, page);
	} finally {
		await browser?.close();
		await fixture.close();
	}
}

test('actual production adapter session denial hides catalogue and draft, keeps shell, explicit revalidation', async () => {
	await fixturePage(async (f, page) => {
		await open(page);
		await edit(page, 'Synthetic draft');
		f.control.getMode = 'session401';
		const denied = page.waitForResponse((r) => r.url().endsWith(catalog) && r.status() === 401);
		await page.getByRole('button', { name: 'Aggiorna', exact: true }).click();
		assert.equal((await denied).headers()['x-lifeos-access-denial'], 'session');
		await page.getByRole('alert').first().waitFor();
		assert.equal(await page.getByText('Benzina', { exact: true }).count(), 0, 'old catalog cannot remain visible after session denial');
		assert.equal(await page.getByRole('textbox', { name: 'Nome', exact: true }).count(), 0, 'old draft cannot remain visible');
		assert.equal(await page.getByRole('link', { name: 'Calendario', exact: true }).isVisible(), true);
		await page.getByRole('link', { name: 'Calendario', exact: true }).click();
		await page.getByRole('alert').filter({ hasText: 'Autenticazione richiesta' }).waitFor();
		assert.equal(await page.locator('.calendar-grid').count(), 0);
		f.control.getMode = 'normal';
		await page.getByRole('button', { name: 'Riprova accesso', exact: true }).click();
		await page.getByRole('heading', { name: 'Calendario', exact: true }).waitFor();
		await page.getByRole('link', { name: 'Categorie', exact: true }).click();
		await page.getByText('Benzina', { exact: true }).waitFor();
		assert.equal(await page.getByRole('textbox', { name: 'Nome', exact: true }).count(), 0);
		assert.equal(f.calls.filter((c) => c.method === 'POST').length, 0);
		// Same contract for actual Cloudflare Access authentication denial.
		f.control.getMode = 'session403';
		const access = page.waitForResponse((r) => r.url().endsWith(catalog) && r.status() === 403);
		await page.getByRole('button', { name: 'Aggiorna', exact: true }).click();
		assert.equal((await access).headers()['x-lifeos-access-denial'], 'session');
		await page.getByRole('alert').filter({ hasText: 'Autenticazione richiesta' }).waitFor();
		assert.equal(await page.getByText('Benzina', { exact: true }).count(), 0);
	});
});

test('actual authenticated resource refusal isolates catalogue, preserves exact journal and authorized independent calendar', async () => {
	await fixturePage(async (f, page) => {
		await open(page);
		await edit(page, 'Never applied');
		f.control.postDataset = 'B'; // real scope guard rejects A receipt on independently verified B
		const forbidden = page.waitForResponse((r) => r.url().endsWith(catalog) && r.status() === 403);
		await page.getByRole('button', { name: 'Salva nome', exact: true }).click();
		assert.equal((await forbidden).headers()['x-lifeos-access-denial'], 'resource');
		await page.getByRole('alert').filter({ hasText: 'Catalogo non autorizzato' }).waitFor();
		assert.equal(await page.getByText('Benzina', { exact: true }).count(), 0);
		const key = 'lifeos:v2:' + f.datasets.A.scope + ':catalog';
		const saved = await page.evaluate((k) => JSON.parse(sessionStorage.getItem(k)), key);
		assert.equal(saved.scope, f.datasets.A.scope);
		assert.equal(saved.request.command.name, 'Never applied');
		assert.equal(f.calls.filter((c) => c.method === 'POST').length, 1);
		await page.getByRole('link', { name: 'Calendario', exact: true }).click();
		await page.getByRole('heading', { name: 'Calendario', exact: true }).waitFor();
		// Explicitly open the original monthly view after the approved day-first default.
		await page.getByRole('button', { name: 'Agenda del mese', exact: true }).click();
		await page.getByRole('heading', { name: 'Mese selezionato', exact: true }).waitFor();
		assert.equal(await page.getByRole('button', { name: 'Nuovo incontro', exact: true }).isEnabled(), true);
		await page.getByRole('link', { name: 'Categorie', exact: true }).click();
		await page.getByRole('alert').filter({ hasText: 'Catalogo non autorizzato' }).waitFor();
		assert.equal(f.calls.filter((c) => c.method === 'POST').length, 1);
		f.control.postDataset = null;
		await page.getByRole('button', { name: 'Aggiorna', exact: true }).click(); // explicit revalidation
		await page.getByText('Benzina', { exact: true }).waitFor();
		await page.getByRole('button', { name: 'Riprova', exact: true }).click();
		await page.getByText('Never applied', { exact: true }).waitFor();
		const posts = f.calls.filter((c) => c.method === 'POST');
		assert.equal(posts.length, 2);
		assert.deepEqual(posts[1].body, posts[0].body);
		assert.equal(await page.evaluate((k) => sessionStorage.getItem(k), key), null);
	});
});

test('same-scope 503 retains disabled draft; mismatched or missing metadata cannot authorize', async () => {
	await fixturePage(async (f, page) => {
		await open(page);
		await edit(page, 'Synthetic retained draft');
		f.control.getMode = 'transient';
		const failed = page.waitForResponse((r) => r.url().endsWith(catalog) && r.status() === 503);
		await page.getByRole('button', { name: 'Aggiorna', exact: true }).click();
		await failed;
		await page.getByRole('alert').filter({ hasText: 'I dati precedenti sono conservati' }).waitFor();
		const draft = page.getByRole('textbox', { name: 'Nome', exact: true });
		assert.equal(await draft.inputValue(), 'Synthetic retained draft');
		assert.equal(await draft.isDisabled(), true);
		f.control.getMode = 'normal';
		await page.getByRole('button', { name: 'Aggiorna', exact: true }).click();
		await page.getByRole('alert').filter({ hasText: 'I dati precedenti sono conservati' }).waitFor({ state: 'detached' });
		assert.equal(await draft.inputValue(), 'Synthetic retained draft');
		await page.waitForFunction(
			() => !Array.from(document.querySelectorAll('button')).find((b) => b.textContent === 'Salva nome')?.disabled,
		);
		assert.equal(f.calls.filter((c) => c.method === 'POST').length, 0);
		f.control.getMode = 'mismatch';
		await page.getByRole('button', { name: 'Aggiorna', exact: true }).click();
		await page.getByRole('alert').filter({ hasText: 'Impossibile verificare il catalogo' }).waitFor();
		assert.equal(await page.getByText('Benzina', { exact: true }).count(), 0);
		assert.equal(await draft.count(), 0);
		f.control.getMode = 'noHeader';
		await page.reload();
		await page.getByRole('alert').filter({ hasText: 'Impossibile verificare il catalogo' }).waitFor();
		assert.equal(await page.getByText('Benzina', { exact: true }).count(), 0);
		assert.equal(await page.getByRole('button', { name: 'Nuovo gruppo', exact: true }).isDisabled(), true);
	});
});

test('late applied A receipt cannot update a B dataset view; original A journal remains exact and retry is idempotent', async () => {
	await fixturePage(async (f, page) => {
		await open(page);
		await edit(page, 'Changed A');
		let entered, release;
		const seen = new Promise((resolve) => {
			entered = resolve;
		});
		const wait = new Promise((resolve) => {
			release = resolve;
		});
		f.control.holdPost = { entered, wait };
		try {
			await page.getByRole('button', { name: 'Salva nome', exact: true }).click();
			await seen;
			const key = 'lifeos:v2:' + f.datasets.A.scope + ':catalog';
			const original = JSON.parse(await page.evaluate((k) => sessionStorage.getItem(k), key));
			assert.equal(f.calls.filter((c) => c.method === 'POST')[0].status, 200);
			const revision = (await f.datasets.A.stage.DB.prepare('SELECT revision FROM finance_catalog_revision').first()).revision;
			await page.getByRole('link', { name: 'Guida', exact: true }).click();
			f.control.dataset = 'B';
			await page.getByRole('link', { name: 'Categorie', exact: true }).click();
			await page.getByText('Benzina', { exact: true }).waitFor();
			const late = page.waitForResponse((r) => r.url().endsWith(catalog) && r.request().method() === 'POST');
			release();
			await late;
			assert.equal(await page.getByText('Changed A', { exact: true }).count(), 0);
			assert.equal(await page.getByRole('button', { name: 'Riprova', exact: true }).count(), 0);
			assert.deepEqual(JSON.parse(await page.evaluate((k) => sessionStorage.getItem(k), key)), original);
			assert.equal(f.calls.filter((c) => c.method === 'POST').length, 1);
			f.control.dataset = 'A';
			await page.getByRole('button', { name: 'Aggiorna', exact: true }).click();
			await page.getByText('Changed A', { exact: true }).waitFor();
			await page.getByRole('button', { name: 'Riprova', exact: true }).click();
			await page.getByRole('button', { name: 'Riprova', exact: true }).waitFor({ state: 'detached' });
			const posts = f.calls.filter((c) => c.method === 'POST');
			assert.equal(posts.length, 2);
			assert.deepEqual(posts[1].body, posts[0].body);
			assert.equal((await f.datasets.A.stage.DB.prepare('SELECT revision FROM finance_catalog_revision').first()).revision, revision);
			assert.equal(await page.evaluate((k) => sessionStorage.getItem(k), key), null);
		} finally {
			release();
		}
	});
});

function holdRead(f, phase) {
	let entered, closed, release;
	const ready = new Promise((resolve) => {
		entered = resolve;
	});
	const disconnected = new Promise((resolve) => {
		closed = resolve;
	});
	const wait = new Promise((resolve) => {
		release = resolve;
	});
	f.control.holdRead = { phase, entered, closed, wait };
	return { ready, disconnected, release };
}
async function closedWithin(promise) {
	let timer;
	try {
		await Promise.race([
			promise,
			new Promise((_, reject) => {
				timer = setTimeout(() => reject(Error('Held HTTP connection did not close after deadline')), 3000);
			}),
		]);
	} finally {
		clearTimeout(timer);
	}
}
test('scoped catalogue read deadline aborts held headers, preserves draft, no automatic retry', async () => {
	await fixturePage(async (f, page) => {
		await page.clock.install();
		await open(page);
		await edit(page, 'Held draft');
		const hold = holdRead(f, 'headers');
		const refresh = page.getByRole('button', { name: 'Aggiorna', exact: true });
		try {
			await refresh.click();
			await hold.ready;
			const count = f.calls.length;
			assert.equal(await refresh.isDisabled(), true);
			await page.clock.fastForward(READ_DEADLINE_MS + 1);
			await page.getByRole('alert').filter({ hasText: 'Tempo di attesa esaurito' }).waitFor();
			await closedWithin(hold.disconnected);
			assert.equal(await refresh.isEnabled(), true);
			assert.equal(await page.getByRole('textbox', { name: 'Nome', exact: true }).inputValue(), 'Held draft');
			assert.equal(await page.getByRole('textbox', { name: 'Nome', exact: true }).isDisabled(), true);
			assert.equal(f.calls.length, count, 'deadline does not automatically retry');
			hold.release();
			await page.clock.fastForward(100);
			await refresh.click();
			await page.getByRole('alert').filter({ hasText: 'Tempo di attesa esaurito' }).waitFor({ state: 'detached' });
			await page.getByRole('button', { name: 'Salva nome', exact: true }).waitFor();
			await page.waitForFunction(
				() => !Array.from(document.querySelectorAll('button')).find((b) => b.textContent === 'Salva nome')?.disabled,
			);
			assert.equal(await page.getByRole('textbox', { name: 'Nome', exact: true }).inputValue(), 'Held draft');
			assert.equal(f.calls.length, count + 1);
		} finally {
			hold.release();
		}
	});
});
test('access recovery deadline aborts live response body, keeps protected route hidden, explicit retry works', async () => {
	await fixturePage(async (f, page) => {
		await page.clock.install();
		await open(page);
		f.control.getMode = 'session401';
		await page.getByRole('button', { name: 'Aggiorna', exact: true }).click();
		await page.getByRole('alert').filter({ hasText: 'Autenticazione richiesta' }).waitFor();
		const retry = page.getByRole('button', { name: 'Riprova accesso', exact: true });
		f.control.getMode = 'normal';
		const hold = holdRead(f, 'body');
		try {
			const response = page.waitForResponse((r) => r.url().endsWith(catalog) && r.status() === 200);
			await retry.click();
			await hold.ready;
			assert.equal((await response).headers()['x-lifeos-verified-scope'], f.datasets.A.scope);
			const count = f.calls.length;
			assert.equal(await retry.isDisabled(), true);
			await page.clock.fastForward(READ_DEADLINE_MS + 1);
			await page.getByRole('status').filter({ hasText: 'Tempo di attesa esaurito' }).waitFor();
			await closedWithin(hold.disconnected);
			assert.equal(await retry.isEnabled(), true);
			assert.equal(await page.getByText('Benzina', { exact: true }).count(), 0);
			assert.equal(f.calls.length, count);
			hold.release();
			await page.clock.fastForward(100);
			await retry.click();
			await page.getByText('Benzina', { exact: true }).waitFor();
			assert.equal(
				await page.getByRole('heading', { name: 'Categorie', exact: true }).evaluate((el) => document.activeElement === el),
				true,
			);
			// The explicit recovery read remounts the selected catalogue and
			// that route performs its usual read; neither runs automatically before retry.
			assert.equal(f.calls.length, count + 2);
		} finally {
			hold.release();
		}
	});
});
test('protected recovery has a main H1, route focus moves to heading and shell remains keyboard accessible', async () => {
	await fixturePage(async (f, page) => {
		await open(page);
		f.control.getMode = 'session403';
		await page.getByRole('button', { name: 'Aggiorna', exact: true }).click();
		await page.getByRole('alert').filter({ hasText: 'Autenticazione richiesta' }).waitFor();
		const heading = page.locator('main h1').filter({ hasText: 'Accesso ai dati' });
		await heading.waitFor();
		assert.equal(await heading.evaluate((el) => document.activeElement === el), true);
		await page.keyboard.press('Tab');
		assert.equal(
			await page.getByRole('button', { name: 'Riprova accesso', exact: true }).evaluate((el) => document.activeElement === el),
			true,
		);
		await page.getByRole('link', { name: 'Guida', exact: true }).click();
		await page.getByRole('heading', { name: 'Guida', exact: true }).waitFor();
	});
});
