import {chromium} from 'playwright';
import assert from 'node:assert/strict';
import {pathToFileURL} from 'node:url';

const browser=await chromium.launch({executablePath:process.env.CHROME_PATH});
try{
  for(const width of [390,1366]){
    const page=await browser.newPage({viewport:{width,height:844},reducedMotion:'reduce'});
    page.setDefaultTimeout(4000);
    const errors=[];
    page.on('pageerror',e=>errors.push(e.message));
    await page.route(/^https?:/,r=>r.abort());
    await page.goto(pathToFileURL(process.argv[2]).href);
    await page.waitForSelector('.loSummary button');
    await page.evaluate(()=>{
      if(lifeOSLocalMode.mode!=='demo')throw Error('Requires offline demo');
      const old={id:'legacy',enabled:true,type:'categoryOver',name:'Benzina',params:{category:'Benzina',amount:150}};
      const daily={...old,id:'daily',enabled:false,days:[1,2,3,4,5,6,7],delivery:'sound',time:'09:00'};
      const trend={id:'trend',enabled:true,type:'paceAbove',name:'Trend',params:{percent:10}};
      hub.alerts={doc:{version:2,rules:[old,daily,trend],weekly:{enabled:false}},modified:Date.now()};
      hub.log=[];
      setView('alerts');
    });
    const toggle=id=>page.locator('[data-al9-toggle="'+id+'"]');
    const enabled=()=>page.evaluate(()=>hub.alerts.doc.rules.map(rule=>[rule.id,rule.enabled]));
    await toggle('daily').click();
    await page.locator('#alerts .errorbox').filter({hasText:'soglia attiva'}).waitFor();
    assert.deepEqual(await enabled(),[['legacy',true],['daily',false],['trend',true]]);
    await toggle('legacy').click();
    await page.waitForFunction(()=>hub.alerts.doc.rules[0].enabled===false && !hub.busy);
    await toggle('daily').click();
    await page.waitForFunction(()=>hub.alerts.doc.rules[1].enabled===true);
    assert.deepEqual(await enabled(),[['legacy',false],['daily',true],['trend',true]]);
    assert.deepEqual(errors,[]);
    console.log(width,'Benzina daily duplicate blocked, distinct trend preserved, replacement enabled');
    await page.close();
  }
} finally { await browser.close(); }
