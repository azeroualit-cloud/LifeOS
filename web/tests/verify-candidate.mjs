import {execFileSync} from 'node:child_process';
import {createHash} from 'node:crypto';
import {readFileSync,readdirSync} from 'node:fs';
import {fileURLToPath} from 'node:url';
import {resolve} from 'node:path';
import assert from 'node:assert/strict';

process.chdir(fileURLToPath(new URL('../../',import.meta.url)));
const page = resolve('web/local-preview/index.html');
const source = resolve('web/local-preview/source.html');
process.env.LIFEOS_PAGE = page;
if(process.platform === 'win32') process.env.CHROME_PATH ??= 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const hash = () => createHash('sha256').update(readFileSync(page)).digest('hex');
const candidate = hash();
const run = (...args) => execFileSync(process.execPath,args,{stdio:'inherit'});
const backend = 'backend/bloom-foods/tests/';
run('--test',...readdirSync(backend).filter(f=>f.endsWith('.test.mjs')).map(f=>backend+f),'web/tests/core.test.mjs');
for(const [name,...args] of [
  ['rome-dates',source,page], ['diary-web110',page], ['task-retention'],
  ['offline-site'], ['preview-guide',page], ['diary-worker',page], ['diary-browser',page],
  ['finance-controls',resolve('web/local-preview/original.html'),page],
  ['finance-categories-local',page], ['alerts-browser',page], ['food-portions110',page],
  ['dashboard',source,page], ['calendar',resolve('web/local-preview/original.html'),page],
  ['tasks-browser',page], ['tasks-board',source,page], ['shared-ui',source,page], ['design-controls',page],
  ['design-layout',page], ['design-motion',page,source]
]){
  console.log(name);
  run('web/tests/'+name+(name==='rome-dates'?'.cjs':'.mjs'),...args);
  assert.equal(hash(),candidate);
}
console.log('Verified SHA256',candidate);
