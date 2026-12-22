import {chromium} from 'playwright';
import {readFileSync} from 'node:fs';
import {pathToFileURL} from 'node:url';
import assert from 'node:assert/strict';

const [source, candidate]=process.argv.slice(2);
const original=readFileSync(source,'utf8').match(/function deskSummary\([^]*?\n\}/)[0];
const browser=await chromium.launch({executablePath:process.env.CHROME_PATH});
try {
  const page=await browser.newPage({viewport:{width:390,height:844},reducedMotion:'no-preference'});
  await page.route(/^https?:/,r=>r.abort());
  await page.goto(pathToFileURL(candidate).href);
  await page.waitForSelector('.loSummary button');
  const metrics=await page.evaluate(code=>{
    const old=Function('return '+code)();
    const sample={day:'2026-07-14',amount:'129,10 €',done:1,total:4,events:1,tasks:4};
    const normalize=markup=>markup.replace(/data-odometer="dashboard-/g,'data-rp-odo="');
    for(const day of ['2026-01-01','2026-07-14','2026-07-15','2026-12-31']){
      for(const amount of ['••••','—','1.200,02 €']){
        const values={...sample,day,amount};
        if(normalize(deskSummary(values))!==old(values)) throw Error('Changed tile content or artwork');
      }
    }
    function measure(fn){
      const samples=[];
      let bytes=0;
      for(let run=0;run<13;run++){
        const start=performance.now();
        for(let i=0;i<200;i++) bytes+=fn({...sample,tasks:i}).length;
        if(run>=2)samples.push(performance.now()-start);
      }
      return {medianMs:samples.sort((a,b)=>a-b)[5],bytes};
    }
    return [measure(old),measure(deskSummary)];
  },original);
  console.log('200 dashboard HTML renders, old and new',metrics.map(m=>m.medianMs));
  const draw=async(values={})=>page.evaluate(async v=>{
    const today=document.querySelector('#today');
    today.innerHTML=deskSummary({day:'2026-07-14',amount:'129,10 €',done:1,total:4,events:1,tasks:4,...v});
    await new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)));
    return [...today.querySelectorAll('strong')].map(node=>[
      node.textContent,[...node.querySelectorAll('.life-digit')].map(d=>d.textContent).join('')
    ]);
  },values);
  await draw();
  assert.deepEqual(await draw({amount:'129,11 €',done:2}),[
    ['129,11 €','1'],['1',''],['4',''],['2 / 4','2']
  ]);
  assert.equal((await draw({day:'2026-08-01',amount:'139,12 €'}))[0][1],'');
  await draw({amount:'••••'});
  assert.equal((await draw())[0][1],'');
  await page.emulateMedia({reducedMotion:'reduce'});
  assert.ok((await draw({tasks:8})).every(([,changed])=>!changed));
  console.log('Dashboard SVG, privacy, changed digits, month switch and reduced motion OK');
} finally { await browser.close(); }
