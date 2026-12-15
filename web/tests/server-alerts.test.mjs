// Prova del motore avvisi lato Worker (server-alerts-api.js): node --test web/tests/server-alerts.test.mjs
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
const dir = path.dirname(fileURLToPath(import.meta.url));
const src = fs.readFileSync(path.join(dir, "..", "server-alerts-api.js"), "utf8");
const tmp = path.join(dir, ".server-alerts.tmp.mjs");
fs.writeFileSync(tmp, src + "\nexport { SA_REF, saPlan, saMicroState, saRomeInstant, runServerAlerts, saMigrate, saSystem, saSystemItem };\n");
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
  // ALERTS-UNIFIED: il secondo giro senza cambi non riscrive
  assert.equal((await m.runServerAlerts(env, NOW)).written, false);
});
test("cron: modifica concorrente (modified cambiato) = nessuna sovrascrittura", async () => {
  const diary = [1, 2, 3, 4, 5].flatMap((n) => lowDay(day(-n)));
  const env = fakeDb({ rules: [rule()] }, diary);
  const orig = env.DB.prepare;
  env.DB.prepare = (sql) => { const q = orig(sql); if (/UPDATE/.test(sql)) { env.state.alerts.modified = 5000; } return q; };
  const r = await m.runServerAlerts(env, NOW);
  assert.equal(r.written, false); assert.equal(r.conflict, true);
});

/* ALERTS-UNIFIED-2026-12-14 */
test("migrazione v2: Finanza e preghiere diventano regole normali, riepilogo diventa finestra", () => {
  const v1 = { rules: [rule(), { id: "w", type: "weeklySummary", enabled: true }], finance: { rhythmOn: false, rhythmThreshold: 15, recurringOn: true, recurringPercent: 30, recurringEuro: 20, weeklyOn: false, frequency: 2 },
    prayer: { enabled: true, before: 5, delivery: "quiet", prayers: { fajr: true, sunrise: false, dhuhr: false, asr: true, maghrib: true, isha: true } } };
  const v2 = m.saMigrate(v1);
  assert.equal(v2.version, 2);
  const by = Object.fromEntries(v2.rules.map((r) => [r.id, r]));
  assert.equal(by["fin-rhythm"].type, "paceAbove"); assert.equal(by["fin-rhythm"].enabled, false); assert.equal(by["fin-rhythm"].params.percent, 15); assert.equal(by["fin-rhythm"].params.frequency, 2);
  assert.deepEqual(by["fin-recurring"].params, { percent: 30, euro: 20, frequency: 2 });
  assert.deepEqual(by.prayer.params, { before: 5, prayers: ["fajr", "asr", "maghrib", "isha"] }); assert.equal(by.prayer.delivery, "quiet"); assert.equal(by.prayer.enabled, true);
  assert.equal(by.system.type, "systemHealth");
  assert.ok(!by.w, "il riepilogo non è più una regola");
  assert.equal(v2.weekly.enabled, true, "una regola weeklySummary accesa tiene la finestra accesa");
  assert.ok(by.r1, "le regole dell'utente restano");
  assert.deepEqual(m.saMigrate(v2), v2, "idempotente");
  assert.deepEqual(v1.finance.rhythmThreshold, 15, "non tocca l'originale");
});
test("migrazione v2 su documento vuoto: valori di partenza, riepilogo acceso", () => {
  const v2 = m.saMigrate({});
  assert.deepEqual(v2.rules.map((r) => r.id), ["fin-rhythm", "fin-recurring", "prayer", "system"]);
  assert.equal(v2.rules[2].enabled, false); assert.equal(v2.weekly.enabled, true);
});
test("controlli del sistema: avvisano solo al cambio di stato, una notifica sola", () => {
  const doc = m.saMigrate({ quiet: { from: "22:00", to: "07:00" } });
  const t0 = NOW, old = NOW.getTime() - 5 * 864e5;
  const s1 = m.saSystem(null, { healthReceived: NOW.getTime() - 3600e3 }, t0);
  assert.equal(s1.bad, ""); assert.equal(m.saSystemItem(doc, s1, t0), null);
  const s2 = m.saSystem(s1, { healthReceived: old }, new Date(t0.getTime() + 3600e3));
  assert.equal(s2.bad, "health"); assert.notEqual(s2.changedAt, s1.changedAt);
  const it = m.saSystemItem(doc, s2, new Date(t0.getTime() + 3600e3));
  assert.match(it.title, /Salute dall'iPhone: 5 giorni fa/); assert.equal(it.delivery, "quiet");
  const s3 = m.saSystem(s2, { healthReceived: old }, new Date(t0.getTime() + 4 * 3600e3));
  assert.equal(s3.changedAt, s2.changedAt, "stesso problema: nessun nuovo cambio");
  assert.equal(m.saSystemItem(doc, s3, new Date(t0.getTime() + 4 * 3600e3)), null, "nessuna ripetizione");
  const off = { ...doc, rules: doc.rules.map((r) => r.type === "systemHealth" ? { ...r, enabled: false } : r) };
  assert.equal(m.saSystemItem(off, s2, new Date(t0.getTime() + 3600e3)), null, "regola spenta = niente notifica");
});
test("controlli del sistema: di notte la notifica va alla fine del silenzio", () => {
  const doc = m.saMigrate({ quiet: { from: "22:00", to: "07:00" } });
  const night = new Date("2026-12-05T22:30:00Z"); // 23:30 a Roma
  const s = m.saSystem({ bad: "" }, { alertsError: "boom" }, night);
  assert.equal(m.saSystemItem(doc, s, night).at, "2026-12-06T06:00:00.000Z");
});
