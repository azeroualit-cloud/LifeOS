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

test('React catalog: create group and category, reload, rename and archive group without modifying ledger',async()=>{const app=await startLocal();let browser;try{browser=await chromium.launch({channel:'chrome',headless:true});const page=await browser.newPage({viewport:{width:375,height:812},colorScheme:'dark'});page.setDefaultTimeout(5000);await page.goto(app.url);await page.getByText('Benzina',{exact:true}).waitFor();await page.getByRole('button',{name:'Nuovo gruppo',exact:true}).click();await page.getByRole('textbox',{name:'Nome gruppo'}).fill('Viaggi');await page.getByRole('button',{name:'Crea gruppo',exact:true}).click();const group=page.locator('section').filter({has:page.getByRole('heading',{name:'Viaggi',exact:true})});await group.waitFor();await group.getByRole('button',{name:'Nuova categoria',exact:true}).click();await page.getByRole('textbox',{name:'Nome categoria'}).fill('Treno');await page.getByRole('button',{name:'Crea categoria',exact:true}).click();await group.getByText('Treno',{exact:true}).waitFor();await page.reload();await group.getByText('Treno',{exact:true}).waitFor();await group.getByRole('button',{name:'Modifica gruppo',exact:true}).click();await page.getByRole('textbox',{name:'Nome gruppo'}).fill('Vacanze');await page.getByRole('button',{name:'Salva gruppo',exact:true}).click();const renamed=page.locator('section').filter({has:page.getByRole('heading',{name:'Vacanze',exact:true})});await renamed.getByText('Treno',{exact:true}).waitFor();assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true);await renamed.getByText('Treno',{exact:true}).locator('..').getByRole('button',{name:'Modifica',exact:true}).click();await page.getByRole('button',{name:'Archivia',exact:true}).click();await renamed.getByText('Archiviata',{exact:true}).waitFor();await renamed.getByRole('button',{name:'Modifica gruppo',exact:true}).click();await page.getByRole('button',{name:'Archivia gruppo',exact:true}).click();await renamed.getByText('Gruppo archiviato',{exact:true}).waitFor();const picker=await (await page.request.get(app.url+'/api/v2/finance/catalog/legacy')).json();assert.ok(!picker.groups.some(g=>g.name==='Vacanze'));assert.equal((await app.DB.prepare('SELECT category FROM movements WHERE source_row=1').first()).category,'Benzina');}finally{await browser?.close();await app.close()}});
