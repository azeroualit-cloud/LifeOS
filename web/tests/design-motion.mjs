import { chromium } from "playwright-core";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { Script } from "node:vm";

import {execFileSync} from "node:child_process";
import {fileURLToPath} from "node:url";
const root=fileURLToPath(new URL("../../",import.meta.url));
const assets=ext=>["confirm","odometer"].map(n=>readFileSync(new URL("../ui/motion/"+n+"."+ext,import.meta.url),"utf8")).join("\n");
const chrome=process.env.CHROME_PATH || (process.platform==="win32" ? "C:/Program Files/Google/Chrome/Application/chrome.exe" : undefined);

async function benchmark(browser, source) {
  // Use the site's real pill template with synthetic values. No page scripts or data requests.
  const template=source.match(/return `(<button type="button" class="n3-pill".*?<\/button>)`;/)?.[1];
  assert.ok(template, "Missing n3-pill template");
  const render=(i,p)=>template
    .replace(/aria-label=".*?"><small>.*?<\/small>/,'aria-label="Test"><small>Test</small>')
    .replace(/<b>.*?<\/b>/,`<b data-odometer="micro-ref${i}">${p}%</b>`)
    .replace(/style="[^"]+"/,`style="width:${p}%;background:green"`)
    .replace('${id}',"ref"+i);
  const markup=[36,37].map(p=>Array.from({length:12},(_,i)=>render(i,p)).join(""));
  assert.ok(!markup.some(html=>html.includes('${')));
  const before=execFileSync("git",["show","0531736:web/design-motion.js"],{cwd:root,encoding:"utf8"});
  for(const [name,content] of [["before",before],["after",assets("js")]]) {
    const page=await browser.newPage();
    await page.setContent('<section id="today"></section><section id="nutrition"></section><section id="tasks"></section>');
    await page.evaluate(()=>{
      window.stats={ms:0,scans:0};
      const query=Element.prototype.querySelectorAll;
      Element.prototype.querySelectorAll=function(s){
        if(s==="[data-odometer]")stats.scans++;
        return query.call(this,s);
      };
      window.MutationObserver=class extends MutationObserver {
        constructor(fn){super((...args)=>{const t=performance.now();fn(...args);stats.ms+=performance.now()-t})}
      };
    });
    await page.addScriptTag({content});
    const result=await page.evaluate(async markup=>{
      const food=document.querySelector("#nutrition"), tasks=document.querySelector("#tasks");
      const rows='<div><span>Voce</span><strong>Prova</strong></div>'.repeat(200);
      const samples=[];
      for(let run=0;run<13;run++){
        stats.ms=stats.scans=0;
        for(let i=0;i<30;i++){
          tasks.innerHTML=rows;
          if(i%5===0) food.innerHTML=markup[(i/5)%2];
          await Promise.resolve();
          await Promise.resolve();
        }
        if(run>=2)samples.push(stats.ms);
      }
      return {observerMedianMs:samples.sort((a,b)=>a-b)[5],scans:stats.scans,digits:food.querySelectorAll(".life-digit").length};
    },markup);
    console.log(name,result);
    assert.equal(result.digits,12);
    if(name==="after") assert.ok(result.scans<=72);
    await page.close();
  }
}
if (process.argv[2]) {
  const page = readFileSync(process.argv[2], "utf8");
  for (const [,script] of page.matchAll(/<script(?:\s+id="[^"]+")?>([\s\S]*?)<\/script>/gi)) new Script(script);
  assert.match(page, /await window.lifeConfirm/);
  for (const ext of ["js","css"]) for (const name of ["confirm","odometer"]) {
    const asset = readFileSync(new URL('../ui/motion/'+name+'.'+ext,import.meta.url),'utf8');
    assert.ok(page.replaceAll('\r','').includes(asset.replaceAll('\r','').trim()),name+'.'+ext);
  }
  assert.match(page, /data-odometer="food-kcal"/);
}
const browser = await chromium.launch({executablePath: chrome});
try {
  if(process.argv[3]) await benchmark(browser,readFileSync(process.argv[3],"utf8"))
  const page = await browser.newPage({viewport:{width:320,height:500}});
  await page.setContent('<button id="open">Elimina</button><div id="amount" data-odometer="test">19,90 €</div>');
  for (const ext of ["js", "css"]) {
    const content = assets(ext);
    await page[ext === "js" ? "addScriptTag" : "addStyleTag"]({ content });
  }
  await page.evaluate(() => document.getElementById("open").onclick = async () => {
    window.choice = await window.lifeConfirm("Eliminare «<img>»? Questa modifica è permanente.");
  });
  const button = page.locator("#open");
  await button.click();
  assert.equal(await page.locator(":focus").textContent(),"Annulla");
  assert.equal(await page.locator("dialog img").count(),0);
  assert.ok(await page.locator("dialog").evaluate(el=>el.scrollWidth <= el.clientWidth));
  await page.keyboard.press("Escape");
  await page.waitForFunction(()=>window.choice === false);
  assert.equal(await page.locator(":focus").getAttribute("id"),"open");
  await button.click();
  await page.locator(".life-danger").click();
  await page.waitForFunction(()=>window.choice === true);
  await page.evaluate(()=>document.getElementById("amount").textContent="19,91 €");
  assert.deepEqual(await page.locator(".life-digit").allTextContents(), ["1"]);
  assert.equal(await page.locator("#amount").textContent(),"19,91 €");
  await page.evaluate(()=>document.querySelector("#amount").outerHTML='<div id="amount" data-odometer="test">29,91 €</div>');
  assert.deepEqual(await page.locator(".life-digit").allTextContents(), ["2"]);
  await page.evaluate(()=>document.querySelector("#amount").textContent="29,91 €");
  assert.equal(await page.locator(".life-digit").count(),0);
  await page.evaluate(()=>document.querySelector("#amount").firstChild.data="129,91 €");
  assert.equal(await page.locator(".life-digit").count(),0, "format/length change must not roll digits");
  await page.emulateMedia({reducedMotion:"reduce"});
  await page.evaluate(()=>window.lifeNumber(document.getElementById("amount"),"20,30 €"));
  assert.equal(await page.locator(".life-digit").count(),0);
  console.log("OK confirmation, focus, cancellation, per-digit animation, reduced motion");
} finally { await browser.close(); }
