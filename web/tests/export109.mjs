/* Collaudo esportazione completa (ZIP con CSV e JSON), dati finti: CHROMIUM_PATH=/usr/bin/google-chrome node tests/export109.mjs */
import {chromium} from 'playwright';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {execFileSync} from 'node:child_process';
import assert from 'node:assert/strict';
const html=fs.readFileSync(process.env.HTML||new URL('../app.html',import.meta.url),'utf8');
const tables={
 movements:Array.from({length:450},(_,i)=>({id:i,description:i%7===0?'Caffè, "bar" \nCentro':'Spesa '+i,amount:-(i+0.5),note:null})),
 web_settings:[{key:'a',doc:{x:[1,2],y:'è'}}],
 vuota:[],
};
const browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH||'/usr/bin/google-chrome',headless:true,args:['--no-sandbox']});
const ctx=await browser.newContext({viewport:{width:1280,height:900},acceptDownloads:true,colorScheme:'dark'});
const page=await ctx.newPage();const errors=[];
page.on('pageerror',e=>{if(!/Invalid time value/.test(e.message))errors.push(e.message)});
await page.route('**/*',async r=>{const q=r.request();
 if(q.isNavigationRequest())return r.fulfill({body:html,contentType:'text/html'});
 const u=new URL(q.url());if(!u.pathname.startsWith('/api/'))return r.fulfill({status:503,body:'x'});
 const m=u.pathname.slice(5),args=q.postData()?JSON.parse(q.postData()):[];
 if(m==='getAdminStatus')return r.fulfill({json:{tables:Object.entries(tables).map(([name,rows])=>({name,rows:rows.length})),bytes:1000,lastMovement:'2026-12-01',limits:{storageBytes:5e8},auth:'Password',time:new Date().toISOString()}});
 if(m==='getAdminExport'){const rows=tables[args[0]].slice(args[1],args[1]+200);return r.fulfill({json:{table:args[0],offset:args[1],rows,done:rows.length<200}});}
 return r.fulfill({json:true});});
await page.goto('http://lifeos.local');await page.waitForTimeout(300);
await page.evaluate(()=>{document.getElementById('loading')?.classList.add('hidden');life.data={today:'2026-12-05',shifts:[],events:[],tasks:[],categories:[]};setView('admin');});
await page.waitForSelector('[data-adm="zip"]',{timeout:8000});
const [dl]=await Promise.all([page.waitForEvent('download'),page.click('[data-adm="zip"]')]);
const dir=fs.mkdtempSync(path.join(os.tmpdir(),'exp-'));const file=path.join(dir,'x.zip');await dl.saveAs(file);
assert(/^lifeos-esportazione-\d{4}-\d{2}-\d{2}\.zip$/.test(dl.suggestedFilename()),dl.suggestedFilename());
execFileSync('python3',['-I','-c',`
import zipfile,csv,json,io,sys
z=zipfile.ZipFile(sys.argv[1]);assert z.testzip() is None
n=sorted(z.namelist());assert n==['LEGGIMI.txt','csv/movements.csv','csv/vuota.csv','csv/web_settings.csv','json/movements.json','json/vuota.json','json/web_settings.json'],n
rows=list(csv.DictReader(io.StringIO(z.read('csv/movements.csv').decode('utf-8-sig'),newline='')))
assert len(rows)==450 and rows[0]['description']=='Caffè, "bar" \\nCentro' and rows[449]['note']=='' ,rows[0]
assert len(json.loads(z.read('json/movements.json')))==450
assert json.loads(z.read('json/web_settings.json'))[0]['doc']=={'x':[1,2],'y':'è'}
c=list(csv.DictReader(io.StringIO(z.read('csv/web_settings.csv').decode('utf-8-sig'),newline='')))
assert json.loads(c[0]['doc'])=={'x':[1,2],'y':'è'}
t=z.read('LEGGIMI.txt').decode();assert 'movements: 450 righe' in t and 'vuota: 0 righe' in t and 'riesporta' not in t,t
`,file]);
assert.equal(await page.locator('.adm-progress').innerText(),'3 tabelle esportate (ZIP).');
assert.deepEqual(errors,[],errors.join('|'));
await browser.close();console.log('export109 OK');
