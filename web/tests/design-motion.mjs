import { chromium } from "playwright-core";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { Script } from "node:vm";

if (process.argv[2]) {
  const page = readFileSync(process.argv[2], "utf8");
  for (const [,script] of page.matchAll(/<script(?:\s+id="[^"]+")?>([\s\S]*?)<\/script>/gi)) new Script(script);
  assert.match(page, /await window.lifeConfirm/);
  assert.match(page, /data-odometer="food-kcal"/);
}
const browser = await chromium.launch({executablePath: process.env.CHROME_PATH});
try {
  const page = await browser.newPage({viewport:{width:320,height:500}});
  await page.setContent('<button id="open">Elimina</button><div id="amount" data-odometer="test">19,90 €</div>');
  for (const ext of ["js", "css"]) {
    const content = readFileSync(new URL("../design-motion." + ext, import.meta.url), "utf8");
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
  await page.emulateMedia({reducedMotion:"reduce"});
  await page.evaluate(()=>window.lifeNumber(document.getElementById("amount"),"20,30 €"));
  assert.equal(await page.locator(".life-digit").count(),0);
  console.log("OK confirmation, focus, cancellation, per-digit animation, reduced motion");
} finally { await browser.close(); }
