import {chromium} from 'playwright';
import {readFileSync} from 'node:fs';
import assert from 'node:assert/strict';
import {env} from '../../backend/bloom-foods/tests/sqlite-env.mjs';
import {bloomFoodsAction} from '../../backend/bloom-foods/bloomfoods.mjs';
const html=readFileSync(process.argv[2],'utf8');
const browser=await chromium.launch({executablePath:process.env.CHROME_PATH});
try{
 for(const width of [320,375,1440,1792]){
  const db=env(), request=(m,a)=>bloomFoodsAction(db,m,a);
  const id='bloom-conflict', body='Note di prova\n'.repeat(80), notes='Appunti separati';
  const base={id,title:'Nota',text:body,notes,tagIDs:['unknown-old-category'],kind:'note'};
  await request('saveBloomItem',[base]);
  let saves=0, race=false;
  const page=await browser.newPage({viewport:{width,height:844},reducedMotion:'reduce'});
  page.setDefaultTimeout(5000);
  await page.route('**/*',r=>r.request().isNavigationRequest()?r.fulfill({body:html,contentType:'text/html'}):r.abort());
  await page.exposeFunction('bloomRequest',async(m,a)=>{
    if(m==='saveBloomItem'){
      saves++;
      if(race){
        race=false;
        await request('saveBloomItem',[{...base,text:'Modifica concorrente'}]);
        db.sqlite.prepare('UPDATE web_bloom_items SET modified_at=? WHERE id=?').run(a[0].expectModifiedAt+2 || 2000000000,id);
      }
    }
    return request(m,a);
  });
  await page.goto('https://lifeos.invalid/');
  await page.waitForSelector('.loSummary button');
  await page.evaluate(async()=>{
    const old=workerRequest;
    workerRequest=(m,a,...rest)=>['getBloom','getBloomItem','saveBloomItem'].includes(m)?window.bloomRequest(m,a):old(m,a,...rest);
    nb.bloom=await window.bloomRequest('getBloom',[]);setView('bloom');
  });
  const card=page.locator('#bloom .b100-card[data-nb-item="'+id+'"]').first();
  const form=page.locator('#nb-dialog form[data-nb-form="item"]');
  const main=form.locator('textarea[name="body"]'), save=form.getByRole('button',{name:'Salva',exact:true});
  await card.click();await form.waitFor();
  await main.fill(body+'Bozza locale');
  const oldStamp=(await request('getBloomItem',[id])).modifiedAt;
  await request('saveBloomItem',[{...base,text:'Telefono già modificato'}]);
  db.sqlite.prepare('UPDATE web_bloom_items SET modified_at=? WHERE id=?').run(oldStamp,id);
  await save.click();
  await page.waitForTimeout(300);
  assert.equal(saves,0,'stale same-stamp readback must block before write');
  assert.equal(await main.inputValue(),body+'Bozza locale');
  assert.match(await form.locator('[data-nb-err]').innerText(),/modificat/i);
  assert.equal((await request('getBloomItem',[id])).body,'Telefono già modificato');
  await form.getByRole('button',{name:'Annulla'}).click();
  await card.click();await form.waitFor();await main.fill('Bozza concorrente');race=true;await save.click();
  await page.waitForTimeout(300);
  assert.equal(saves,1);
  assert.equal(await main.inputValue(),'Bozza concorrente');
  assert.match(await form.locator('[data-nb-err]').innerText(),/modificat/i);
  assert.equal((await request('getBloomItem',[id])).body,'Modifica concorrente');
  await form.getByRole('button',{name:'Annulla'}).click();
  await card.click();await form.waitFor();await main.fill(body+'Nuova revisione');await save.click();await form.waitFor({state:'hidden'});
  const final=await request('getBloomItem',[id]);
  assert.equal(final.body,body+'Nuova revisione');assert.equal(final.notes,notes);assert.deepEqual(final.tags,['unknown-old-category']);
  console.log(width,'Bloom blocked stale snapshot, actual legacy conflict, then valid save retains unknown tag');
  await page.close();
 }
}finally{await browser.close()}
