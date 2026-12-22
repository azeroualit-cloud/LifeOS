import {chromium} from 'playwright';
import {readFileSync} from 'node:fs';
import assert from 'node:assert/strict';
const read = file => readFileSync(new URL('../'+file,import.meta.url), 'utf8');
const browser=await chromium.launch({executablePath:process.env.CHROME_PATH || process.env.CHROME});
const styles = process.argv[2] ? [...readFileSync(process.argv[2],'utf8').matchAll(/<style[^>]*>[^]*?<\/style>/gi)].map(m=>m[0]).join('') : '';
try {
  const page=await browser.newPage({viewport:{width:390,height:844}});
  await page.route('**/*',route=>route.abort());
  await page.setContent(styles + `<style>${read('features/nutrition/form.css')}</style>
    <div id="nb-dialog"></div><script>${read('features/nutrition/form.js')}</script>
    <script>
    document.addEventListener('DOMContentLoaded',()=>{
      document.getElementById('nb-dialog').innerHTML = '<div class="modal"><form class="os-form nb-form" data-nb-form="food"><label class="wide">Nome<input required name="name" placeholder="Test"></label><label class="nb-check"><input type="checkbox">Verifica</label><div class="form-actions"></div></form></div>';
      setTimeout(()=>{
        const field=document.querySelector('input'), form=field.form;
        field.focus(); field.value="Demo";
        const box=document.querySelector('.modal'), css=getComputedStyle(box);
        const dark=css.backgroundColor;
        document.documentElement.dataset.theme="light";
        document.body.dataset.result=JSON.stringify([field.labels[0].textContent,field.placeholder,new FormData(form).get('name'),document.querySelectorAll('.life-floating').length, parseFloat(getComputedStyle(field).fontSize)>=16,getComputedStyle(document.querySelector('.form-actions')).position,dark!==css.backgroundColor]);
      },50);
    });
    </script>`);
  await page.waitForFunction(()=>document.body.dataset.result,{},{timeout:2500});
  const result=await page.evaluate(()=>JSON.parse(document.body.dataset.result));
  assert.deepEqual(result.slice(0,6),['Nome','Test','Demo',1,true,'sticky']);
  if(styles) assert.equal(result[6],true);
  console.log('Mobile food form OK');
} finally { await browser.close(); }
