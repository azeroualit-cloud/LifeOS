import { chromium } from 'playwright';
import { readFileSync } from 'node:fs';
import assert from 'node:assert/strict';

const files = process.argv.slice(2);
assert.equal(files.length, 2, 'node shared-ui.mjs source.html candidate.html');
const browser = await chromium.launch({executablePath: process.env.CHROME_PATH || process.env.CHROME});
try {
  for (const width of [390, 1366]) {
    const page = await browser.newPage({viewport:{width,height:900}, reducedMotion:'reduce'});
    await page.route('**/*', route => route.abort());
    const palettes = new Map();
    for (const [index, path] of files.entries()) {
      const html = readFileSync(path, 'utf8');
      // Keep style order and actual template controls. Never execute site scripts.
      const styles = [...html.matchAll(/<style\b[^>]*>[\s\S]*?<\/style>/gi)].map(m=>m[0]).join('\n');
      const actions = html.match(/<div class="form-actions"><button type="button" data-close="1">Annulla<\/button><button class="save"[^>]*>Salva<\/button><\/div>/)[0];
      const toolbar = html.match(/<div class="lo-toolbar-actions"[^>]*>.*?<\/div>/)[0];
      const due = html.match(/<span class="due-badge due-\$\{kind\}">.*?<\/span>/)[0].replace('${kind}','today').replace('${label}','Oggi');
      const delivery = html.match(/<span class="hub-badge hub-badge-\$\{k\}"[^>]+>.*?<\/span>/)[0].replace('${k}','sound').replace(/title=".*?">.*?</,'>Suono<');
      const chip = (name,label) => {
        const start = html.indexOf('<button type="button" class="'+name+'${');
        assert.ok(start >= 0);
        return html.slice(start,html.indexOf('</button>',start)+9)
          .replace(/\$\{[^}]+\}/g, token=>token.includes(' on')?'':label);
      };
      const bloom = html.match(/<span class="b99-badge">.*?<\/span>/)[0].replace(/>.*?</,'>Libro<');
      await page.setContent(styles + `
        <section id="admin"><div id="cat95"><div class="cat-chips">${chip('cat-chip','Benzina')}</div></div></section>
        <section id="nutrition"><div class="n98-chips">${chip('n98-chip','Integratori')}</div></section>
        <section id="bloom"><button class="b99-card"><span class="b99-thumb">${bloom}</span></button></section>
        <header class="top">${toolbar}</header>
        <section id="tasks" class="view active">${due}</section>
        <section id="alerts" class="view active">${delivery}</section>
        <div id="nb-dialog"><div class="modal">${actions}</div></div>
        <div id="dialog"><div class="modal ff">${actions}</div></div>`);
      for (const theme of ['dark','light']) {
        await page.evaluate(t=>{ document.documentElement.dataset.theme=t; document.documentElement.removeAttribute('style'); },theme);
        const measure = () => page.evaluate(() => {
          const selectors=['#nb-dialog .save','#nb-dialog button[type=button]','#dialog .save','.lo-tool-control','.cat-chip','.n98-chip','.due-badge','.hub-badge','.b99-badge'];
          return selectors.map(s=>{
            const el=document.querySelector(s), css=getComputedStyle(el);
            return [el.offsetHeight,parseFloat(css.paddingLeft),el.offsetWidth,el.scrollWidth>el.clientWidth+1];
          });
        });
        const before = await measure();
        console.log(width,theme,index?'candidate':'source',JSON.stringify(before));
        const palette = await page.evaluate(() => {
          const colors = el => {
            const css = getComputedStyle(el);
            return [css.color,css.backgroundColor,css.borderColor];
          };
          return ['.cat-chip','.n98-chip','.b99-badge'].map(selector => {
            const element = document.querySelector(selector);
            const base = colors(element);
            element.classList.add('on');
            const selected = colors(element);
            element.classList.remove('on');
            return [base,selected];
          });
        });
        if(!index) { palettes.set(theme,palette); continue; }
        assert.deepEqual(palette,palettes.get(theme));
        assert.equal(await page.locator('#life-shared-ui').count(),1);
        assert.ok(before.every(([h,,,overflow],i)=>h >= (i<6?44:22) && !overflow));
        assert.equal(before[0][1],width===390?16:20);
        assert.equal(before[6][1],width===390?8:10);
        await page.evaluate(()=>{
          document.documentElement.style.setProperty('--ui-target','56px');
          document.documentElement.style.setProperty('--ui-badge-height','30px');
        });
        const after=await measure();
        assert.ok(after.every(([h],i)=>h >= (i<6?56:30)),JSON.stringify(after));
      }
    }
    await page.close();
  }
} finally { await browser.close(); }
