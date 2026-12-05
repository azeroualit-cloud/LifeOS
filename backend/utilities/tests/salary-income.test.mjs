// Entrate per mese: gli stipendi senza cedolino contano una volta sola, nel mese di competenza. Richiede LIFEOS_WORKER = file di rilascio.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile, writeFile, mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';

const folder = await mkdtemp(join(tmpdir(), 'lifeos-salary-income-'));
const source = await readFile(process.env.LIFEOS_WORKER, 'utf8');
await writeFile(join(folder, 'worker.mjs'), source + '\nexport {computeFinance};');
const { computeFinance } = await import(pathToFileURL(join(folder, 'worker.mjs')));
test.after(() => rm(folder, { recursive: true, force: true }));

const col = (s) => s.charCodeAt(0) - 64;
function sheet(name, movements, payslips) {
  const size = { Budget: [24, 15], Patrimonio: [10, 8], Straordinarie: [500, 11], Cedolini: [500, 14], 'Riconciliazione stipendi': [99, 8], 'Storico ricorrenti': [199, 5], 'Saldi operativi': [1, 4], 'Storico patrimonio': [199, 3] };
  const zeros = (r, c) => Array.from({ length: r }, () => Array(c).fill(0));
  const fill = (rows, cols) => {
    if (name === 'Stime utenze' || name === 'Estratto TR verificato') return [[null]];
    const z = zeros(rows, cols);
    if (name === 'Cedolini') payslips.forEach((p, i) => { z[i] = Array(cols).fill(0); z[i][0] = p[0]; z[i][1] = p[1]; });
    return z;
  };
  return {
    getLastRow: () => (movements ? movements.length + 1 : 1),
    getRange(a, b, c, d) {
      if (typeof a === 'number') return { getValues: () => (movements ? movements : fill(c, d)) };
      const m = /^([A-Z])(\d+):([A-Z])(\d+)$/.exec(a);
      const rows = m ? Number(m[4]) - Number(m[2]) + 1 : (size[name]?.[0] ?? 1), cols = m ? col(m[3]) - col(m[1]) + 1 : 1;
      return { getValues: () => fill(rows, cols) };
    },
  };
}
const credit = ([day, amount]) => [0, new Date(`${day}T12:00:00Z`), 'Stipendio', amount, 'Trade Republic', 'Stipendio', 'Entrata', 'Eseguito', 0, 0, 0, '', '', 0, 0, 0, 0, 0, 0, 0, 0, 0, 0];
function series(credits, payslips) {
  const rows = credits.map(credit);
  const book = { getSheetByName: (n) => sheet(n, n === 'Movimenti' ? rows : null, payslips) };
  const out = computeFinance(book, 2026, 12, { allocations: [], links: [], budgetPolicies: [], condominiumSettings: { base: 0, changes: [] } });
  return { by: Object.fromEntries(out.lifetime.series.map((m) => [m.month, m.income])), total: out.lifetime.sources.find((x) => x.name === 'Stipendio')?.amount };
}
const payslips = [['ago 26', 1900]];

test('accrediti nei primi 10 giorni: contano nel mese precedente, senza doppioni', () => {
  const { by, total } = series([['2026-09-10', 1900], ['2026-10-10', 1710], ['2026-11-10', 1720]], payslips);
  assert.equal(by['2026-08'], 1900);
  assert.equal(by['2026-09'], 1710);
  assert.equal(by['2026-10'], 1720);
  assert.equal(by['2026-11'] || 0, 0);
  assert.equal(total, 1900 + 1710 + 1720);
});
test('accrediti a fine mese: contano nello stesso mese', () => {
  const { by, total } = series([['2026-08-27', 1900], ['2026-09-27', 1710], ['2026-10-27', 1720], ['2026-11-27', 1730]], payslips);
  assert.deepEqual([by['2026-08'], by['2026-09'], by['2026-10'], by['2026-11']], [1900, 1710, 1720, 1730]);
  assert.equal(total, 1900 + 1710 + 1720 + 1730);
});
test('accrediti il 9, 10 o 11: sempre il mese precedente; un accredito del 22 resta nel suo mese', () => {
  const { by, total } = series([['2026-09-11', 1900], ['2026-10-09', 1605], ['2026-11-11', 1719], ['2026-11-22', 500]], payslips);
  assert.equal(by['2026-09'], 1605);
  assert.equal(by['2026-10'], 1719);
  assert.equal(by['2026-11'], 500);
  assert.equal(total, 1900 + 1605 + 1719 + 500);
});
