import { test } from 'node:test';
import assert from 'node:assert/strict';
import { chromium } from 'playwright';
import { startLocal } from '../../backend/finance-catalog/local/server.mjs';

test('Bloom keeps the draft on ordinary list failure, but never changes its owner on session switch', async () => {
	const app = await startLocal();
	let browser;
	try {
		browser = await chromium.launch({ channel: 'chrome', headless: true });
		const page = await browser.newPage();
		page.setDefaultTimeout(5000);
		let listMode = 'normal';
		await page.route(/\/api\/v2\/bloom\?/, async (route) => {
			if (listMode === 'auth') return route.fulfill({ status: 401, body: 'unauthenticated' });
			if (listMode === 'error') return route.fulfill({ status: 503, body: 'offline' });
			if (listMode === 'switch') {
				const response = await route.fetch();
				const json = await response.json();
				return route.fulfill({ response, json: { ...json, clientScope: 'b'.repeat(64), items: [], collections: [] } });
			}
			return route.continue();
		});
		await page.goto(app.url + '/#bloom');
		await page.getByRole('button', { name: 'Nota esempio', exact: true }).click();
		const draft = page.getByLabel('Testo', { exact: true });
		await draft.fill('Bozza privata A');
		listMode = 'error';
		await page.getByRole('button', { name: 'Aggiorna', exact: true }).click();
		await page.getByText('Dati non disponibili. Riprova.', { exact: true }).waitFor();
		assert.equal(await draft.inputValue(), 'Bozza privata A');
		listMode = 'switch';
		await page.getByRole('button', { name: 'Aggiorna', exact: true }).click();
		await page.getByText('Nessuna nota in questa vista.', { exact: true }).waitFor();
		assert.equal(await draft.count(), 0, 'old principal editor must unmount');
		listMode = 'normal';
		await page.getByRole('button', { name: 'Aggiorna', exact: true }).click();
		await page.getByRole('button', { name: 'Nota esempio', exact: true }).click();
		await draft.fill('Nuova bozza privata A');
		listMode = 'auth';
		await page.getByRole('button', { name: 'Aggiorna', exact: true }).click();
		await page.getByText('Sessione cambiata. Aggiorna la libreria.', { exact: true }).waitFor();
		assert.equal(await draft.count(), 0, 'revoked session editor must unmount');
		listMode = 'error';
		await page.getByRole('button', { name: 'Aggiorna', exact: true }).click();
		await page.getByText('Dati non disponibili. Riprova.', { exact: true }).waitFor();
		assert.equal(await page.getByLabel('Cerca nota', { exact: true }).count(), 0);
		listMode = 'normal';
		await page.getByRole('button', { name: 'Aggiorna', exact: true }).click();
		await page.getByRole('button', { name: 'Nota esempio', exact: true }).waitFor();
		assert.equal((await app.DB.prepare("SELECT body FROM web_bloom_items WHERE id='note-existing'").first()).body, 'Testo lungo originale');
	} finally {
		await browser?.close();
		await app.close();
	}
});

test('Bloom clears old collection draft and search on confirmed principal change; keeps draft on transient failure', async () => {
	const app = await startLocal();
	let browser;
	try {
		browser = await chromium.launch({ channel: 'chrome', headless: true });
		const page = await browser.newPage();
		page.setDefaultTimeout(5000);
		let listMode = 'normal';
		await page.route(/\/api\/v2\/bloom\?/, async (route) => {
			if (listMode === 'error') return route.fulfill({ status: 503, body: 'offline' });
			if (listMode === 'switch') {
				const response = await route.fetch();
				const json = await response.json();
				return route.fulfill({ response, json: { ...json, clientScope: 'b'.repeat(64), items: [], collections: [] } });
			}
			return route.continue();
		});
		await page.goto(app.url + '/#bloom');
		await page.getByRole('button', { name: 'Nuova categoria', exact: true }).click();
		const draft = page.getByLabel('Nome categoria', { exact: true });
		const search = page.getByLabel('Cerca nota', { exact: true });
		await draft.fill('Categoria privata A');
		await search.fill('Ricerca privata A');
		await page.getByText('Nessuna nota in questa vista.', { exact: true }).waitFor();
		listMode = 'error';
		await page.getByRole('button', { name: 'Aggiorna', exact: true }).click();
		await page.getByRole('alert').filter({ hasText: 'Dati non disponibili' }).waitFor();
		assert.equal(await draft.inputValue(), 'Categoria privata A');
		listMode = 'switch';
		await page.getByRole('button', { name: 'Aggiorna', exact: true }).click();
		await page.getByText('Nessuna nota in questa vista.', { exact: true }).waitFor();
		assert.equal(await draft.count(), 0, 'old collection draft must unmount');
		assert.equal(await search.inputValue(), '');
	} finally {
		await browser?.close();
		await app.close();
	}
});

