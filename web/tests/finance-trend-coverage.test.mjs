import {test} from 'node:test';
import assert from 'node:assert/strict';
import {trendModel} from '../features/finance/trend.js';
const prev=(month,n=1)=>new Date(Date.UTC(+month.slice(0,4),+month.slice(5,7)-1-n,1)).toISOString().slice(0,7);
const row=(month,...pairs)=>({month,categories:pairs.map(([name,amount])=>({name,amount}))});
const model=rows=>trendModel(rows,'2026-07','2026-07',['Benzina','Affitto'],prev);
test('explicit category zeros are observations; malformed/blank/absent values are not',()=>{
  const m=model([
    row('2026-06',['Benzina',220],['Affitto',450]),
    row('2026-05',['Benzina',null],['Affitto',450]),
    row('2026-04',['Benzina',''],['Affitto',450]),
    row('2026-03',['Benzina',0]),
  ]);
  assert.equal(m.comparisons.has('benzina'),false);
  assert.equal(m.history.get('2026-05').has('benzina'),false);
  assert.equal(m.history.get('2026-04').has('benzina'),false);
  assert.equal(m.history.get('2026-03').get('benzina'),0);
  assert.equal(m.comparisons.get('affitto').months,2);
});
test('two contiguous known observations support a relevant recorded-spend trend',()=>{
  const m=model([row('2026-06',['Benzina',300]),row('2026-05',['Benzina',200]),row('2026-04',['Benzina',200]),row('2026-03',['Affitto',450])]);
  assert.deepEqual(m.focused,[{name:'benzina',actual:30000,avg:20000,months:2,delta:10000}]);
});
