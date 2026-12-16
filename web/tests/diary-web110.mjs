// Pass the private, decoded APP_HTML. No network, session or records needed.
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';

const page = readFileSync(process.argv[2], 'utf8').replaceAll('\r\n', '\n');
function part(from, to) {
  const start = page.indexOf(from), end = page.indexOf(to, start + from.length);
  assert(start >= 0 && end > start, from);
  return page.slice(start, end);
}
const code = [
  part('const fdShift = ', '\n'),
  part('function fdMonday(day)', '\n'),
  part('function n98Top()', 'function n98Row('),
  part('const topBase = n98Top;', 'const render = renderNutrition;'),
  part('function week() {\n    const wk = document.querySelector("#nutrition .n98-week")', 'function importInfo()'),
  'function click(t) {' + part('const go = t.closest("[data-fd-goto]")', 'if (t.closest("[data-fd-goals]"))') + '}'
].join('\n');
for (const [today, tomorrow] of [['2026-12-16','2026-12-17'], ['2026-12-20','2026-12-21'],
  ['2026-12-31','2027-01-01'], ['2028-02-28','2028-02-29']]) {
  const wk = {dataset:{}, classList:{add(){}}};
  const fd = {day:today, entries:[]};
  const ctx = vm.createContext({fd, nb:{}, n98:{view:'oggi'}, N98_VIEWS:[], fdRomeDay:()=>today,
    n98DayLabel:String, nbE:String, esc:String, fdGoals:()=>null, fdNum:String,
    document:{querySelector:()=>wk}, renderNutrition:()=>{}});
  vm.runInContext(code, ctx, {timeout:1000});
  function tap(day) {
    const tag = ctx.n98Top().split('<button').find(t=>t.includes('data-fd-goto="'+day+'"'));
    assert(tag && !tag.split('>')[0].includes('disabled'), 'Disabled or missing date '+day);
    ctx.click({closest:()=>({dataset:{fdGoto:day}})});
    assert.equal(fd.day,day);
    assert.equal(fd.entries,null);
  }
  tap(tomorrow);
  fd.week = {from:ctx.fdMonday(tomorrow)};
  ctx.week();
  assert.equal(wk.innerHTML.match(/data-fd-goto=/g)?.length,7);
  assert(!wk.innerHTML.includes('disabled'));
  tap(today);
}
console.log('Diary navigation OK: tomorrow, week, year, leap day, return to today');
