// Prova del motore avvisi lato Worker (server-alerts-api.js): node --test web/tests/server-alerts.test.mjs
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
const dir = path.dirname(fileURLToPath(import.meta.url));
const src = fs.readFileSync(path.join(dir, "..", "server-alerts-api.js"), "utf8");
const tmp = path.join(dir, ".server-alerts.tmp.mjs");
fs.writeFileSync(tmp, src + "\nexport { SA_REF, saPlan, saMicroState, saRomeInstant, runServerAlerts };\n");
const m = await import(pathToFileURL(tmp).href + "?" + Date.now());
fs.unlinkSync(tmp);

const NOW = new Date("2026-12-05T17:00:00Z"); // 18:00 a Roma, 5 dicembre
const day = (n) => { const t = new Date("2026-12-05T12:00:00Z"); t.setUTCDate(t.getUTCDate() + n); return t.toISOString().slice(0, 10); };
const meal = (d, values) => ({ day: d, app: JSON.stringify({ nutrientValues: values }) });
const lowDay = (d) => [meal(d, { calcium: 100, iron: 2, vitaminD: 1 }), meal(d, { calcium: 50, iron: 1 })];
const rule = (extra = {}) => ({ id: "r1", name: "Micro bassi", type: "micronutrientBelow", enabled: true, time: "20:00", days: [], params: { nutrient: "any", percent: 50, days: 5 }, ...extra });

test("riferimenti uguali a quelli del sito", () => {
  const html = fs.readFileSync(path.join(dir, "..", "app.html"), "utf8");
  const block = html.match(/const FD_MICRO_REF = (\{[^}]*\});/)[1];
  const site = Function("return " + block)();
  for (const [k, v] of Object.entries(m.SA_REF)) assert.equal(site[k], v, k);
});
test("cinque giorni bassi: un messaggio alle 20:00 di oggi (ora di Roma)", () => {
  const rows = [1, 2, 3, 4, 5].flatMap((n) => lowDay(day(-n)));
  const out = m.saPlan({ rules: [rule()] }, rows, {}, NOW);
  assert.equal(out.length, 1);
  assert.equal(out[0].at, "2026-12-05T19:00:00.000Z");
  assert.match(out[0].body, /Calcio|Ferro|Vit\. D/);
  assert.equal(out[0].id, "srv-r1-2026-12-05");
});
test("ora passata: il messaggio va a domani", () => {
  const rows = [1, 2, 3, 4, 5].flatMap((n) => lowDay(day(-n)));
  const out = m.saPlan({ rules: [rule({ time: "09:00" })] }, rows, {}, NOW);
  assert.equal(out[0].at, "2026-12-06T08:00:00.000Z");
});
test("un giorno sopra soglia: nessun messaggio", () => {
  const rows = [1, 2, 3, 4, 5].flatMap((n) => n === 3 ? [meal(day(-n), { calcium: 900, iron: 9, vitaminD: 14 })] : lowDay(day(-n)));
  assert.equal(m.saPlan({ rules: [rule()] }, rows, {}, NOW).length, 0);
});
test("giorni senza diario non contano come bassi", () => {
  const rows = [1, 2, 4, 5].flatMap((n) => lowDay(day(-n)));
  assert.equal(m.saPlan({ rules: [rule()] }, rows, {}, NOW).length, 0); // solo 4 giorni con diario su 5 richiesti nella finestra
  assert.equal(m.saPlan({ rules: [rule({ params: { nutrient: "any", percent: 50, days: 4 } })] }, rows, {}, NOW).length, 1);
});
test("pochi dati micro: nessun falso allarme", () => {
  const rows = [1, 2, 3, 4, 5].flatMap((n) => [meal(day(-n), { calcium: 100 }), meal(day(-n), {}), meal(day(-n), {}), meal(day(-n), {})]);
  assert.equal(m.saPlan({ rules: [rule()] }, rows, {}, NOW).length, 0);
});
test("nutriente specifico, obiettivo personale, oggi escluso", () => {
  const rows = [1, 2, 3, 4, 5].flatMap((n) => lowDay(day(-n))).concat(lowDay(day(0)));
  const r = rule({ params: { nutrient: "iron", percent: 50, days: 5 } });
  assert.equal(m.saPlan({ rules: [r] }, rows, {}, NOW).length, 1);
  assert.equal(m.saPlan({ rules: [r] }, rows, { iron: 3 }, NOW).length, 0); // 3 mg/giorno: 2 mg = 67%
  const other = rule({ params: { nutrient: "zinc", percent: 50, days: 5 } });
  assert.equal(m.saPlan({ rules: [other] }, rows, {}, NOW).length, 0); // zinco mai registrato: ignoto, non zero
});
test("silenzio, giorni della settimana, regola spenta, tipo sconosciuto", () => {
  const rows = [1, 2, 3, 4, 5].flatMap((n) => lowDay(day(-n)));
  assert.equal(m.saPlan({ rules: [rule({ time: "23:00" })], quiet: { from: "22:00", to: "07:00" } }, rows, {}, NOW).length, 0);
  assert.equal(m.saPlan({ rules: [rule({ days: [1] })] }, rows, {}, NOW).length, 0); // 5/12/2026 è sabato
  assert.equal(m.saPlan({ rules: [rule({ days: [6] })] }, rows, {}, NOW).length, 1);
  assert.equal(m.saPlan({ rules: [rule({ enabled: false }), { id: "x", type: "nuovoTipo", enabled: true }] }, rows, {}, NOW).length, 0);
});
test("ora legale: 20:00 di luglio = 18:00 UTC", () => {
  assert.equal(m.saRomeInstant("2026-07-10", "20:00").toISOString(), "2026-07-10T18:00:00.000Z");
});

