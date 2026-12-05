// Stipendio di riferimento: solo accrediti passati, due modi (ordinary / all), mesi mancanti dichiarati.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile, writeFile, mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';

const folder = await mkdtemp(join(tmpdir(), 'lifeos-salary-mode-'));
const source = await readFile(process.env.LIFEOS_WORKER || 'web/worker.mjs', 'utf8');
await writeFile(join(folder, 'worker.mjs'), source + '\nexport {computeFinance};');
const { computeFinance } = await import(pathToFileURL(join(folder, 'worker.mjs')));
test.after(() => rm(folder, { recursive: true, force: true }));

const col = (s) => s.charCodeAt(0) - 64;
function sheet(name, movements) {
  const size = { Budget: [24, 15], Patrimonio: [10, 8], Straordinarie: [500, 11], Cedolini: [500, 14], 'Riconciliazione stipendi': [99, 8], 'Storico ricorrenti': [199, 5], 'Saldi operativi': [1, 4], 'Storico patrimonio': [499, 4] }[name];
  const zeros = (r, c) => Array.from({ length: r }, () => Array(c).fill(0));
  return {
    getLastRow: () => (movements ? movements.length + 1 : 1),
    getRange(a, b, c, d) {
      if (typeof a === 'number') return { getValues: () => (movements ? movements : zeros(c, d)) };
      const m = /^([A-Z])(\d+):([A-Z])(\d+)$/.exec(a);
      const rows = Number(m[4]) - Number(m[2]) + 1, cols = col(m[3]) - col(m[1]) + 1;
      return { getValues: () => (name === 'Stime utenze' || name === 'Estratto TR verificato' ? [[null]] : zeros(rows, cols)) };
    },
  };
}
const credit = (month, amount, day = '10') => [0, new Date(`${month}-${day}T12:00:00Z`), 'Stipendio Var4You', amount, 'Trade Republic', 'Stipendio', 'Entrata', 'Eseguito', 0, 0, 0, '', '', 0, 0, 0, 0, 0, 0, 0, 0, 0, 0];
function run(credits, mode, month = 12) {
  const rows = credits.map(([m, a]) => credit(m, a));
  const book = { getSheetByName: (n) => sheet(n, n === 'Movimenti' ? rows : null) };
  const budget = book.getSheetByName('Budget');
  const out = computeFinance(book, 2026, month, { allocations: [], links: [], budgetPolicies: [], condominiumSettings: { base: 0, changes: [] }, salaryMode: mode });
  return out.summary;
}
const ordinary = ['2025-12', '2026-01', '2026-02', '2026-03', '2026-04', '2026-05', '2026-06', '2026-07', '2026-08', '2026-09', '2026-10', '2026-11'];
const full = ordinary.map((m) => [m, m === '2025-12' || m === '2026-06' ? 3000 : 1500]);

test('modo ordinario: 12 mensilità normali, tredicesima e quattordicesima fuori', () => {
  const s = run(full, 'ordinary');
  assert.equal(s.monthlySalary, 1500);
  assert.equal(s.salaryWindow.mode, 'ordinary');
  assert.equal(s.salaryWindow.months, 12);
  assert.deepEqual(s.salaryWindow.missing, []);
  assert.equal(s.salaryWindow.extras.length, 2);
});
test('modo "all": tutto l\'incassato dei 12 mesi diviso 12', () => {
  const s = run(full, 'all');
  assert.equal(s.monthlySalary, (10 * 1500 + 2 * 3000) / 12);
  assert.equal(s.salaryWindow.extrasExcluded, false);
});
test('mesi mancanti: media sui mesi presenti, niente valore del foglio', () => {
  const s = run(full.slice(6), 'ordinary');
  assert.equal(s.salaryWindow.months, 6);
  assert.equal(s.salaryWindow.missing.length, 6);
  assert.equal(s.monthlySalary, 1500);
});
test('nessun accredito: stipendio zero, non un valore inventato', () => {
  const s = run([], 'ordinary');
  assert.equal(s.monthlySalary, 0);
  assert.equal(s.salaryWindow.months, 0);
});
