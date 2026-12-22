import {chromium} from 'playwright';
import {readFileSync} from 'node:fs';
import assert from 'node:assert/strict';
import {env} from '../../backend/bloom-foods/tests/sqlite-env.mjs';
import {bloomFoodsAction} from '../../backend/bloom-foods/bloomfoods.mjs';
const html=readFileSync(process.argv[2],'utf8');
const browser=await chromium.launch({executablePath:process.env.CHROME_PATH});
const body='# Titolo\n**forte** e [sicuro](https://example.invalid/test)\n\n- Uno\n- Due\n\n1. Primo\n2. Secondo\n\n<img src=x onerror=alert(1)>\n[pericolo](javascript:alert(1))\n[non sicuro](data:text/html,test)\n![immagine](https://example.invalid/image)';
try{
  for(const width of [320,375,1440,1792]){
    const db=env(), request=(method,args)=>bloomFoodsAction(db,method,args);
    const id='bloom-markdown-fixture',notes='Campo privato distinto';
    await request('saveBloomItem',[{id,title:'Prova Markdown',text:body,notes,urlString:'https://example.invalid/original',kind:'note'}]);
    const page=await browser.newPage({viewport:{width,height:844},reducedMotion:'reduce'});
    let externalRequests=0;
    await page.route('**/*',r=>{if(r.request().isNavigationRequest())return r.fulfill({body:html,contentType:'text/html'});if(r.request().url().startsWith('https://example.invalid'))externalRequests++;return r.abort()});
    await page.exposeFunction('bloomRequest',request);
    await page.goto('https://lifeos.invalid/');await page.waitForSelector('.loSummary button');
    await page.evaluate(async()=>{const old=workerRequest;workerRequest=(method,args,...rest)=>['getBloom','getBloomItem','saveBloomItem'].includes(method)?window.bloomRequest(method,args):old(method,args,...rest);nb.bloom=await window.bloomRequest('getBloom',[]);setView('bloom')});
    await page.locator('#bloom .b100-card[data-nb-item="'+id+'"]').first().click();
    const form=page.locator('#nb-dialog form[data-nb-form="item"]');await form.waitFor();
    const main=form.locator('textarea[name="body"]'), details=form.locator('details.bloom-markdown');
    assert.equal(await main.inputValue(),body);assert.equal(await details.count(),1);
    assert.equal(await details.getAttribute('open'),null);
    const summary=details.locator('summary');await summary.focus();await summary.press('Enter');
    const preview=details.locator('.bloom-markdown-content');
    assert.equal(await preview.locator('h3').textContent(),'Titolo');
    assert.equal(await preview.locator('strong').textContent(),'forte');
    assert.deepEqual(await preview.locator('ul>li').allTextContents(),['Uno','Due']);
    assert.deepEqual(await preview.locator('ol>li').allTextContents(),['Primo','Secondo']);
    assert.equal(await preview.locator('a').count(),1);
    assert.equal(await preview.locator('a').getAttribute('href'),'https://example.invalid/test');
    assert.match(await preview.locator('a').getAttribute('rel'),/noopener/);
    assert.match(await preview.textContent(),/<img src=x onerror=alert\(1\)>/);
    assert.match(await preview.textContent(),/javascript:alert/);
    assert.equal(await preview.locator('img,script,iframe').count(),0);
    assert.equal(externalRequests,0);
    for(const theme of ['dark','light']){await page.evaluate(t=>document.documentElement.dataset.theme=t,theme);assert.ok(await preview.evaluate(el=>el.scrollWidth<=el.clientWidth+1));}
    await main.fill(body+'\n\n## Nuovo');assert.equal(await preview.locator('h4').textContent(),'Nuovo');
    await form.getByRole('button',{name:'Salva',exact:true}).click();await form.waitFor({state:'hidden'});
    const stored=await request('getBloomItem',[id]); assert.equal(stored.body,body+'\n\n## Nuovo');assert.equal(stored.notes,notes);assert.equal(stored.url,'https://example.invalid/original');
    console.log(width,'Markdown preview: headings, emphasis, lists, safe link, hostile syntax inert, raw save preserved');await page.close();
  }
}finally{await browser.close()}
