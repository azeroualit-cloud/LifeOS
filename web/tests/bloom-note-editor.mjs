import {chromium} from 'playwright';
import {readFileSync} from 'node:fs';
import assert from 'node:assert/strict';
import {env} from '../../backend/bloom-foods/tests/sqlite-env.mjs';
import {bloomFoodsAction} from '../../backend/bloom-foods/bloomfoods.mjs';
const html=readFileSync(process.argv[2],'utf8');
const browser=await chromium.launch({executablePath:process.env.CHROME_PATH});
try{
  for(const width of [320,375,1440,1792]){
    const db=env(), request=(method,args)=>bloomFoodsAction(db,method,args);
    const id='bloom-test-note',tag='bloom-test-tag';
    const body=Array.from({length:80},(_,i)=>'Riga di prova '+i+' contenuto lungo.').join('\n');
    const notes='Appunti separati, non uniti al testo.';
    await request('saveBloomCollection',[{id:tag,name:'Sintetica'}]);
    await request('saveBloomItem',[{id,title:'Nota molto lunga',text:body,notes,urlString:'https://example.invalid/nota',tagIDs:[tag],kind:'note',noteFiles:[{name:'fixture.txt',type:'public.text',data:'AAAA'}]}]);
    const initial=await request('getBloomItem',[id]);
    const page=await browser.newPage({viewport:{width,height:844},reducedMotion:'reduce'});
    page.setDefaultTimeout(5000);
    await page.route('**/*',r=>r.request().isNavigationRequest()?r.fulfill({body:html,contentType:'text/html'}):r.abort());
    await page.exposeFunction('bloomRequest',request);
    await page.goto('https://lifeos.invalid/');
    await page.waitForSelector('.loSummary button');
    await page.evaluate(async()=>{
      const old=workerRequest;
      workerRequest=(method,args,...rest)=>['getBloom','getBloomItem','saveBloomItem'].includes(method)?window.bloomRequest(method,args):old(method,args,...rest);
      nb.bloom=await window.bloomRequest('getBloom',[]);setView('bloom');
    });
    await page.locator('#bloom .b100-card[data-nb-item="'+id+'"]').first().click();
    const form=page.locator('#nb-dialog form[data-nb-form="item"]');
    await form.waitFor();
    const main=form.locator('textarea[name="body"]'), secondary=form.locator('textarea[name="notes"]');
    const dimensions=await main.boundingBox();
    assert.ok(dimensions.height>=220,JSON.stringify(dimensions));
    assert.equal(await main.inputValue(),body);
    assert.equal(await secondary.isVisible(),false);
    assert.equal(await main.evaluate(el=>document.activeElement===el),true);
    const save=form.getByRole('button',{name:'Salva',exact:true});
    const saveBox=await save.boundingBox();
    assert.ok(saveBox.y+saveBox.height<=844 && saveBox.y>=0);
    assert.ok(await main.evaluate(el=>el.scrollHeight>el.clientHeight));
    for(const theme of ['dark','light']){
      await page.evaluate(v=>document.documentElement.dataset.theme=v,theme);
      assert.equal(await form.evaluate(el=>el.scrollWidth<=el.clientWidth+1),true);
    }
    await main.fill(body+'\nNuova riga');
    await save.click();
    await form.waitFor({state:'hidden'});
    const firstSaved=await request('getBloomItem',[id]);
    assert.equal(firstSaved.body,body+'\nNuova riga');
    assert.equal(firstSaved.notes,notes);
    assert.deepEqual(firstSaved.files,initial.files);
    await page.locator('#bloom .b100-card[data-nb-item="'+id+'"]').first().click();
    await form.waitFor();
    assert.equal(await main.inputValue(),body+'\nNuova riga');
    const details=form.locator('details.bloom-editor-details>summary');
    await details.focus();await details.press('Enter');
    assert.equal(await secondary.isVisible(),true);
    assert.equal(await secondary.inputValue(),notes);
    assert.equal(await form.locator('input[name="url"]').inputValue(),initial.url);
    assert.equal(await form.locator('input[name="tag"]:checked').count(),1);
    assert.ok(await form.locator('.b99-item-extra [data-nb-act=trash]').isVisible());
    await secondary.fill(notes+' Aggiunta.');
    await save.click();
    await form.waitFor({state:'hidden'});
    const updated=await request('getBloomItem',[id]);
    assert.equal(updated.body,body+'\nNuova riga');
    assert.equal(updated.notes,notes+' Aggiunta.');
    assert.equal(updated.url,initial.url);
    assert.deepEqual(updated.tags,initial.tags);
    assert.deepEqual(updated.files,initial.files);
    assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth),width);
    console.log(width,'Bloom long editor, notes separate, actions accessible, SQLite fields intact',dimensions.height);
    await page.close();
  }
}finally{await browser.close();}