test('Bloom detail with a different verified scope or 403 locks the entire library until explicit retry', async () => {
	const app = await startLocal();
	let browser;
	try {
		browser = await chromium.launch({ channel: 'chrome', headless: true });
		const page = await browser.newPage();
		page.setDefaultTimeout(5000);
		let mode = 'mismatch';
		await page.route(/\/api\/v2\/bloom\/item\?/, async (route) => {
			if (mode === 'denied') return route.fulfill({ status: 403, body: 'forbidden' });
			if (mode === 'mismatch') {
				const response = await route.fetch();
				const json = await response.json();
				return route.fulfill({ response, json: { ...json, clientScope: 'b'.repeat(64) } });
			}
			return route.continue();
		});
		await page.goto(app.url + '/#bloom');
		for (const scenario of ['mismatch', 'denied']) {
			mode = scenario;
			await page.getByRole('button', { name: 'Nota esempio', exact: true }).click();
			await page.getByText('Sessione cambiata. Aggiorna la libreria.', { exact: true }).waitFor();
			assert.equal(await page.getByLabel('Testo', { exact: true }).count(), 0);
			assert.equal(await page.getByLabel('Cerca nota', { exact: true }).count(), 0);
			await page.getByRole('button', { name: 'Aggiorna', exact: true }).click();
			await page.getByRole('button', { name: 'Nota esempio', exact: true }).waitFor();
		}
		assert.equal((await app.DB.prepare("SELECT body FROM web_bloom_items WHERE id='note-existing'").first()).body, 'Testo lungo originale');
	} finally {
		await browser?.close();
		await app.close();
	}
});

test('Bloom ignores a late applied receipt from the preceding scope', async () => {
	const app = await startLocal();
	let browser;
	try {
		browser = await chromium.launch({ channel: 'chrome', headless: true });
		const page = await browser.newPage();
		page.setDefaultTimeout(5000);
		let holdList = false,
			releaseList,
			releasePost,
			listStarted,
			postStarted;
		const listReady = new Promise((resolve) => {
			listStarted = resolve;
		});
		const postReady = new Promise((resolve) => {
			postStarted = resolve;
		});
		const listGate = new Promise((resolve) => {
			releaseList = resolve;
		});
		const postGate = new Promise((resolve) => {
			releasePost = resolve;
		});
		await page.route(/\/api\/v2\/bloom\?/, async (route) => {
			if (!holdList) return route.continue();
			listStarted();
			await listGate;
			const response = await route.fetch();
			const json = await response.json();
			return route.fulfill({ response, json: { ...json, clientScope: 'b'.repeat(64), items: [], collections: [] } });
		});
		let detailReads = 0;
		await page.route(/\/api\/v2\/bloom\/item(?:\?|$)/, async (route) => {
			if (route.request().method() === 'GET') {
				detailReads++;
				return route.continue();
			}
			const response = await route.fetch();
			postStarted();
			await postGate;
			return route.fulfill({ response });
		});
		await page.goto(app.url + '/#bloom');
		await page.getByRole('button', { name: 'Nota esempio', exact: true }).click();
		await page.getByLabel('Testo', { exact: true }).fill('Synthetic applied note');
		holdList = true;
		await page.getByRole('button', { name: 'Aggiorna', exact: true }).click();
		await listReady;
		await page.getByRole('button', { name: 'Salva nota', exact: true }).click();
		await postReady;
		releaseList();
		await page.getByText('Nessuna nota in questa vista.', { exact: true }).waitFor();
		assert.equal(await page.getByLabel('Testo', { exact: true }).count(), 0);
		releasePost();
		// a render after the late receipt must not initiate a detail read from A's completed command.
		await page.waitForTimeout(300);
		assert.equal(detailReads, 1, 'late receipt must not re-open old scope detail');
		assert.equal(await page.getByLabel('Testo', { exact: true }).count(), 0);
	} finally {
		await browser?.close();
		await app.close();
	}
});
