import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import {readFileSync, mkdtempSync, rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {execFileSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';

const root = fileURLToPath(new URL('../../', import.meta.url));
const fixture = join(root, 'web/tests/fixtures/expense-split-destination109.js');
const temp = mkdtempSync(join(tmpdir(), 'lifeos-split109-'));
test.after(() => rmSync(temp, {recursive:true, force:true}));
const patched = join(temp, 'patched.js');
execFileSync('py', ['-3', join(root, 'scripts/fix-expense-split109.py'), '--page', fixture, patched]);
const source = readFileSync(process.env.LIFEOS_TEST_ORIGINAL_SPLIT ? fixture : patched, 'utf8');

function form({bill=false}={}) {
  const box = {dataset:{}, hidden:false, querySelector(selector) {
    if (selector === '[data-split-box]') return this;
    return selector === '.split-months' ? {} : {firstChild:{textContent:''}};
  }};
  const f = {elements:{amount:{value:'50'}, splitSavings:{value:'0'}, routingChoice:{value:''}},
    querySelector:()=>box,
    querySelectorAll:()=>[{value:'2027-01'}, {value:'2027-02'}]};
  const context = vm.createContext({f,box,rt:{isBill:bill,planSplit:true,available:{fund:0}},
    toCents:v=>Math.round(Number(v)*100),splitSummary:()=>{}});
  vm.runInContext(source+'\nglobalThis.choose=showSplit; globalThis.split=()=>splitPlan(f);',context);
  return {f,box,choose(value){f.elements.routingChoice.value=value; context.choose();},
    split(){return JSON.parse(JSON.stringify(context.split()));}};
}

test('no destination selected never allocates the expense to savings',()=>{
  const p=form();p.choose(''); assert.equal(p.f.elements.splitSavings.value,'0');
  assert.equal(p.box.dataset.planUncovered,'');
});
test('choosing budget after the placeholder allocates the full amount equally to January and February',()=>{
  const p=form();p.choose('');p.choose('__ordinary');
  assert.deepEqual(p.split(),{cents:5000,savings:0,budget:5000,months:['2027-01','2027-02'],shares:[{month:'2027-01',cents:2500},{month:'2027-02',cents:2500}]});
});
test('switching from a plan to budget clears only the previous destination default',()=>{
  const p=form();p.choose('fund');assert.equal(p.f.elements.splitSavings.value,'50');
  p.choose('__ordinary');assert.equal(p.split().budget,5000);
  p.f.elements.splitSavings.value='10';p.choose('__ordinary');
  assert.equal(p.split().savings,1000);assert.equal(p.split().budget,4000);
});
test('bill destination defaults stay zero and odd cents are conserved',()=>{
  const p=form({bill:true});p.choose('fund');assert.equal(p.f.elements.splitSavings.value,'0');
  p.choose('__ordinary');p.f.elements.amount.value='50.01';
  assert.deepEqual(p.split().shares,[{month:'2027-01',cents:2501},{month:'2027-02',cents:2500}]);
});
