import { DatabaseSync } from 'node:sqlite';
import { resetBloomFoodsForTests } from '../bloomfoods.mjs';

export function env() {
  resetBloomFoodsForTests();
  const sqlite = new DatabaseSync(':memory:');
  const stmt = (sql) => { let p = []; return {
    bind(...v) { p = v; return this; },
    async first() { return sqlite.prepare(sql).get(...p) ?? null; },
    async all() { return { results: sqlite.prepare(sql).all(...p) }; },
    async run() {
      const query = sqlite.prepare(sql);
      return query.columns().length ? {results:query.all(...p)} : query.run(...p);
    },
  }; };
  return { sqlite, DB: { prepare: stmt, async batch(list) { sqlite.exec('BEGIN'); try { const r = []; for (const s of list) r.push(await s.run()); sqlite.exec('COMMIT'); return r; } catch (e) { sqlite.exec('ROLLBACK'); throw e; } } } };
}
