import {chromium} from 'playwright';
import {readFileSync} from 'node:fs';
import assert from 'node:assert/strict';
import {env} from '../../backend/bloom-foods/tests/sqlite-env.mjs';
import {bloomFoodsAction} from '../../backend/bloom-foods/bloomfoods.mjs';

const html=readFileSync(process.argv[2],'utf8');
const browser=await chromium.launch({executablePath:process.env.CHROME_PATH});
const day='2026-12-12';
try {
  for(const width of [320,375,1792]){
    const page=await browser.newPage({viewport:{width,height:900},reducedMotion:'reduce'});
    await page.route('**/*',r=>r.request().isNavigationRequest()?r.fulfill({body:html,contentType:'text/html'}):r.abort());
    await page.goto('https://lifeos.invalid/');await page.waitForSelector('.loSummary button');
    for(const name of ['Nome Cognome','A'.repeat(30),'B'.repeat(60)]){
      const db=env();
      const saved=await bloomFoodsAction(db,'applyEventOps',[[{op:'add',entry:{id:'test-person-1',day,time:'09:30',type:'incontro',people:[name]}}]]);
      assert.equal(saved.saved,true);
      const readback=await bloomFoodsAction(db,'getSettings',['private-log']);
      assert.deepEqual(readback.doc.entries[0].people,[name]);
      await page.evaluate(({day,doc})=>{
        life.selected=day;life.month=day.slice(0,7);
        life.data={...life.data,today:day,shifts:[],events:[],tasks:[]};
        osPrivate.doc=doc;setView('calendar');renderLifeOS();
      },{day,doc:readback.doc});
      const row=page.locator('#calendar .p99-row').first();
      await row.waitFor();
      for(const theme of ['dark','light']){
        await page.evaluate(t=>document.documentElement.dataset.theme=t,theme);
        await row.scrollIntoViewIfNeeded();
        const info=await row.evaluate(el=>{
          const r=el.getBoundingClientRect(),label=el.querySelector('span:not(.et-ic)'),button=el.querySelector('button'),b=button.getBoundingClientRect(),l=label.getBoundingClientRect();
          return {documentWidth:document.documentElement.scrollWidth,text:label.textContent,labelOverflow:label.scrollWidth>label.clientWidth+1,button:[b.x,b.right,b.width,b.height],row:[r.x,r.right],label:[l.x,l.right],hit:document.elementFromPoint(b.x+b.width/2,b.y+b.height/2)?.closest('button')===button};
        });
        console.log(width,name.length,theme,JSON.stringify(info));
        assert.ok(info.text.includes(name));
        assert.equal(info.labelOverflow,false);
        assert.equal(info.hit,true);
        assert.equal(info.documentWidth,width);
        assert.ok(info.row[0]>=0&&info.row[1]<=width);
        assert.ok(info.button[0]>=info.label[1]-1&&info.button[1]<=width);
        assert.ok(info.button[2]>=29&&info.button[3]>=29);
        await row.locator('button').focus();
        assert.equal(await row.locator('button').evaluate(el=>document.activeElement===el),true);
      }
    }
    await page.close();
  }
}finally{await browser.close()}
