import {chromium} from 'playwright';
import {readFileSync} from 'node:fs';
import assert from 'node:assert/strict';
const html=readFileSync(process.argv[2],'utf8');
const browser=await chromium.launch({executablePath:process.env.CHROME_PATH});
try{
 const page=await browser.newPage({viewport:{width:375,height:844},reducedMotion:'reduce'});
 await page.route('**/*',r=>r.request().isNavigationRequest()?r.fulfill({body:html,contentType:'text/html'}):r.abort());
 await page.goto('https://lifeos.invalid/');await page.waitForSelector('.loSummary button');
 const closed=await page.evaluate(async()=>{
  const old=workerRequest;
  let resolve;
  workerRequest=(m,a,...rest)=>m==='getBloomItem'?new Promise(r=>resolve=r):old(m,a,...rest);
  const pending=nbOpenItem('old');nbClose();
  resolve({id:'old',title:'Vecchia',body:'Testo',notes:'',tags:[],files:[]});await pending;
  return document.querySelector('#nb-dialog').classList.contains('hidden');
 });
 assert.equal(closed,true,'late read must not reopen closed editor');
 const last=await page.evaluate(async()=>{
  let resolveA,resolveB;
  workerRequest=(m,a)=>new Promise(r=>{if(a[0]==='A')resolveA=r;else resolveB=r});
  const first=nbOpenItem('A'),second=nbOpenItem('B');
  resolveB({id:'B',title:'B',body:'B',tags:[],files:[]});await second;
  resolveA({id:'A',title:'A',body:'A',tags:[],files:[]});await first;
  return document.querySelector('#nb-dialog input[name=id]').value;
 });
 assert.equal(last,'B','last selected note must win');
 console.log('Bloom late read after close and reversed selection responses safe');
 await page.close();
}finally{await browser.close()}
