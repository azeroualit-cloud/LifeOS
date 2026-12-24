import {test} from 'node:test';
import assert from 'node:assert/strict';
import {chromium} from 'playwright';
import {startLocal} from '../../backend/finance-catalog/local/server.mjs';

test('compiled React UI: rename, reload, legacy picker and ledger agree; mobile/desktop no overflow',async()=>{
 const app=await startLocal();let browser;
 try{browser=await chromium.launch({channel:'chrome',headless:true});
  const page=await browser.newPage({viewport:{width:320,height:780},colorScheme:'dark'});
  await page.goto(app.url);
  await page.getByText('Benzina',{exact:true}).waitFor();
  await page.getByText('Benzina',{exact:true}).locator('..').getByRole('button',{name:'Modifica'}).click();
  await page.getByRole('textbox',{name:'Nome'}).fill('Carburante');await page.getByRole('button',{name:'Salva nome'}).click();
  await page.getByText('Carburante',{exact:true}).waitFor();
  await page.reload();await page.getByText('Carburante',{exact:true}).waitFor();
  const legacy=await (await page.request.get(app.url+'/api/v2/finance/catalog/legacy')).json();assert.deepEqual(legacy.groups[0].items,['Carburante','Manutenzione']);
  assert.equal((await app.DB.prepare('SELECT category FROM movements WHERE source_row=1').first()).category,'Benzina');
  for(const [width,theme] of [[320,'dark'],[1440,'light']]){await page.setViewportSize({width,height:850});await page.emulateMedia({colorScheme:theme});assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true);}
  await page.getByText('Carburante',{exact:true}).locator('..').getByRole('button',{name:'Modifica'}).click();
  await page.getByLabel('Gruppo',{exact:true}).selectOption('home');await page.getByRole('button',{name:'Sposta'}).click();
  await page.waitForResponse(r=>r.url().endsWith('/api/v2/finance/catalog')&&r.request().method()==='GET');
  const after=await (await page.request.get(app.url+'/api/v2/finance/catalog/legacy')).json();assert.ok(after.groups.find(g=>g.name==='Casa').items.includes('Carburante'));
 }finally{await browser?.close();await app.close()}
});
