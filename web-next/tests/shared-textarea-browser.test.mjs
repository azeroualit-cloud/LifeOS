import { test } from 'node:test';
import assert from 'node:assert/strict';
import { chromium } from 'playwright';
import { startAuthenticatedStage } from './helpers/authenticated-stage.mjs';
const viewportHeight = 900;
const expectedBloomHeight = Math.min(840, Math.max(320, viewportHeight * .55));
const fieldMetrics = (locator) =>
	locator.evaluate((e) => {
		const s = getComputedStyle(e),
			r = e.getBoundingClientRect();
		return {
			background: s.backgroundColor,
			color: s.color,
			border: s.borderTopColor,
			padding: s.padding,
			radius: s.borderRadius,
			minBlockSize: s.minBlockSize,
			maxInlineSize: s.maxInlineSize,
			resize: s.resize,
			font: s.fontFamily,
			fontSize: s.fontSize,
			lineHeight: s.lineHeight,
			height: r.height,
			width: r.width,
		};
	});
async function foodField(page) {
	await page.getByRole('button', { name: 'Catalogo alimenti', exact: true }).click();
	await page.getByRole('button', { name: 'Nuovo alimento', exact: true }).click();
	await page.getByText('Dettagli e alias', { exact: true }).click();
	const field = page.getByLabel('Nota dati', { exact: true });
	await field.waitFor();
	return fieldMetrics(field);
}
async function activityField(page) {
	await page.getByRole('button', { name: 'Nuova attività', exact: true }).click();
	const field = page.getByLabel('Note', { exact: true });
	await field.waitFor();
	return fieldMetrics(field);
}
async function bloomFields(page) {
	await page.getByRole('button', { name: 'Nuova nota', exact: true }).click();
	const body = page.getByLabel('Testo', { exact: true });
	await body.waitFor();
	await page.getByText('Dettagli della nota', { exact: true }).click();
	const notes = page.getByLabel('Appunti personali', { exact: true });
	await notes.waitFor();
	return { body: await fieldMetrics(body), notes: await fieldMetrics(notes) };
}
for (const width of [375, 1440])
	test(`textarea base is independent of route history and keeps domain overrides at ${width}px`, async () => {
		const app = await startAuthenticatedStage();
		let browser;
		try {
			browser = await chromium.launch({ channel: 'chrome', headless: true });
			const findings = [];
			for (const colorScheme of ['dark', 'light']) {
				const fresh = () => browser.newPage({ viewport: { width, height: viewportHeight }, colorScheme });
				const page = await fresh();
				page.setDefaultTimeout(7500);
				await app.authorize(page);
				await page.goto(app.url + '/#nutrition');
				const cold = await foodField(page);
				await page.getByRole('link', { name: 'Attività', exact: true }).click();
				const activityWarm = await activityField(page);
				await page.getByRole('link', { name: 'Nutrizione', exact: true }).click();
				const warm = await foodField(page);
				await page.close();
				const activityPage = await fresh();
				activityPage.setDefaultTimeout(7500);
				await app.authorize(activityPage);
				await activityPage.goto(app.url + '/#activities');
				const activityCold = await activityField(activityPage);
				await activityPage.close();
				const bloomPage = await fresh();
				bloomPage.setDefaultTimeout(7500);
				await app.authorize(bloomPage);
				await bloomPage.goto(app.url + '/#bloom');
				const bloomCold = await bloomFields(bloomPage);
				await bloomPage.getByRole('link', { name: 'Attività', exact: true }).click();
				await bloomPage.getByRole('heading', { name: 'Attività', exact: true }).waitFor();
				await bloomPage.getByRole('link', { name: 'Bloom', exact: true }).click();
				const bloomWarm = await bloomFields(bloomPage);
				await bloomPage.close();
				findings.push({ colorScheme, cold, warm, activityCold, activityWarm, bloomCold, bloomWarm });
			}
			console.log(JSON.stringify({ width, findings }, null, 2));
			for (const { colorScheme, cold, warm, activityCold, activityWarm, bloomCold, bloomWarm } of findings) {
				assert.deepEqual(cold, warm, `${colorScheme}: Nutrition textarea cold/warm drift`);
				assert.deepEqual(activityCold, activityWarm, `${colorScheme}: Activity baseline drift`);
				assert.deepEqual(bloomCold, bloomWarm, `${colorScheme}: Bloom override cold/warm drift`);
				assert.equal(cold.padding, '10px');
				assert.equal(cold.radius, '10px');
				assert.equal(cold.minBlockSize, '44px');
				assert.equal(cold.resize, 'vertical');
				assert.equal(activityCold.padding, '10px');
				assert.equal(activityCold.radius, '10px');
				assert.equal(activityCold.minBlockSize, '44px');
				assert.ok(Math.abs(parseFloat(bloomCold.body.minBlockSize) - expectedBloomHeight) < 1);
				assert.ok(Math.abs(bloomCold.body.height - expectedBloomHeight) < 1);
				assert.equal(bloomCold.body.padding, '16px');
				assert.ok(Math.abs(parseFloat(bloomCold.body.lineHeight) / parseFloat(bloomCold.body.fontSize) - 1.65) < .01);
				assert.equal(bloomCold.notes.padding, '10px');
				assert.equal(bloomCold.notes.minBlockSize, '44px');
				assert.ok(bloomCold.notes.height < bloomCold.body.height);
				assert.equal(bloomCold.body.resize, 'vertical');
			}
		} finally {
			await browser?.close();
			await app.close();
		}
	});
