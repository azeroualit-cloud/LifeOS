import {readFileSync, mkdtempSync, writeFileSync, rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {pathToFileURL} from 'node:url';
import {execFileSync} from 'node:child_process';
import assert from 'node:assert/strict';
const chrome = process.env.CHROME || 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const read = file => readFileSync(new URL('../'+file,import.meta.url), 'utf8');
const folder = mkdtempSync(join(tmpdir(),'lifeos-layout-'));
const styles = process.argv[2] ? [...readFileSync(process.argv[2],'utf8').matchAll(/<style[^>]*>[^]*?<\/style>/gi)].map(m=>m[0]).join('') : '';
try {
  const page = join(folder,'test.html');
  writeFileSync(page, styles + `<style>${read('design-layout.css')}</style>
    <div id="nb-dialog"></div><script>${read('design-layout.js')}</script>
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
  const html=execFileSync(chrome,['--headless','--disable-gpu','--disable-background-networking','--no-first-run','--user-data-dir='+join(folder,'profile'),'--window-size=390,844','--virtual-time-budget=1000','--dump-dom',pathToFileURL(page).href],{encoding:'utf8',maxBuffer:10e6,stdio:['ignore','pipe','ignore']});
  const result=JSON.parse(html.match(/data-result="([^"]+)"/)[1].replaceAll('&quot;','"'));
  assert.deepEqual(result.slice(0,6),['Nome','Test','Demo',1,true,'sticky']);
  if(styles) assert.equal(result[6],true);
  console.log('Mobile food form OK');
} finally {rmSync(folder,{recursive:true,force:true,maxRetries:5});}