function fakeDb(alertsDoc, diary, goals) {
  const state = { alerts: { doc: JSON.stringify(alertsDoc), modified: 1000 }, writes: 0 };
  return { state, DB: { prepare(sql) {
    let args = [];
    const q = { bind(...a) { args = a; return q; },
      async first() { if (/key = 'alerts'/.test(sql)) return { ...state.alerts }; if (/nutrition-goals/.test(sql)) return goals ? { doc: JSON.stringify({ micro: goals }) } : null; return null; },
      async all() { return { results: diary.filter((r) => r.day >= args[0] && r.day < args[1]) }; },
      async run() { if (/UPDATE web_settings/.test(sql)) { if (state.alerts.modified !== args[2]) return { meta: { changes: 0 } }; state.alerts = { doc: args[0], modified: args[1] }; state.writes++; return { meta: { changes: 1 } }; } return { meta: { changes: 0 } }; } };
    return q;
  } } };
}
test("cron: scrive l'inbox una volta, poi non riscrive; conserva il resto del documento", async () => {
  const diary = [1, 2, 3, 4, 5].flatMap((n) => lowDay(day(-n)));
  const env = fakeDb({ rules: [rule()], finance: { a: 1 }, quiet: { from: "22:00", to: "07:00" } }, diary);
  const a = await m.runServerAlerts(env, NOW);
  assert.equal(a.written, true);
  const doc = JSON.parse(env.state.alerts.doc);
  assert.equal(doc.inbox.items.length, 1);
  assert.deepEqual(doc.finance, { a: 1 });
  assert.ok(env.state.alerts.modified > 1000);
  const b = await m.runServerAlerts(env, NOW);
  assert.equal(b.written, false);
  assert.equal(env.state.writes, 1);
});
test("cron: se la regola sparisce, l'inbox si svuota; senza regole non scrive", async () => {
  const env = fakeDb({ rules: [], inbox: { generated: "x", items: [{ id: "srv-r1-1" }] } }, []);
  assert.equal((await m.runServerAlerts(env, NOW)).written, true);
  assert.deepEqual(JSON.parse(env.state.alerts.doc).inbox.items, []);
  const none = fakeDb({ rules: [] }, []);
  assert.equal((await m.runServerAlerts(none, NOW)).written, false);
});
test("cron: modifica concorrente (modified cambiato) = nessuna sovrascrittura", async () => {
  const diary = [1, 2, 3, 4, 5].flatMap((n) => lowDay(day(-n)));
  const env = fakeDb({ rules: [rule()] }, diary);
  const orig = env.DB.prepare;
  env.DB.prepare = (sql) => { const q = orig(sql); if (/UPDATE/.test(sql)) { env.state.alerts.modified = 5000; } return q; };
  const r = await m.runServerAlerts(env, NOW);
  assert.equal(r.written, false); assert.equal(r.conflict, true);
});
