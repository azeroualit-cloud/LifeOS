import { test } from 'node:test';
import assert from 'node:assert/strict';
import { chromium } from 'playwright';
import { startAuthenticatedStage } from './helpers/authenticated-stage.mjs';

const errorMessage = 'Dati non disponibili. Riprova.';
function deferred() {
	let resolve, reject;
	const promise = new Promise((res, rej) => {
		resolve = res;
		reject = rej;
	});
	return { promise, resolve, reject };
}
async function setup(path) {
	const app = await startAuthenticatedStage(),
		browser = await chromium.launch({ channel: 'chrome', headless: true });
	const page = await browser.newPage({
		viewport: { width: Number(process.env.READ_FEEDBACK_WIDTH ?? 375), height: process.env.READ_FEEDBACK_WIDTH ? 900 : 812 },
	});
	await app.authorize(page);
	page.setDefaultTimeout(7500);
	const requests = [],
		gates = new Set();
	let held = null;
	page.on('request', (req) => {
		if (req.method() === 'POST') requests.push({ method: 'POST', path: new URL(req.url()).pathname });
	});
	await page.route(
		(url) => url.pathname === path,
		async (route) => {
			const req = route.request(),
				gate = held;
			held = null;
			requests.push({ method: req.method(), path: new URL(req.url()).pathname + new URL(req.url()).search });
			try {
				const restore = gate?.fault ? await gate.fault(app.DB) : null;
				let response;
				try {
					response = await route.fetch();
				} finally {
					if (restore) await restore();
				}
				if (gate) {
					gate.arrived.resolve({ status: response.status(), url: req.url(), body: await response.json() });
					await gate.release.promise;
				}
				await route.fulfill({ response });
			} catch (e) {
				gate?.arrived.reject(e);
				await route.abort().catch(() => {});
			}
		},
	);
	return {
		app,
		browser,
		page,
		requests,
		hold(fault) {
			const gate = { arrived: deferred(), release: deferred(), fault };
			gates.add(gate);
			held = gate;
			return gate;
		},
		async close() {
			for (const gate of gates) gate.release.resolve();
			await browser.close();
			await app.close();
		},
	};
}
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
function feedback(panel, loadingText, retryText) {
	return {
		loading: panel.getByRole('status').filter({ hasText: loadingText }),
		error: panel.getByRole('alert').filter({ hasText: errorMessage }),
		retry: panel.getByRole('button', { name: retryText, exact: true }),
	};
}
async function captureError(state, geometry) {
	await state.error.waitFor();
	await state.retry.waitFor();
	assert.equal(await state.loading.count(), 0);
	geometry.error = await snapshot(state.error);
	geometry.retry = await snapshot(state.retry);
	assert.equal(geometry.error.dom.parent, geometry.retry.dom.parent);
	assert.equal(geometry.error.dom.index + 1, geometry.retry.dom.index);
	assert.equal(geometry.retry.dom.tag, 'BUTTON');
	assert.equal(geometry.retry.dom.typeAttr, null);
	assert.equal(geometry.retry.dom.type, 'submit');
}
async function retryRead(h, state, geometry, failedURL) {
	const before = h.requests.length;
	const gate = h.hold();
	await state.retry.focus();
	await state.retry.press('Enter');
	const response = await gate.arrived.promise;
	assert.equal(response.status, 200);
	assert.equal(response.url, failedURL);
	await state.loading.waitFor();
	assert.equal(await state.error.count(), 0);
	geometry.retryLoading = await snapshot(state.loading);
	assert.equal(h.requests.length, before + 1);
	assert.equal(h.requests.filter((r) => r.method === 'POST').length, 0);
	gate.release.resolve();
	await state.loading.waitFor({ state: 'detached' });
	assert.equal(await state.error.count(), 0);
	assert.equal(await state.retry.count(), 0);
	return response.body;
}
const nutritionFault = async (db) => {
	const id = '00000000-0000-4000-8000-000000000810';
	const row = await db.prepare('SELECT app FROM web_food_diary WHERE id=?').bind(id).first();
	const put = (raw) => db.prepare('UPDATE web_food_diary SET app=? WHERE id=?').bind(raw, id).run();
	await put('[]');
	return () => put(row.app);
};
test('Nutrition Statistics preserves selected indicator, observations and read-only recovery through 503', { timeout: 30000 }, async () => {
	const h = await setup('/api/v2/nutrition/period'),
		{ app, page } = h;
	try {
		const put = (id, day, kcal, nutrientValues) =>
			app.DB.prepare('INSERT INTO web_food_diary(id,day,at,name,kcal,revision,modified,app) VALUES(?,?,?,?,?,?,?,?)')
				.bind(id, day, day + 'T12:00:00Z', 'Synthetic food', kcal, 1, 1, JSON.stringify({ nutrientValues }))
				.run();
		await put('00000000-0000-4000-8000-000000000810', '2026-10-01', 100, { magnesium: 100, potassium: 0 });
		await put('00000000-0000-4000-8000-000000000811', '2026-10-03', 200, { magnesium: 200 });
		const rows = async () => (await app.DB.prepare('SELECT * FROM web_food_diary ORDER BY id').all()).results;
		const before = await rows();
		await page.goto(app.url + '/#nutrition');
		await page.getByLabel('Giorno', { exact: true }).fill('2026-10-20');
		const initial = h.hold();
		await page.getByRole('button', { name: 'Statistiche', exact: true }).click();
		const panel = page.getByRole('heading', { name: 'Statistiche del diario', exact: true }).locator('..');
		const state = feedback(panel, 'Aggiornamento.', 'Riprova');
		const indicator = panel.getByLabel('Indicatore', { exact: true }),
			chart = panel.getByRole('img', { name: /Andamento di/ });
		const absence = panel.getByRole('status').filter({ hasText: /Nessuna osservazione/ });
		const response = await initial.arrived.promise;
		assert.equal(response.status, 200);
		assert.deepEqual(
			response.body.days.map((d) => d.macros.calories.amount),
			Array(7).fill(null),
		);
		await state.loading.waitFor();
		const geometry = { initialLoading: await snapshot(state.loading) };
		initial.release.resolve();
		await absence.filter({ hasText: /Calorie/ }).waitFor();
		assert.equal(await chart.count(), 0);

		const selected = h.hold();
		await panel.getByRole('button', { name: '30 g', exact: true }).click();
		assert.equal((await selected.arrived.promise).status, 200);
		selected.release.resolve();
		await indicator.locator('option[value="magnesium"]').waitFor({ state: 'attached' });
		await indicator.selectOption('magnesium');
		await panel.getByText('150 mg', { exact: true }).waitFor();
		assert.equal(await panel.locator('[data-chart-point="known"]').count(), 2);
		assert.equal(await panel.locator('[data-chart-point="unknown"]').count(), 28);
		await indicator.selectOption('potassium');
		await panel.getByText('1 giorni con dati', { exact: true }).waitFor();
		assert.equal(await panel.locator('[data-chart-point="known"]').count(), 1);
		await indicator.selectOption('magnesium');
		await panel.getByText('150 mg', { exact: true }).waitFor();

		const failed = h.hold(nutritionFault);
		await page.getByLabel('Giorno', { exact: true }).fill('2026-10-21');
		const bad = await failed.arrived.promise;
		assert.equal(bad.status, 503);
		assert.equal(new URL(bad.url).searchParams.get('from'), '2026-09-22');
		assert.equal(new URL(bad.url).searchParams.get('to'), '2026-10-21');
		await state.loading.waitFor();
		geometry.refreshLoading = await snapshot(state.loading);
		failed.release.resolve();
		await captureError(state, geometry);
		assert.equal(await panel.getByRole('button', { name: '30 g', exact: true }).getAttribute('aria-pressed'), 'true');
		assert.equal(await chart.count(), 0);
		assert.equal(await absence.count(), 0);
		assert.equal(await panel.getByText('Media osservata', { exact: true }).count(), 0);
		assert.equal(await indicator.locator('option').count(), 5);
		// Browser fallback displays first macro while its selected micronutrient option is unavailable.
		assert.equal(await indicator.inputValue(), 'calories');
		const recovered = await retryRead(h, state, geometry, bad.url);
		assert.equal(recovered.from, '2026-09-22');
		assert.equal(recovered.to, '2026-10-21');
		assert.equal(await indicator.inputValue(), 'magnesium');
		assert.equal(await indicator.locator('option').count(), 35);
		assert.equal(await panel.getByRole('button', { name: '30 g', exact: true }).getAttribute('aria-pressed'), 'true');
		await panel.getByText('150 mg', { exact: true }).waitFor();
		assert.equal(await panel.locator('[data-chart-point="known"]').count(), 2);
		assert.equal(await panel.locator('[data-chart-point="unknown"]').count(), 28);
		await indicator.selectOption('potassium');
		await panel
			.locator('.metric-value')
			.filter({ hasText: /^0 mg$/ })
			.waitFor();
		assert.equal(await panel.locator('[data-chart-point="known"]').count(), 1);
		await indicator.selectOption('zinc');
		await absence.filter({ hasText: /Zinco/ }).waitFor();
		assert.equal(await chart.count(), 0);
		await panel.getByText('Dati giornalieri', { exact: true }).click();
		assert.equal(await panel.locator('details .nutrient-row').count(), 30);
		assert.equal(h.requests.length, 4);
		assert.deepEqual(await rows(), before);
		console.log('READONLY_FEEDBACK_GEOMETRY ' + JSON.stringify({ name: 'Nutrition', geometry }));
	} finally {
		await h.close();
	}
});
const usageFault = async (db) => {
	assert.equal((await db.prepare('SELECT COUNT(*) n FROM movements WHERE source_row BETWEEN 1000001 AND 1005001').first()).n, 0);
	// The actual API refuses >5000 distinct label groups. Only temporary synthetic rows.
	await db
		.prepare(
			"WITH RECURSIVE seq(n) AS (SELECT 1 UNION ALL SELECT n+1 FROM seq WHERE n<5001) INSERT INTO movements(source_row,category,amount,actual_date,account,status,movement_type) SELECT 1000000+n,'Synthetic overload '||n,-1,'2026-10-16','Trade Republic','Eseguito','Spesa' FROM seq",
		)
		.run();
	return () => db.prepare('DELETE FROM movements WHERE source_row BETWEEN 1000001 AND 1005001').run();
};
test(
	'Category usage preserves selected filter and ledger through actual capacity 503 and read-only recovery',
	{ timeout: 30000 },
	async () => {
		const h = await setup('/api/v2/finance/catalog/usage'),
			{ app, page } = h;
		try {
			const put = (id, label) =>
				app.DB.prepare(
					"INSERT INTO movements(source_row,category,amount,actual_date,account,status,movement_type) VALUES(?,?,-12,'2026-10-16','Trade Republic','Eseguito','Spesa')",
				)
					.bind(id, label)
					.run();
			await put(10001, 'Synthetic needle');
			await put(10002, 'Synthetic other');
			const rows = async () => (await app.DB.prepare('SELECT * FROM movements ORDER BY source_row').all()).results;
			const links = async () =>
				(await app.DB.prepare('SELECT * FROM finance_movement_category_v2 ORDER BY account_id,movement_source_row').all()).results;
			const before = await rows(),
				beforeLinks = await links();
			await page.goto(app.url + '/#catalog');
			const initial = h.hold();
			await page.getByRole('button', { name: 'Utilizzo storico', exact: true }).click();
			const panel = page.getByRole('heading', { name: 'Storico categorie', exact: true }).locator('..');
			const state = feedback(panel, 'Lettura storico.', 'Riprova storico');
			assert.equal((await initial.arrived.promise).status, 200);
			await state.loading.waitFor();
			const geometry = { initialLoading: await snapshot(state.loading) };
			initial.release.resolve();
			const filter = panel.getByLabel('Cerca categoria storica', { exact: true });
			const unknown = panel.getByRole('button', { name: 'Solo non riconciliate', exact: true });
			const refresh = panel.getByRole('button', { name: 'Aggiorna utilizzo', exact: true });
			await filter.fill('needle');
			await unknown.click();
			await panel.getByText('Synthetic needle · Spesa', { exact: true }).waitFor();
			assert.equal(await panel.getByText('Synthetic other · Spesa', { exact: true }).count(), 0);
			assert.equal(await unknown.getAttribute('aria-pressed'), 'true');
			const failed = h.hold(usageFault);
			await refresh.click();
			const bad = await failed.arrived.promise;
			assert.equal(bad.status, 503);
			await state.loading.waitFor();
			geometry.refreshLoading = await snapshot(state.loading);
			assert.equal(await filter.inputValue(), 'needle');
			failed.release.resolve();
			await captureError(state, geometry);
			assert.equal(await filter.count(), 0);
			assert.equal(await panel.getByText('Synthetic needle · Spesa', { exact: true }).count(), 0);
			assert.equal(await panel.getByText('Nessun utilizzo corrispondente.', { exact: true }).count(), 0);
			await retryRead(h, state, geometry, bad.url);
			await panel.getByText('Synthetic needle · Spesa', { exact: true }).waitFor();
			assert.equal(await filter.inputValue(), 'needle');
			assert.equal(await unknown.getAttribute('aria-pressed'), 'true');
			assert.equal(await panel.getByText('Synthetic other · Spesa', { exact: true }).count(), 0);
			await filter.fill('');
			await panel.getByText('Synthetic other · Spesa', { exact: true }).waitFor();
			assert.equal(h.requests.length, 3);
			assert.deepEqual(await rows(), before);
			assert.deepEqual(await links(), beforeLinks);
			console.log('READONLY_FEEDBACK_GEOMETRY ' + JSON.stringify({ name: 'CategoryUsage', geometry }));
		} finally {
			await h.close();
		}
	},
);
