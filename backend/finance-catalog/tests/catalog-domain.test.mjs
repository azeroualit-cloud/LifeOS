import { test } from 'node:test';
import assert from 'node:assert/strict';
import { validateCatalog, renameCategory, moveCategory, archiveCategory, suggestCategory, historicalCategory } from '../domain/catalog.mjs';

const seed = () => ({ version: 1, groups: [{id:'transport',name:'Trasporti'}, {id:'home',name:'Casa'}], categories: [
  {id:'fuel', name:'Benzina',groupId:'transport',aliases:[], legacyKeys:['Benzina']},
  {id:'service', name:'Manutenzione',groupId:'transport',aliases:[],legacyKeys:['Manutenzione']}
] });
const historical = { category:'Benzina', amount:35, date:'2026-10-12' };

test('rename preserves ID, explicit future alias and exact historical ledger projection', () => {
  const original = seed();
  const renamed = renameCategory(original,'fuel','Carburante',{aliasPreviousName:true});
  assert.deepEqual(suggestCategory(renamed,' benzina '), {id:'fuel',name:'Carburante',groupId:'transport'});
  assert.deepEqual(suggestCategory(renamed,'CARBURANTE'), {id:'fuel',name:'Carburante',groupId:'transport'});
  assert.equal(historicalCategory(historical), 'Benzina');
  assert.equal(historicalCategory({category:'Carburante'}), 'Carburante');
  assert.equal(historicalCategory({category:'Sconosciuta'}), 'Sconosciuta');
  assert.deepEqual(original,seed());
});
test('rename without explicit alias does not reinterpret prior text', () => {
  const renamed = renameCategory(seed(),'fuel','Carburante');
  assert.equal(suggestCategory(renamed,'Benzina'),null);
  assert.deepEqual(renamed.categories[0].legacyKeys,['Benzina']);
});
test('move keeps stable identity; invalid group rejects without mutating input', () => {
  const original = seed();
  const moved = moveCategory(original,'fuel','home');
  assert.deepEqual(suggestCategory(moved,'Benzina'),{id:'fuel',name:'Benzina',groupId:'home'});
  assert.throws(()=>moveCategory(original,'fuel','unknown'));
  assert.deepEqual(original,seed());
});
test('aliases cannot collide across categories even with Unicode/case normalization', () => {
  const catalog=seed(); catalog.categories[0].aliases=['MANUTENZIONE'];
  assert.throws(()=>validateCatalog(catalog),/ambiguous/i);
  const unicode=seed(); unicode.categories[0].aliases=['Cafe\u0301']; unicode.categories[1].aliases=['Caf\u00e9'];
  assert.throws(()=>validateCatalog(unicode),/ambiguous/i);
  assert.throws(()=>renameCategory(seed(),'fuel',' manutenzione '),/ambiguous/i);
});
test('duplicate historical keys and duplicate stable IDs block migration, not legacy reports', () => {
  const duplicate=seed(); duplicate.categories[1].legacyKeys=['Benzina'];
  assert.throws(()=>validateCatalog(duplicate),/legacy/i);
  duplicate.categories[1].legacyKeys=['Manutenzione']; duplicate.categories[1].id='fuel';
  assert.throws(()=>validateCatalog(duplicate),/id/i);
  assert.equal(historicalCategory(historical),'Benzina');
});
test('archive can direct explicit future suggestions but never historical display; no archive chains', () => {
  const archived=archiveCategory(seed(),'fuel','service');
  assert.deepEqual(suggestCategory(archived,'Benzina'),{id:'service',name:'Manutenzione',groupId:'transport'});
  assert.equal(historicalCategory(historical),'Benzina');
  assert.throws(()=>archiveCategory(archived,'service'),/redirect/i);
  const without=archiveCategory(seed(),'fuel');
  assert.equal(suggestCategory(without,'Benzina'),null);
  assert.throws(()=>archiveCategory(seed(),'fuel','fuel'),/redirect/i);
  assert.throws(()=>archiveCategory(without,'service','fuel'),/redirect/i);
});
test('old names reserved by archived categories cannot be reused as competing aliases', () => {
  const archived=archiveCategory(seed(),'fuel');
  assert.throws(()=>renameCategory(archived,'service','Benzina'),/ambiguous/i);
});
test('unknown and absent records remain unknown, no category or totals fabricated', () => {
  assert.equal(suggestCategory(seed(),'Boh'),null);
  assert.equal(historicalCategory({category:'  Vecchia Categoria  '}),'  Vecchia Categoria  ');
  assert.equal(historicalCategory({}),undefined);
});

test('prototype operations preserve unrecognized metadata', () => {
  const catalog=seed(); catalog.categories[0].custom={keep:true}; catalog.extra={future:true};
  const changed=moveCategory(renameCategory(catalog,'fuel','Carburante'),'fuel','home');
  assert.deepEqual(changed.categories[0].custom,{keep:true});
  assert.deepEqual(changed.extra,{future:true});
});
