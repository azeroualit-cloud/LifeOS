import {test} from 'node:test';
import assert from 'node:assert/strict';
import {trendGroups} from '../features/finance/trend.js';
test('presentation grouping retains category keys, dynamic labels and ungrouped history',()=>{
  const labels=new Map([['benzina','Benzina'],['assicurazione','Assicurazione'],['vecchio','Vecchio'],['altro','Altro']]);
  const result=trendGroups(labels,[['Auto e trasporti',['Benzina','Assicurazione']],['Casa',['Benzina',null]],['Auto e trasporti',['Benzina']]]);
  assert.deepEqual(result,[{id:'group:auto e trasporti',label:'Auto e trasporti',keys:['benzina','assicurazione']},{id:'history',label:'Storico non classificato',keys:['vecchio','altro']}]);
  const renamed=trendGroups(labels,[['Mobilita',['Benzina','Assicurazione']]]);
  assert.equal(renamed[0].label,'Mobilita');
  assert.deepEqual(renamed[0].keys,result[0].keys);
  assert.equal(labels.get('benzina'),'Benzina');
});
