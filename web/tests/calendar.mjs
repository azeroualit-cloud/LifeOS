import {chromium} from 'playwright';
import {pathToFileURL} from 'node:url';
import assert from 'node:assert/strict';

const browser=await chromium.launch({executablePath:process.env.CHROME_PATH});
try {
  let baseline;
  for (const file of process.argv.slice(2)) {
    const page=await browser.newPage({viewport:{width:390,height:844},reducedMotion:'reduce'});
    page.setDefaultTimeout(4000);
    const errors=[];
    page.on('pageerror',e=>errors.push(e.message));
    await page.route(/^https?:/,r=>r.abort());
    await page.goto(pathToFileURL(file).href);
    await page.waitForSelector('.loSummary button');
    const {samples,ms}=await page.evaluate(()=>{
      const previous=[life.data,life.selected,life.month,osPrivate.doc];
      function seed(month) {
        const day=month+'-12';
        life.selected=day;life.month=month;
        life.data={...life.data,today:day,shifts:[{day,kind:Object.keys(osShift)[0]}],
          events:['done','open','skipped','open'].map((occurrence_status,i)=>({
            day,id:i+1,title:'Pranzo <&> '+i,occurrence_status,start_time:i?'09:30':'12:00'
          })),
          tasks:['done','todo','waiting'].map((status,i)=>({
            status,id:i+1,title:'Attività '+i,scheduled_date:day,due_date:i===1?day:month+'-13'
          }))};
        osPrivate.doc={entries:[{day,time:'10:00',type:'incontro',people:[]}]};
      }
      const samples=['2024-02','2026-03','2026-10','2026-12'].map(month=>{
        seed(month);
        const box=document.createElement('template');
        box.innerHTML=osCalendar();
        return [...box.content.querySelectorAll('button.os-day')].map(button=>[
          button.dataset.lifeDay, [...button.classList].join(' '),button.getAttribute('aria-label'),
          button.title,button.dataset.kind,button.innerHTML
        ]);
      });
      const times=[];
      for(let i=0;i<11;i++){
        const start=performance.now();
        for(let j=0;j<10;j++) osCalendar();
        if(i>1) times.push(performance.now()-start);
      }
      [life.data,life.selected,life.month,osPrivate.doc]=previous;
      return {samples,ms:times.sort((a,b)=>a-b)[4]};
    });
    console.log('10 calendar renders, median ms',ms);
    for(const [i,month] of samples.entries()){
      assert.equal(month.filter(d=>!d[1].includes('other')).length,[29,31,31,31][i]);
      const day=month.find(d=>d[1].includes('selected'));
      assert.ok(day[5].includes('Pranzo &lt;&amp;&gt; 0'));
      assert.ok(!day[5].includes('Pranzo &lt;&amp;&gt; 2'));
      assert.equal(day[5].split('Attività 1').length,2);
      assert.ok(day[5].includes('c1-pi'));
      if(baseline) month.forEach((cell,j)=>assert.deepEqual(cell,baseline[i][j]));
    }
    baseline=samples;
    await page.evaluate(()=>setView('calendar'));
    const next=page.locator('#calendar .os-day:not(.other):not(.selected)').first();
    const day=await next.getAttribute('data-life-day');
    await next.click();
    await page.waitForFunction(d=>life.selected===d,day);
    assert.deepEqual(errors,[]);
    await page.close();
  }
} finally { await browser.close(); }
