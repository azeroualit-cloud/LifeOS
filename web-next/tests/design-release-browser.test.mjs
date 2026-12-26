import { test } from 'node:test';
import assert from 'node:assert/strict';
import { chromium } from 'playwright';
import { startLocal } from '../../backend/finance-catalog/local/server.mjs';

const published = 'https://lifeos.a-zeroual-it.workers.dev';
const previous = 'lifeos-rework-v2-20261224';
const next = 'lifeos-web-quality-20261226';
const seen = (id) => 'lifeos-release-seen:' + id;
// Every production-shaped request is fulfilled by a synthetic loopback fixture.
test('approved visual release has its own one-time carousel, even after the previous release was read', async () => {
 const s = await startLocal(); let browser;
 try {
  browser = await chromium.launch({ channel: 'chrome', headless: true });
  const page = await browser.newPage({ viewport: { width: 375, height: 812 }, reducedMotion: 'reduce' });
  page.setDefaultTimeout(5000);
  await page.addInitScript(({ origin, key }) => { if (location.origin === origin) localStorage.setItem(key, '1'); }, { origin: published, key: seen(previous) });
  await page.route('**/*', async (r) => {
   const url = new URL(r.request().url());
   if (url.origin !== published && url.origin !== s.url) return r.abort();
   const response = await fetch(s.url + url.pathname + url.search, { method: r.request().method(), headers: {'content-type': r.request().headers()['content-type'] || 'application/json'}, ...(r.request().postData() ? { body: r.request().postData() } : {}) });
   let body = Buffer.from(await response.arrayBuffer());
   if (url.pathname === '/') body = Buffer.from(body.toString('utf8').replace('</head>', '<meta name="lifeos-published-release" content="' + next + '"></head>'));
   await r.fulfill({ status: response.status, contentType: response.headers.get('content-type') || 'text/plain', body });
  });
  await page.goto(s.url);
  await page.getByRole('heading', { name: 'Dashboard', exact: true }).waitFor();
  const dialog = page.getByRole('dialog', { name: 'Novità LifeOS' });
  assert.equal(await dialog.count(), 0);
  await page.goto(published);
  await dialog.getByRole('heading', { name: 'Navigazione più chiara' }).waitFor();
  assert.equal(await page.evaluate((k) => localStorage.getItem(k), seen(previous)), '1');
  assert.equal(await page.evaluate((k) => localStorage.getItem(k), seen(next)), null);
  for (const title of ['Nutrizione in primo piano','Finanza: prima i flussi','Le azioni che servono subito','Materiali e movimento']) {
   await dialog.getByRole('button', { name: 'Avanti', exact: true }).click();
   await dialog.getByRole('heading', { name: title, exact: true }).waitFor();
   if(title==='Finanza: prima i flussi') await dialog.getByText(/trasferimenti restano neutri/).waitFor();
   if(title==='Le azioni che servono subito') await dialog.getByText(/bozze offline/).waitFor();
  }
  await dialog.getByRole('button', { name: 'Fatto', exact: true }).click();
  await dialog.waitFor({ state: 'hidden' });
  assert.equal(await page.evaluate((k) => localStorage.getItem(k), seen(next)), '1');
  await page.reload();
  await page.getByRole('heading', { name: 'Dashboard', exact: true }).waitFor();
  assert.equal(await dialog.count(), 0);
 } finally { await browser?.close(); await s.close(); }
});
