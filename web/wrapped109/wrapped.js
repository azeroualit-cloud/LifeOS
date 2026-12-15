/* WRAPPED-109: «Il tuo anno» e «La tua settimana» a storie (Nas 14/12: anno approvato, settimana generativa).
   Strato autonomo: legge solo metodi già esposti dal Worker (listHealthDays, listFoodDiaryDays, getFinanceData,
   getLifeData, getBloom), non scrive nulla. API: window.loWrapped(anno?), window.loWeekly(open = true, lunedì?).
   La settimana la apre il thread Avvisi il lunedì (interruttore in Avvisi); qui ci sono anche i tasti in Statistiche. */
(() => {
  const PAL = ["#338ced", "#e76624", "#00a888", "#d28e05", "#e24d8b", "#9887ef", "#0aac23", "#eb6263"];
  const SHIFT = { morning: "#639bcf", afternoon: "#6caf7a", night: "#adb2bc", rest: "#df986d", holiday: "#dec34e", off: "#df986d" };
  const SHIFT_NAME = { morning: "mattina", afternoon: "pomeriggio", night: "notte", rest: "riposo", off: "riposo", holiday: "ferie" };
  const WORK = new Set(["morning", "afternoon", "night"]);
  const HK = {
    HKQuantityTypeIdentifierStepCount: "steps", HKWorkoutTypeIdentifier: "wo", HKQuantityTypeIdentifierBodyMass: "kg",
    HKQuantityTypeIdentifierDietaryEnergyConsumed: "kcal", HKQuantityTypeIdentifierDietaryProtein: "p",
    HKQuantityTypeIdentifierDietaryCarbohydrates: "c", HKQuantityTypeIdentifierDietaryFatTotal: "f",
  };
  const GD = ["Lun", "Mar", "Mer", "Gio", "Ven", "Sab", "Dom"];
  const GDL = ["lunedì", "martedì", "mercoledì", "giovedì", "venerdì", "sabato", "domenica"];
  const MESI = ["gennaio", "febbraio", "marzo", "aprile", "maggio", "giugno", "luglio", "agosto", "settembre", "ottobre", "novembre", "dicembre"];
  const DARK = "#0b0c0e", YELLOW = "#d28e05";

  const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
  const nf = (v, d = 0) => { const [i, f] = Math.abs(v).toFixed(d).split("."); return (v < 0 ? "−" : "") + i.replace(/\B(?=(\d{3})+(?!\d))/g, ".") + (f ? "," + f : ""); };
  const sum = (a) => a.reduce((n, x) => n + x, 0);
  const iso = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
  const at = (s) => new Date(s + "T12:00:00");
  const add = (s, n) => { const d = at(s); d.setDate(d.getDate() + n); return iso(d); };
  const dow = (s) => (at(s).getDay() + 6) % 7;
  const range = (a, b) => { const out = []; for (let d = a; d <= b; d = add(d, 1)) out.push(d); return out; };
  const dayOf = (t) => { const d = new Date(t); return isNaN(d) ? "" : typeof fdRomeDay === "function" ? fdRomeDay(d) : iso(d); };
  const ease = (x) => 1 - Math.pow(1 - Math.min(1, Math.max(0, x)), 3);
  const rng = (s) => () => { s = (s + 0x6d2b79f5) | 0; let t = Math.imul(s ^ (s >>> 15), 1 | s); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  const hash = (str) => { let h = 2166136261; for (const c of str) h = Math.imul(h ^ c.charCodeAt(0), 16777619); return h >>> 0; };
  const ask = (m, a) => workerRequest(m, a).catch(() => null);
  const still = () => matchMedia("(prefers-reduced-motion: reduce)").matches;

  /* ---------- dati: un giorno = spesa, cibo, movimento, peso, turno ---------- */
  async function load(from, to, withBloom) {
    const months = [...new Set(range(from, to).map((d) => d.slice(0, 7)))];
    const [hk, diary, fin, life, bloom] = await Promise.all([
      ask("listHealthDays", [from, to]), ask("listFoodDiaryDays", [from, to]),
      Promise.all(months.map((m) => ask("getFinanceData", [+m.slice(0, 4), +m.slice(5, 7)]))),
      Promise.all(months.map((m) => ask("getLifeData", [m]))), withBloom ? ask("getBloom", []) : null,
    ]);
    const D = {}, foods = new Map(), cats = new Map();
    for (const d of range(from, to)) D[d] = { spend: 0, kcal: 0, p: 0, c: 0, f: 0, meals: 0, steps: 0, wo: 0, woMin: 0, kg: 0, shift: "", h: {} };
    for (const x of hk?.days || []) {
      const k = HK[x.type], r = D[x.day]; if (!k || !r) continue;
      const v = Number(x.sum) || 0;
      if (k === "steps") r.steps += v;
      else if (k === "wo") { r.wo += Number(x.count) || 0; r.woMin += v; }
      else if (k === "kg") r.kg = v / (Number(x.count) || 1);
      else r.h[k] = (r.h[k] || 0) + v;
    }
    for (const e of diary?.entries || []) {
      const r = D[dayOf(e.at)]; if (!r) continue;
      r.meals++; r.kcal += Number(e.kcal) || 0; r.p += Number(e.protein) || 0; r.c += Number(e.carbs) || 0; r.f += Number(e.fat) || 0;
      const n = String(e.name || "").trim(); if (n) foods.set(n, (foods.get(n) || 0) + 1);
    }
    for (const r of Object.values(D)) if (!r.meals && r.h.kcal > 0) Object.assign(r, { kcal: r.h.kcal, p: r.h.p || 0, c: r.h.c || 0, f: r.h.f || 0 });
    let tx = 0;
    const short = globalThis.lifeOSShortCat || ((x) => x || "Altro");
    for (const m of fin) for (const t of m?.transactions || []) {
      const d = String(t.date || "").slice(0, 10), r = D[d], a = Number(t.amount);
      if (!r || !(a < 0) || t.type === "Entrata" || t.type === "Trasferimento") continue;
      r.spend -= a; tx++;
      const c = short(t.displayCategory || t.category); cats.set(c, (cats.get(c) || 0) - a);
    }
    for (const m of life) for (const s of m?.shifts || []) if (D[s.day]) D[s.day].shift = s.kind;
    return { D, days: Object.keys(D), foods, cats, tx, bloom };
  }

  function places(bloom) {
    const seen = new Map();
    for (const i of bloom?.items || []) {
      if (i.trashedAt || i.archived) continue;
      let p = i.place; if (typeof p === "string") { try { p = JSON.parse(p); } catch (e) { p = null; } }
      const lat = Number(p?.latitude), lon = Number(p?.longitude);
      if (!p || !Number.isFinite(lat) || !Number.isFinite(lon) || Math.abs(lat) > 90 || Math.abs(lon) > 180) continue;
      seen.set(lat.toFixed(4) + "," + lon.toFixed(4), { lat, lon, kind: String(p.kind || "").trim() });
    }
    return [...seen.values()];
  }

  /* ---------- arte generativa (settimana): ogni disegno nasce dai numeri ---------- */
  const others = (g) => PAL.filter((c) => c !== g);
  const ink = (g) => (g === YELLOW ? "#161005" : "#fff");
  function shape(x, k, cx, cy, s, rot, c) {
    x.save(); x.translate(cx, cy); x.rotate(rot); x.fillStyle = c; x.beginPath();
    if (k === 0) x.arc(0, 0, s / 2, 0, 7);
    else if (k === 1) { x.arc(0, s / 2, s / 2, Math.PI, 0); x.closePath(); }
    else if (k === 2) { x.moveTo(-s / 2, s / 2); x.arc(-s / 2, s / 2, s, -Math.PI / 2, 0); x.closePath(); }
    else if (k === 3) x.rect(-s / 2, -s / 2, s, s);
    else { x.moveTo(-s / 2, s / 2); x.lineTo(s / 2, s / 2); x.lineTo(0, -s / 2); x.closePath(); }
    x.fill(); x.restore();
  }
  const ART = {
    cover(x, w, h, t, T, g, W) {
      const r = rng(W.seed), cols = others(g), cw = w / 7, top = Math.max(1, ...W.steps);
      for (let d = 0; d < 7; d++) {
        const n = 2 + Math.round((W.steps[d] / top) * 4 + (W.wo[d] ? 1.5 : 0));
        for (let j = 0; j < n; j++) {
          const p = ease(t * 1.6 - d * 0.08 - j * 0.05), s = cw * (0.7 + r() * 0.5), cy = h - s * 0.45 - j * cw * 0.78;
          shape(x, Math.floor(r() * 5), d * cw + cw / 2, cy + (1 - p) * 80 + Math.sin(T / 900 + d + j) * 3, s * p, Math.floor(r() * 4) * Math.PI / 2, cols[Math.floor(r() * cols.length)]);
        }
      }
    },
    spend(x, w, h, t, T, g, W, mini) {
      const cols = ["#ffffff", ...others(g)], mx = Math.max(1, ...W.spend);
      W.spend.forEach((v, d) => {
        if (!v) return;
        const p = ease(t * 1.4 - d * 0.1), rad = Math.sqrt(v / mx) * w * 0.15 + 5, cx = w * 0.2 + d * w * 0.1, cy = h * 0.22 + (d % 2 ? h * 0.36 : 0) + ((d * 37) % 3) * h * 0.07 + Math.sin(T / 1100 + d) * 4;
        x.globalAlpha = 0.92; x.fillStyle = cols[d % cols.length]; x.beginPath(); x.arc(cx, cy, rad * p, 0, 7); x.fill();
        x.globalAlpha = 1; x.strokeStyle = "#fff"; x.lineWidth = 1.5; x.beginPath(); x.arc(cx, cy, rad * p + 5, 0, 7 * p); x.stroke();
        if (!mini) { x.fillStyle = ink(g); x.font = "600 12px Inter,sans-serif"; x.textAlign = "center"; x.globalAlpha = p; x.fillText(`${GD[d]} ${Math.round(v)} €`, cx, cy + rad * p + 18); x.globalAlpha = 1; }
      });
    },
    food(x, w, h, t, T, g, W) {
      const cx = w / 2, cy = h * 0.55, m = Math.min(w, h), mac = ["#338ced", YELLOW, "#e24d8b"];
      x.lineCap = "round"; x.lineWidth = m * 0.035;
      W.food.forEach((r, d) => {
        const R0 = 24 + d * m * 0.055, p = ease(t * 1.3 - d * 0.08), a0 = -Math.PI / 2 + Math.sin(T / 3000 + d) * 0.05;
        x.strokeStyle = "#ffffff1a"; x.beginPath(); x.arc(cx, cy, R0, 0, 7); x.stroke();
        if (!r.kcal) return;
        const e = r.p * 4 + r.c * 4 + r.f * 9, parts = e > 0 ? [r.p * 4 / e, r.c * 4 / e, r.f * 9 / e] : [1, 0, 0], f = Math.min(1.25, r.kcal / W.goal);
        let a = a0;
        parts.forEach((q, k) => { const len = q * f * Math.PI * 2 * p; if (len > 0.07) { x.strokeStyle = e > 0 ? mac[k] : "#fff"; x.beginPath(); x.arc(cx, cy, R0, a, a + len - 0.06); x.stroke(); } a += len; });
      });
    },
    move(x, w, h, t, T, g, W, mini) {
      const r = rng(W.seed + 3), cols = ["#ffffff", ...others(g)], n = Math.min(260, Math.round(sum(W.steps) / 1400));
      x.lineCap = "round";
      for (let i = 0; i < n; i++) {
        let px = r() * w, py = r() * h * 0.78;
        const L = Math.floor(18 + r() * 30 * ease(t * 1.2 - (i / n) * 0.6));
        x.strokeStyle = cols[Math.floor(r() * cols.length)]; x.globalAlpha = 0.75; x.lineWidth = 1 + r() * 2.2; x.beginPath(); x.moveTo(px, py);
        for (let s = 0; s < L; s++) { const a = Math.sin(px * 0.008 + W.seed) * 2 + Math.cos(py * 0.01 + T / 4000) * 1.4; px += Math.cos(a) * 4; py += Math.sin(a) * 4; x.lineTo(px, py); }
        x.stroke();
      }
      x.globalAlpha = 1; x.fillStyle = "#fff";
      W.wo.forEach((v, d) => { if (!v) return; const p = ease(t * 1.5 - 0.4 - d * 0.07); x.beginPath(); x.arc(w * 0.12 + d * w * 0.127, h * 0.84, (mini ? 3 + v / 30 : 8 + Math.min(v, 120) / 6) * p, 0, 7); x.fill(); });
      if (!mini) { x.fillStyle = ink(g); x.font = "600 11px Inter,sans-serif"; x.textAlign = "center"; GD.forEach((d, i) => x.fillText(d, w * 0.12 + i * w * 0.127, h * 0.93)); }
    },
    weight(x, w, h, t, T, g, W) {
      const kg = W.kg.map((v, i, a) => v || a.find((y) => y) || 0), mn = Math.min(...kg) - 0.4, mx = Math.max(...kg) + 0.4, Y = (v) => h * 0.15 + ((mx - v) / (mx - mn)) * h * 0.5;
      others(g).slice(0, 5).forEach((c, k) => {
        x.fillStyle = c; x.globalAlpha = 0.85; x.beginPath(); x.moveTo(0, h);
        for (let i = 0; i <= 60; i++) {
          const f = (i / 60) * 6, d = Math.floor(f), q = f - d, v = kg[d] + (kg[Math.min(6, d + 1)] - kg[d]) * (q * q * (3 - 2 * q));
          x.lineTo((i / 60) * w, Y(v) + k * h * 0.09 + Math.sin(i / 6 + T / 900 + k) * 4 + (1 - ease(t * 1.4 - k * 0.1)) * h);
        }
        x.lineTo(w, h); x.fill();
      });
      x.globalAlpha = 1;
      const p = ease(t * 1.2), pts = W.kg.map((v, i) => (v ? [w * 0.06 + i * w * 0.147, Y(v) - 14] : null)).filter(Boolean);
      x.strokeStyle = "#fff"; x.lineWidth = 3; x.lineJoin = "round"; x.beginPath(); pts.forEach(([a, b], i) => (i ? x.lineTo(a, b) : x.moveTo(a, b)));
      x.setLineDash([w * 2 * p, w * 2]); x.stroke(); x.setLineDash([]);
      x.fillStyle = "#fff"; pts.forEach(([a, b]) => { x.beginPath(); x.arc(a, b, 4 * p, 0, 7); x.fill(); });
    },
    shifts(x, w, h, t, T, g, W, mini) {
      const cw = w / 7;
      W.shift.forEach((k, d) => {
        const p = ease(t * 1.4 - d * 0.08), y0 = h * 0.08 + (1 - p) * h, c = SHIFT[k] || "#ffffff26";
        x.fillStyle = c; x.fillRect(d * cw + 2, y0, cw - 4, h * 0.84);
        x.save(); x.beginPath(); x.rect(d * cw + 2, y0, cw - 4, h * 0.84); x.clip(); x.fillStyle = "#00000033";
        for (let j = 0; j < 14; j++) {
          const cy = y0 + j * h * 0.07 + ((T / 40 + d * 13) % (h * 0.07));
          if (k === "night") x.fillRect(d * cw, cy, cw, 3);
          else if (k === "rest" || k === "off") { x.beginPath(); x.arc(d * cw + cw / 2, cy, cw * 0.22, 0, 7); x.fill(); }
          else if (k === "morning") { x.beginPath(); x.moveTo(d * cw, cy); x.lineTo(d * cw + cw, cy - cw * 0.5); x.lineTo(d * cw + cw, cy - cw * 0.35); x.lineTo(d * cw, cy + cw * 0.15); x.fill(); }
          else if (k) x.fillRect(d * cw + cw * 0.3, cy, cw * 0.4, cw * 0.4);
        }
        x.restore();
        if (!mini) { x.fillStyle = "#000"; x.font = "700 12px Inter,sans-serif"; x.textAlign = "center"; x.globalAlpha = p; x.fillText(GD[d], d * cw + cw / 2, y0 + 22); x.globalAlpha = 1; }
      });
    },
  };
  let grain;
  function paint(c, slide, t, T) {
    const dpr = Math.min(2, devicePixelRatio || 1), w = c.clientWidth, h = c.clientHeight; if (!w || !h) return;
    if (c.width !== Math.round(w * dpr)) { c.width = Math.round(w * dpr); c.height = Math.round(h * dpr); }
    if (!grain) { grain = document.createElement("canvas"); grain.width = grain.height = 128; const g = grain.getContext("2d"), d = g.createImageData(128, 128); for (let i = 0; i < d.data.length; i += 4) { d.data[i] = d.data[i + 1] = d.data[i + 2] = Math.random() * 255; d.data[i + 3] = 14; } g.putImageData(d, 0, 0); }
    const x = c.getContext("2d"), mini = !!c.dataset.mini, g = mini ? "#151618" : slide.bg;
    x.setTransform(dpr, 0, 0, dpr, 0, 0); x.clearRect(0, 0, w, h);
    ART[c.dataset.art](x, w, h, t, T, g, slide.W, mini);
    x.fillStyle = x.createPattern(grain, "repeat"); x.fillRect(0, 0, w, h);
  }

  /* ---------- lettore a storie ---------- */
  let P = null;
  function play(title, slides) {
    close();
    const el = document.createElement("div");
    el.className = "w9"; el.setAttribute("role", "dialog"); el.setAttribute("aria-label", title);
    el.innerHTML = `<div class="w9-ph"><div class="w9-bars">${slides.map(() => "<i><b></b></i>").join("")}</div>
      <div class="w9-top"><span>${esc(title)}</span><button type="button" data-w9="x" aria-label="Chiudi">✕</button></div>
      ${slides.map((s) => `<section class="w9-s${s.full ? " full" : ""}${s.bg === YELLOW ? " dk" : ""}" style="background:${s.bg}">${s.art ? `<canvas data-art="${s.art}"></canvas>` : ""}${s.html}</section>`).join("")}
      <div class="w9-tap"><b data-w9="prev" aria-label="Indietro"></b><b data-w9="next" aria-label="Avanti"></b></div></div>`;
    document.body.appendChild(el);
    const S = [...el.querySelectorAll(".w9-s")], B = [...el.querySelectorAll(".w9-bars b")], DUR = 6500;
    P = { el, i: 0, t0: 0, held: 0, raf: 0 };
    const go = (n) => {
      n = Math.max(0, Math.min(S.length - 1, n)); S[P.i].classList.remove("on"); P.i = n; void S[n].offsetWidth; S[n].classList.add("on");
      P.t0 = performance.now(); P.held = 0; B.forEach((b, k) => (b.style.width = k < n ? "100%" : "0"));
      for (const e of S[n].querySelectorAll("[data-c]")) count(e, S[n]);
    };
    const count = (e, s) => {
      const to = +e.dataset.c, dec = +(e.dataset.f || 0), pre = e.dataset.p || "", st = performance.now();
      const step = (n) => { const k = still() ? 1 : Math.min(1, (n - st - 250) / 1600); e.textContent = pre + nf(to * ease(k), dec); if (k < 1 && s.classList.contains("on")) requestAnimationFrame(step); };
      requestAnimationFrame(step);
    };
    const tick = (T) => {
      if (!P || P.el !== el) return;
      const el2 = T - P.t0, s = S[P.i];
      if (P.i < S.length - 1 && !P.held) { B[P.i].style.width = Math.min(100, (el2 / DUR) * 100) + "%"; if (el2 >= DUR) go(P.i + 1); } else if (P.i === S.length - 1) B[P.i].style.width = "100%";
      for (const c of s.querySelectorAll("canvas")) paint(c, slides[P.i], still() ? 1 : el2 / 1000, still() ? 0 : T);
      P.raf = requestAnimationFrame(tick);
    };
    el.addEventListener("click", (e) => {
      const a = e.target.closest("[data-w9]")?.dataset.w9;
      if (a === "x" || e.target === el) close(); else if (a === "next") go(P.i + 1); else if (a === "prev") go(P.i - 1); else if (a === "again") go(0);
    });
    el.addEventListener("pointerdown", (e) => { if (e.target.closest(".w9-tap")) P.held = performance.now(); });
    el.addEventListener("pointerup", () => { if (P?.held) { P.t0 += performance.now() - P.held; P.held = 0; } });
    el.addEventListener("keydown", (e) => { if (e.key === "ArrowRight") go(P.i + 1); if (e.key === "ArrowLeft") go(P.i - 1); if (e.key === "Escape") close(); });
    el.tabIndex = -1; el.focus();
    requestAnimationFrame(() => el.classList.add("in"));
    go(0); P.raf = requestAnimationFrame(tick);
  }
  function close() { if (!P) return; cancelAnimationFrame(P.raf); const el = P.el; P = null; el.classList.remove("in"); setTimeout(() => el.remove(), 250); }
  function waiting(title, text) {
    close(); const el = document.createElement("div"); el.className = "w9 in";
    el.innerHTML = `<div class="w9-ph"><div class="w9-top"><span>${esc(title)}</span><button type="button" aria-label="Chiudi">✕</button></div><div class="w9-msg">${esc(text)}</div></div>`;
    el.querySelector("button").onclick = () => el.remove(); document.body.appendChild(el); return el;
  }

  /* ---------- l'anno ---------- */
  const d = (n) => `data-d style="--d:${n}"`;
  const big = (v, unit = "", dec = 0, pre = "") => `<div class="w9-big" ${d(250)}><span data-c="${v}" data-f="${dec}" data-p="${esc(pre)}">${esc(pre)}${nf(v, dec)}</span>${unit ? `<small>${esc(unit)}</small>` : ""}</div>`;
  const yearOf = (today = iso(new Date())) => (+today.slice(5, 7) === 12 ? +today.slice(0, 4) : +today.slice(0, 4) - 1);

  function yearSlides(Y, R) {
    const days = R.days.map((k) => [k, R.D[k]]), out = [], tiles = [];
    const month = (k) => +k.slice(5, 7) - 1;
    out.push({ bg: DARK, html: `<div class="w9-blob" style="width:300px;height:300px;right:-110px;top:60px;background:#338ced55"></div><div class="w9-blob" style="width:220px;height:220px;left:-80px;bottom:60px;background:#e24d8b44"></div><div class="w9-sp"></div><p ${d(200)}>Il tuo anno</p><div class="w9-yr">${String(Y).split("").map((c, i) => `<span style="--i:${i}">${c}</span>`).join("")}</div><h2 ${d(700)}>in numeri.</h2><div class="w9-sp"></div><p class="w9-k" ${d(1000)}>Spese, cibo, corpo, movimento, lavoro e i posti di Bloom.</p>` });
    const spent = sum(days.map(([, r]) => r.spend));
    if (spent > 0) {
      const top = [...R.cats].sort((a, b) => b[1] - a[1]).slice(0, 5), byM = Array(12).fill(0);
      days.forEach(([k, r]) => (byM[month(k)] += r.spend));
      const worst = byM.indexOf(Math.max(...byM));
      out.push({ bg: PAL[0], html: `<div class="w9-blob" style="width:340px;height:340px;right:-140px;top:-80px"></div><h2 ${d(100)}>Quest'anno hai speso</h2>${big(Math.round(spent), "", 0, "€ ")}<p class="w9-k" ${d(400)}>in ${nf(R.tx)} movimenti · il mese più caro: ${MESI[worst]}</p><div class="w9-sp"></div><div class="w9-rows" ${d(600)}>${top.map(([c, v]) => `<div class="w9-row"><span>${esc(c)}</span><span>€ ${nf(v)}</span><i><b style="--w:${((v / top[0][1]) * 100).toFixed(1)}%"></b></i></div>`).join("")}</div>` });
      tiles.push([PAL[0], "Speso", "€ " + nf(Math.round(spent))]);
    }
    const fed = days.filter(([, r]) => r.kcal > 300);
    if (fed.length >= 7) {
      const avg = sum(fed.map(([, r]) => r.kcal)) / fed.length, byM = Array.from({ length: 12 }, () => []);
      fed.forEach(([k, r]) => byM[month(k)].push(r.kcal));
      const mAvg = byM.map((a) => (a.length ? sum(a) / a.length : 0)), lo = Math.min(...mAvg.filter(Boolean)) * 0.8, hi = Math.max(...mAvg);
      const food = [...R.foods].sort((a, b) => b[1] - a[1])[0];
      out.push({ bg: PAL[1], html: `<div class="w9-blob" style="width:300px;height:300px;left:-120px;bottom:-60px;background:#00000022"></div><h2 ${d(100)}>Hai mangiato in media</h2>${big(Math.round(avg), "kcal")}<p class="w9-k" ${d(400)}>su ${fed.length} giorni tracciati</p><div class="w9-sp"></div><div class="w9-cols">${mAvg.map((v, n) => `<i style="--h:${v ? Math.max(4, ((v - lo) / (hi - lo || 1)) * 100).toFixed(0) : 0}%;--n:${n}"></i>`).join("")}</div><div class="w9-ml">${MESI.map((m) => `<span>${m[0].toUpperCase()}</span>`).join("")}</div>${food && food[1] >= 5 ? `<p ${d(1100)} style="margin-top:16px">Il cibo che torna più spesso: <b>${esc(food[0])}</b>, ${food[1]} volte.</p>` : ""}` });
      tiles.push([PAL[1], "Media giornaliera", nf(Math.round(avg)) + " kcal"]);
    }
    const kg = days.filter(([, r]) => r.kg > 0);
    if (kg.length >= 2) {
      const first = kg[0][1].kg, last = kg[kg.length - 1][1].kg, byM = Array.from({ length: 12 }, () => []);
      kg.forEach(([k, r]) => byM[month(k)].push(r.kg));
      const pts = byM.map((a, i) => (a.length ? [i, sum(a) / a.length] : null)).filter(Boolean);
      const mn = Math.min(...pts.map((p) => p[1])) - 0.5, mx = Math.max(...pts.map((p) => p[1])) + 0.5, X = (i) => (i / 11) * 290 + 5, Yy = (v) => ((mx - v) / (mx - mn)) * 140 + 10;
      const path = pts.map(([i, v], n) => `${n ? "L" : "M"}${X(i).toFixed(1)} ${Yy(v).toFixed(1)}`).join(" ");
      let drop = null; for (let n = 1; n < pts.length; n++) { const v = pts[n][1] - pts[n - 1][1]; if (v < 0 && (!drop || v < drop[1])) drop = [pts[n][0], v]; }
      const last1 = pts[pts.length - 1];
      out.push({ bg: PAL[2], html: `<h2 ${d(100)}>Il tuo peso</h2>${big(+(last - first).toFixed(1), "kg", 1)}<p class="w9-k" ${d(400)}>da ${nf(first, 1)} a ${nf(last, 1)} kg</p><div class="w9-sp"></div><svg viewBox="0 0 300 160" preserveAspectRatio="none" style="height:220px"><path class="w9-ar" d="${path} L${X(last1[0])} 160 L${X(pts[0][0])} 160Z"/><path class="w9-ln" d="${path}" pathLength="1000"/></svg>${drop && drop[1] <= -0.3 ? `<p class="w9-k" ${d(900)} style="margin-top:10px">Il calo più netto: ${MESI[drop[0]]}, ${nf(drop[1], 1)} kg</p>` : ""}` });
      tiles.push([PAL[2], "Peso", (last - first <= 0 ? "" : "+") + nf(+(last - first).toFixed(1), 1) + " kg"]);
    }
    const woDays = days.filter(([, r]) => r.wo > 0);
    if (woDays.length) {
      const n = sum(woDays.map(([, r]) => r.wo)), min = sum(woDays.map(([, r]) => r.woMin)), byD = Array(7).fill(0), wk = Array(53).fill(0);
      woDays.forEach(([k, r]) => { byD[dow(k)] += r.wo; wk[Math.min(52, Math.floor((at(k) - at(Y + "-01-01")) / 6048e5))] += r.wo; });
      const lv = (v) => (v >= 4 ? 3 : v >= 3 ? 2 : v ? 1 : 0);
      out.push({ bg: PAL[5], html: `<div class="w9-blob" style="width:260px;height:260px;right:-90px;bottom:140px"></div><h2 ${d(100)}>Ti sei allenato</h2>${big(n, n === 1 ? "volta" : "volte")}<p class="w9-k" ${d(400)}>${nf(min / 60)} ore in tutto · giorno preferito: ${GDL[byD.indexOf(Math.max(...byD))]}</p><div class="w9-sp"></div><div class="w9-wk">${wk.slice(0, 52).map((v, i) => `<i class="l${lv(v)}" style="--n:${i}"></i>`).join("")}</div><p class="w9-k" ${d(1200)} style="margin-top:10px">52 settimane, una per quadrato. Più chiaro, più allenamenti.</p>` });
      tiles.push([PAL[5], "Allenamenti", nf(n)]);
    }
    const st = days.filter(([, r]) => r.steps > 0);
    if (st.length >= 7) {
      const tot = sum(st.map(([, r]) => r.steps)), best = st.reduce((a, b) => (b[1].steps > a[1].steps ? b : a)), byM = Array.from({ length: 12 }, () => []);
      st.forEach(([k, r]) => byM[month(k)].push(r.steps));
      const avgM = byM.map((a) => (a.length ? sum(a) / a.length : null)), have = avgM.filter((v) => v != null), lo = Math.min(...have), hi = Math.max(...have);
      const pts = avgM.map((v, i) => (v == null ? null : [i * 26 + 7, 108 - ((v - lo) / (hi - lo || 1)) * 96])).filter(Boolean);
      const road = pts.map(([x, y], i) => (i ? `C ${(pts[i - 1][0] + 13).toFixed(1)} ${pts[i - 1][1].toFixed(1)}, ${(x - 13).toFixed(1)} ${y.toFixed(1)}, ${x} ${y.toFixed(1)}` : `M${x} ${y.toFixed(1)}`)).join(" ");
      out.push({ bg: YELLOW, html: `<h2 ${d(100)}>Hai camminato</h2>${big(Math.round(tot))}<p ${d(400)}>passi, circa <b>${nf(Math.round((tot * 0.75) / 1000))} km</b>.</p><div style="height:20px"></div><svg viewBox="0 0 300 120" preserveAspectRatio="none" style="flex:1;max-height:320px"><path class="w9-rd" d="${road}"/><path class="w9-rd2" pathLength="1000" d="${road}"/></svg><div class="w9-ml" style="color:#161005">${MESI.map((m) => `<span>${m[0].toUpperCase()}</span>`).join("")}</div><p class="w9-k" ${d(900)}>Il giorno record: ${at(best[0]).getDate()} ${MESI[month(best[0])]}, ${nf(best[1].steps)} passi.</p>` });
      tiles.push([YELLOW, "Passi", tot >= 1e6 ? nf(tot / 1e6, 2) + " mln" : nf(tot)]);
    }
    const sh = days.filter(([, r]) => r.shift), cnt = {};
    sh.forEach(([, r]) => (cnt[r.shift] = (cnt[r.shift] || 0) + 1));
    const worked = sum(Object.entries(cnt).filter(([k]) => WORK.has(k)).map(([, v]) => v));
    if (worked) {
      const kinds = Object.entries(cnt).sort((a, b) => b[1] - a[1]);
      out.push({ bg: PAL[7], html: `<h2 ${d(100)}>Al lavoro</h2>${big(worked, "turni")}<p class="w9-k" ${d(400)}>${kinds.map(([k, v]) => `${v} ${SHIFT_NAME[k] || k}`).join(" · ")}</p><div class="w9-sp"></div><div class="w9-rows" ${d(600)}>${kinds.map(([k, v]) => `<div class="w9-row" style="color:#fff"><span>${esc((SHIFT_NAME[k] || k).replace(/^./, (c) => c.toUpperCase()))}</span><span>${v}</span><i><b style="--w:${((v / kinds[0][1]) * 100).toFixed(1)}%;background:${SHIFT[k] || "#fff"}"></b></i></div>`).join("")}</div>` });
      tiles.push([PAL[7], "Turni", nf(worked)]);
    }
    const pl = places(R.bloom);
    if (pl.length) {
      const la = pl.map((p) => p.lat).sort((a, b) => a - b), lo = pl.map((p) => p.lon).sort((a, b) => a - b), q = (a, f) => a[Math.floor((a.length - 1) * f)];
      const [y0, y1, x0, x1] = [q(la, 0.05), q(la, 0.95), q(lo, 0.05), q(lo, 0.95)], kinds = new Map();
      pl.forEach((p) => p.kind && kinds.set(p.kind, (kinds.get(p.kind) || 0) + 1));
      const pins = pl.filter((p) => p.lat >= y0 && p.lat <= y1 && p.lon >= x0 && p.lon <= x1).slice(0, 120);
      const px = (v, a, b) => (b > a ? 8 + ((v - a) / (b - a)) * 84 : 50);
      out.push({ bg: PAL[4], html: `<h2 ${d(100)}>In Bloom hai</h2>${big(pl.length, pl.length === 1 ? "posto" : "posti")}<p class="w9-k" ${d(400)}>salvati sulla mappa</p><div style="height:16px"></div><div class="w9-pins">${pins.map((p, n) => `<i style="left:${px(p.lon, x0, x1).toFixed(1)}%;top:${(100 - px(p.lat, y0, y1)).toFixed(1)}%;--n:${n}"></i>`).join("")}</div><div style="height:14px"></div><div class="w9-chips" ${d(1200)}>${[...kinds].sort((a, b) => b[1] - a[1]).slice(0, 4).map(([k, v]) => `<span>${esc(k)} ${v}</span>`).join("")}</div>` });
      tiles.push([PAL[4], "Posti in Bloom", nf(pl.length)]);
    }
    out.push({ bg: DARK, html: `<h2 ${d(100)}>Il tuo ${Y}</h2><div class="w9-grid" ${d(300)}>${tiles.slice(0, 8).map(([c, l, v]) => `<div style="background:${c}"${c === YELLOW ? ' class="dk"' : ""}><small>${esc(l)}</small><b>${esc(v)}</b></div>`).join("")}</div><div class="w9-end"><button type="button" data-w9="again">Rivedi</button><button type="button" class="pr" data-w9="x">Chiudi</button></div>` });
    return out;
  }

  async function loWrapped(Y = yearOf()) {
    const today = iso(new Date()), end = `${Y}-12-31` < today ? `${Y}-12-31` : today;
    const w = waiting(`Il tuo ${Y}`, "Metto insieme il tuo anno…");
    const R = await load(`${Y}-01-01`, end, true);
    w.remove();
    play(`LifeOS · Il tuo ${Y}`, yearSlides(Y, R));
  }

  /* ---------- la settimana ---------- */
  const lastMonday = (today = iso(new Date())) => add(today, -dow(today) - 7);
  function weekSlides(mon, R) {
    const wd = range(mon, add(mon, 6)), rows = wd.map((k) => R.D[k]), out = [];
    const prev = R.days.filter((k) => k < mon), prevWeeks = prev.length / 7;
    const W = {
      spend: rows.map((r) => r.spend), steps: rows.map((r) => r.steps), wo: rows.map((r) => r.woMin), kg: rows.map((r) => r.kg),
      food: rows, shift: rows.map((r) => r.shift), goal: 2400,
    };
    W.seed = hash(mon + JSON.stringify([W.spend, W.steps, W.wo, rows.map((r) => Math.round(r.kcal))]));
    const pal = [...PAL].sort((a, b) => hash(a + W.seed) - hash(b + W.seed)), bg = [DARK, pal[0], pal[1], DARK, pal[2], pal[3], DARK];
    const a = at(mon), b = at(add(mon, 6)), label = a.getMonth() === b.getMonth() ? `${a.getDate()} – ${b.getDate()} ${MESI[b.getMonth()]}` : `${a.getDate()} ${MESI[a.getMonth()]} – ${b.getDate()} ${MESI[b.getMonth()]}`;
    const tiles = [];
    out.push({ bg: bg[0], art: "cover", full: 1, W, html: `<p class="w9-k" ${d(150)}>${label}</p><h2 class="w9-h1" ${d(300)}>La tua<br>settimana</h2>` });
    const sp = sum(W.spend);
    if (sp > 0) {
      const mean = prevWeeks >= 1 ? sum(prev.map((k) => R.D[k].spend)) / prevWeeks : 0, diff = mean > 0 ? Math.round(((sp - mean) / mean) * 100) : null;
      out.push({ bg: bg[1], art: "spend", W, html: `<h2 ${d(100)}>Hai speso</h2>${big(Math.round(sp), "", 0, "€ ")}<p class="w9-k" ${d(400)}>${diff == null ? "" : `${diff > 0 ? "+" : diff < 0 ? "−" : ""}${Math.abs(diff)}% sulla tua media · `}giorno più caro: ${GDL[W.spend.indexOf(Math.max(...W.spend))]}</p>` });
      tiles.push(["spend", "Spese", "€ " + nf(Math.round(sp))]);
    }
    const fed = rows.filter((r) => r.kcal > 300);
    if (fed.length) {
      const avg = sum(fed.map((r) => r.kcal)) / fed.length;
      out.push({ bg: bg[2], art: "food", W, html: `<h2 ${d(100)}>Hai mangiato in media</h2>${big(Math.round(avg), "kcal")}<p class="w9-k" ${d(400)}>${fed.length} giorni su 7 · un anello per giorno: proteine, carboidrati, grassi</p>` });
      tiles.push(["food", "Calorie medie", nf(Math.round(avg))]);
    }
    const stp = W.steps.filter((v) => v > 0), woN = sum(rows.map((r) => r.wo)), woM = sum(W.wo);
    if (stp.length || woN) {
      const best = W.steps.indexOf(Math.max(...W.steps));
      out.push({ bg: bg[3], art: "move", W, html: `<h2 ${d(100)}>Ti sei mosso</h2>${stp.length ? big(Math.round(sum(stp) / stp.length), "passi") : big(woN, "allenamenti")}<p class="w9-k" ${d(400)}>${[woN ? `${woN} allenament${woN === 1 ? "o" : "i"}, ${Math.floor(woM / 60)} h ${Math.round(woM % 60)} min` : "", stp.length ? `al giorno, il migliore ${GDL[best]}` : ""].filter(Boolean).join(" · ")}</p>` });
      if (stp.length) tiles.push(["move", "Passi al giorno", nf(Math.round(sum(stp) / stp.length))]);
    }
    const kg = W.kg.filter((v) => v > 0);
    if (kg.length) {
      const dk = kg[kg.length - 1] - kg[0];
      out.push({ bg: bg[4], art: "weight", W, html: `<h2 ${d(100)}>Il tuo peso</h2>${big(+kg[kg.length - 1].toFixed(1), "kg", 1)}<p class="w9-k" ${d(400)}>${kg.length < 2 ? "una pesata" : Math.abs(dk) < 0.05 ? "stabile in settimana" : `${dk > 0 ? "+" : "−"}${nf(Math.abs(dk), 1)} kg in settimana`}</p>` });
      tiles.push(["weight", "Peso", nf(kg[kg.length - 1], 1) + " kg"]);
    }
    if (W.shift.some(Boolean)) {
      const cnt = {}; W.shift.forEach((k) => k && (cnt[k] = (cnt[k] || 0) + 1));
      const worked = W.shift.filter((k) => WORK.has(k)).length;
      out.push({ bg: bg[5], art: "shifts", W, html: `<h2 ${d(100)}>Al lavoro</h2>${big(worked, worked === 1 ? "turno" : "turni")}<p class="w9-k" ${d(400)}>${Object.entries(cnt).map(([k, v]) => `${v} ${SHIFT_NAME[k] || k}`).join(" · ")}</p>` });
      tiles.push(["shifts", "Turni", nf(worked)]);
    }
    if (woN) tiles.push(["cover", "Allenamenti", nf(woN)]);
    if (out.length === 1) out.push({ bg: bg[1], art: "cover", full: 1, W, html: `<h2 ${d(100)}>Settimana tranquilla</h2><p class="w9-k" ${d(300)}>Nessun dato registrato.</p>` });
    out.push({ bg: bg[6], W, html: `<h2 ${d(100)}>La tua settimana</h2><p class="w9-k" ${d(200)}>${label}</p><div class="w9-grid" ${d(350)}>${tiles.slice(0, 6).map(([art, l, v]) => `<div style="background:#151618"><canvas data-art="${art}" data-mini="1"></canvas><small>${esc(l)}</small><b>${esc(v)}</b></div>`).join("")}</div><div class="w9-end"><button type="button" data-w9="again">Rivedi</button><button type="button" class="pr" data-w9="x">Chiudi</button></div>` });
    return out;
  }

  async function loWeekly(open = true, mon = lastMonday()) {
    if (!open) return close();
    const w = waiting("La tua settimana", "Metto insieme la settimana…");
    const R = await load(add(mon, -28), add(mon, 6), false);
    w.remove();
    play("LifeOS · La tua settimana", weekSlides(mon, R));
  }

  /* ---------- ingressi ---------- */
  function banner(kind, Y) {
    const b = document.createElement("button");
    b.type = "button"; b.className = "w9-ban"; b.dataset.w9open = kind;
    b.innerHTML = `<canvas aria-hidden="true"></canvas><span><b>${kind === "year" ? `Il tuo ${Y}` : "La tua settimana"}</b><small>${kind === "year" ? "Il riepilogo dell'anno, a storie" : "Il riepilogo della settimana scorsa"}</small></span><em>Guarda</em>`;
    b.w9 = { bg: DARK, W: { seed: kind === "year" ? Y : hash(lastMonday()), steps: [5, 9, 4, 7, 8, 3, 6], wo: [1, 0, 1, 0, 1, 0, 0] } };
    b.querySelector("canvas").dataset.art = "cover";
    return b;
  }
  function inject() {
    const today = iso(new Date()), m = +today.slice(5, 7), Y = yearOf(today);
    const dash = document.getElementById("today");
    if (dash && (m === 12 || m === 1) && dash.firstElementChild && !dash.querySelector(".w9-ban")) dash.prepend(banner("year", Y));
    const st = document.getElementById("stats");
    if (st && st.firstElementChild && !st.querySelector(".w9-row2")) {
      const row = document.createElement("div"); row.className = "w9-row2";
      row.append(banner("week"), banner("year", Y)); st.prepend(row);
    }
    for (const b of document.querySelectorAll(".w9-ban:not([data-painted])")) if (b.firstElementChild.clientWidth) { paint(b.firstElementChild, b.w9, 1, 0); b.dataset.painted = 1; }
  }
  document.addEventListener("click", (e) => {
    const k = e.target.closest("[data-w9open]")?.dataset.w9open;
    if (k === "year") loWrapped(); else if (k === "week") loWeekly();
  });
  new MutationObserver(inject).observe(document.getElementById("main") || document.body, { childList: true, subtree: true });
  inject();
  Object.assign(window, { loWrapped, loWeekly, lifeosWrapped: { load, yearSlides, weekSlides, lastMonday, yearOf } });
})();
