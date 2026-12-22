import {test} from 'node:test';import assert from 'node:assert/strict';
import {evaluateDraft, variables, parseNumber} from '../features/alerts/rule-draft.js';
const expense=(sample,threshold='150',period='month')=>({variable:'expense',category:'Benzina',period,comparison:'gt',threshold,sample});
const micro=(sample,threshold='50')=>({variable:'magnesium',period:'day',comparison:'lt',threshold,sample});
const evaluate=(operator,...conditions)=>evaluateDraft({operator,conditions}).result;
test('IF with AND and OR distinguish missing from explicit zero and honor strict bounds',()=>{
 assert.equal(evaluate('all',expense('151'),micro('49')),'match');assert.equal(evaluate('all',expense('150'),micro('49')),'no-match');assert.equal(evaluate('all',expense('151'),micro('')),'unknown');assert.equal(evaluate('all',expense('150'),micro('')),'no-match');assert.equal(evaluate('any',expense('151'),micro('')),'match');assert.equal(evaluate('any',expense('150'),micro('')),'unknown');assert.equal(evaluate('all',micro('0')),'match');assert.equal(evaluate('all',micro('')),'unknown');assert.equal(evaluate('all',expense('150.001')),'invalid');assert.equal(evaluate('all',expense('150,01')),'match');
});
test('unsupported rolling hours, category/period mismatch and malformed/unsafe inputs refused',()=>{
 assert.equal(evaluate('all',expense('200','150','hours')),'invalid');assert.equal(evaluate('all',{...expense('200'),category:''}),'invalid');assert.equal(evaluate('all',{...micro('20'),period:'month'}),'invalid');assert.equal(evaluate('all',expense('Infinity')),'invalid');assert.equal(evaluate('all',expense('1e3')),'invalid');assert.equal(evaluate('all',expense('-10')),'invalid');assert.equal(evaluate('all',expense('200','foo')),'invalid');assert.equal(evaluate('all',expense('200','150','closed-month')),'match');assert.equal(evaluate('evil',expense('200')),'invalid');assert.equal(evaluate('all',...Array(5).fill(expense('200'))),'invalid');assert.equal(evaluate('all'),'invalid');
});
test('known typed units and signed budget sample, but explicit period required',()=>{
 const budget={variable:'budget',period:'month',comparison:'lt',threshold:'0',sample:'-0,01'};assert.equal(evaluate('all',budget),'match');assert.equal(evaluate('all',{...budget,sample:'0'}),'no-match');assert.equal(variables.expense.unit,'€');assert.equal(variables.magnesium.unit,'%');assert.equal(parseNumber('0','expense'),0);assert.equal(parseNumber('','expense'),null);
});
