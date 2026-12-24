import { chromium } from 'playwright';
import { startLocal } from '../../backend/finance-catalog/local/server.mjs';
import { gzipSync } from 'node:zlib';
import { readdir, readFile } from 'node:fs/promises';
const stage = await startLocal(),
	routes = ['dashboard', 'nutrition', 'overview'];
let browser;
const measurements = [];
try {
	browser = await chromium.launch({ channel: 'chrome', headless: true });
	for (const route of routes)
		for (let trial = 1; trial <= 3; trial++) {
			const ctx = await browser.newContext({
				viewport: { width: 375, height: 812 },
				hasTouch: true,
				isMobile: true,
				deviceScaleFactor: 2,
				reducedMotion: 'reduce',
			});
			const page = await ctx.newPage(),
				cdp = await ctx.newCDPSession(page);
			await cdp.send('Network.enable');
			await cdp.send('Network.emulateNetworkConditions', {
				offline: false,
				latency: 80,
				downloadThroughput: 200000,
				uploadThroughput: 93750,
				connectionType: 'cellular4g',
			});
			await cdp.send('Emulation.setCPUThrottlingRate', { rate: 4 });
			await page.addInitScript(() => {
				window.__lab = { lcp: null, cls: 0, events: [] };
				const observe = (type, callback, extra = {}) => {
					try {
						new PerformanceObserver((l) => l.getEntries().forEach(callback)).observe({ type, buffered: true, ...extra });
					} catch {}
				};
				observe('largest-contentful-paint', (e) => (window.__lab.lcp = e.startTime));
				observe('layout-shift', (e) => {
					if (!e.hadRecentInput) window.__lab.cls += e.value;
				});
				observe(
					'event',
					(e) => {
						if (e.interactionId) window.__lab.events.push(e.duration);
					},
					{ durationThreshold: 16 },
				);
			});
			const start = Date.now();
			await page.goto(stage.url + '/#' + route, { waitUntil: 'domcontentloaded' });
			await page.locator('main h1').waitFor();
			await page.getByRole('button', { name: 'Aggiorna', exact: true }).waitFor();
			await page.waitForFunction(
				() => !Array.from(document.querySelectorAll('[role=status]')).some((e) => e.textContent?.startsWith('Aggiornamento')),
			);
			const readyMs = Date.now() - start;
			await page.waitForTimeout(1000);
			const initial = await page.evaluate(() => ({ ...window.__lab }));
			await page.getByRole('button', { name: 'Aggiorna', exact: true }).click();
			await page.waitForFunction(
				() => !Array.from(document.querySelectorAll('[role=status]')).some((e) => e.textContent?.startsWith('Aggiornamento')),
			);
			await page.waitForTimeout(500);
			const after = await page.evaluate(() => ({ ...window.__lab }));
			measurements.push({
				route,
				trial,
				lcpMs: initial.lcp,
				cls: initial.cls,
				readyMs,
				interactionSamples: after.events,
				eventLatencyMaxMs: after.events.length ? Math.max(...after.events) : null,
			});
			await ctx.close();
		}
	const assets = await readdir(new URL('../dist/assets/', import.meta.url));
	const gz = await Promise.all(
		assets.map(async (name) => ({ name, bytes: gzipSync(await readFile(new URL('../dist/assets/' + name, import.meta.url))).length })),
	);
	const html = gzipSync(await readFile(new URL('../dist/index.html', import.meta.url))).length;
	console.log(
		JSON.stringify(
			{
				method:
					'Chromium lab; synthetic loopback, 375px, 4x CPU, 80ms latency, 1.6Mbit/s download, cold browser contexts, 3 runs/route. LCP and CLS browser observers; EventTiming sample not field INP; null below reporting threshold or no observed interaction.',
				measurements,
				initialGzipBytes: html + gz.filter((x) => /^index-/.test(x.name)).reduce((n, x) => n + x.bytes, 0),
				allGzipBytes: html + gz.reduce((n, x) => n + x.bytes, 0),
			},
			null,
			2,
		),
	);
} finally {
	await browser?.close();
	await stage.close();
}
