/* LINK-PREVIEW-100 (5/12): anteprime dei link di Bloom generate dal Worker.
   Il browser non può leggere le pagine altrui (CORS) e la CSP del sito blocca le immagini esterne:
   il Worker scarica la pagina, ne estrae titolo/descrizione/immagine (Open Graph, Twitter Card, <title>)
   e restituisce l'immagine già incorporata come data: URL. Cache in D1. Nessuna dipendenza, nessun export:
   il file viene incollato nel Worker da build-release.py. */
const LP_TTL_OK = 14 * 86400, LP_TTL_FAIL = 86400, LP_TIMEOUT_MS = 5000, LP_MAX_HTML = 600000, LP_MAX_IMG = 240000, LP_MAX_REDIRECTS = 3, LP_MAX_ROWS = 600;

/* SSRF: solo http/https, porte standard, niente credenziali, niente IP letterali, niente host interni. Il Worker non può
   risolvere il DNS: i redirect vengono seguiti a mano e ogni salto è ricontrollato. Cloudflare non instrada comunque verso reti private. */
function lpSafeUrl(input) {
  let u;
  try { u = new URL(String(input || "").trim()); } catch (e) { return null; }
  if (u.protocol !== "https:" && u.protocol !== "http:") return null;
  if (u.username || u.password) return null;
  if (u.port && u.port !== "80" && u.port !== "443") return null;
  const h = u.hostname.toLowerCase().replace(/\.$/, "");
  if (!h || h.length > 253 || !h.includes(".")) return null;
  if (h.startsWith("[") || /^[0-9.]+$/.test(h) || /^0x[0-9a-f]+$/i.test(h) || h.includes(":")) return null;
  if (/(^|\.)(localhost|local|localdomain|internal|intranet|lan|home|corp|test|invalid|example|onion)$/.test(h)) return null;
  if (!/^[a-z0-9.-]+$/.test(h)) return null;
  u.hash = "";
  return u;
}
function lpDecode(s) {
  const named = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " ", rsquo: "’", lsquo: "‘", rdquo: "”", ldquo: "“", hellip: "…", ndash: "–", mdash: "—" };
  return String(s || "").replace(/&(?:#(\d{1,6})|#x([0-9a-f]{1,5})|([a-z]{2,8}));/gi, (m, d, x, n) => {
    if (d || x) { const c = parseInt(d || x, d ? 10 : 16); return c > 0 && c < 0x110000 ? String.fromCodePoint(c) : ""; }
    return named[n.toLowerCase()] ?? m;
  }).replace(/\s+/g, " ").trim();
}
function lpMetaMap(html) {
  const head = html.slice(0, LP_MAX_HTML), meta = {};
  for (const m of head.matchAll(/<meta\s+([^>]*?)\/?>/gi)) {
    const a = {};
    for (const x of m[1].matchAll(/([a-zA-Z:_-]+)\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'>]+))/g)) a[x[1].toLowerCase()] = x[2] ?? x[3] ?? x[4] ?? "";
    const key = (a.property || a.name || a.itemprop || "").toLowerCase();
    if (key && a.content !== undefined && !(key in meta)) meta[key] = lpDecode(a.content);
  }
  return meta;
}
/* Estrae i campi utili da un documento HTML. baseUrl serve a rendere assoluta l'immagine. */
function lpParse(html, baseUrl) {
  const meta = lpMetaMap(html);
  const t = /<title[^>]*>([\s\S]*?)<\/title>/i.exec(html);
  const title = (meta["og:title"] || meta["twitter:title"] || (t ? lpDecode(t[1]) : "")).slice(0, 300);
  const description = (meta["og:description"] || meta["twitter:description"] || meta.description || "").slice(0, 500);
  const site = (meta["og:site_name"] || "").slice(0, 80);
  let image = meta["og:image"] || meta["og:image:url"] || meta["og:image:secure_url"] || meta["twitter:image"] || meta["twitter:image:src"] || "";
  try { image = image ? new URL(image, baseUrl).href : ""; if (!/^https?:/i.test(image)) image = ""; } catch (e) { image = ""; }
  return { title, description, site, image };
}
async function lpFetch(url, accept, maxBytes) {
  let current = url;
  for (let hop = 0; hop <= LP_MAX_REDIRECTS; hop++) {
    const safe = lpSafeUrl(current);
    if (!safe) throw Error("Indirizzo non consentito.");
    const ctl = new AbortController(), timer = setTimeout(() => ctl.abort(), LP_TIMEOUT_MS);
    let res;
    try {
      res = await fetch(safe.href, { redirect: "manual", signal: ctl.signal, headers: { accept, "accept-language": "it,en;q=0.8", "user-agent": "Mozilla/5.0 (compatible; LifeOSLinkPreview/1.0)" } });
      if (res.status >= 300 && res.status < 400 && res.headers.get("location")) { current = new URL(res.headers.get("location"), safe.href).href; try { await res.body?.cancel(); } catch (e) {} continue; }
      if (!res.ok) throw Error("Risposta " + res.status);
      const chunks = []; let size = 0;
      const reader = res.body.getReader();
      while (size < maxBytes) {
        const { done, value } = await reader.read();
        if (done) break;
        chunks.push(value); size += value.length;
      }
      try { await reader.cancel(); } catch (e) {}
      const buf = new Uint8Array(Math.min(size, maxBytes)); let off = 0;
      for (const c of chunks) { const part = c.subarray(0, Math.max(0, buf.length - off)); buf.set(part, off); off += part.length; }
      return { buf, type: (res.headers.get("content-type") || "").toLowerCase(), url: safe.href, truncated: size > maxBytes };
    } finally { clearTimeout(timer); }
  }
  throw Error("Troppi reindirizzamenti.");
}
function lpBase64(bytes) {
  let s = "";
  for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000));
  return btoa(s);
}
async function lpImage(src) {
  try {
    const r = await lpFetch(src, "image/avif,image/webp,image/png,image/jpeg,image/gif;q=0.8", LP_MAX_IMG + 1);
    const type = r.type.split(";")[0].trim();
    if (!/^image\/(jpeg|png|webp|gif|avif)$/.test(type) || r.truncated || r.buf.length > LP_MAX_IMG || r.buf.length < 200) return "";
    return "data:" + type + ";base64," + lpBase64(r.buf);
  } catch (e) { return ""; }
}
/* Scarica e interpreta una pagina. Mai un'eccezione verso il chiamante: l'anteprima è un di più. */
async function lpBuild(url) {
  const safe = lpSafeUrl(url);
  const empty = { url: String(url || "").slice(0, 2000), host: safe ? safe.hostname.replace(/^www\./, "") : "", title: "", description: "", site: "", image: "", ok: false };
  if (!safe) return empty;
  try {
    const r = await lpFetch(safe.href, "text/html,application/xhtml+xml;q=0.9", LP_MAX_HTML);
    const kind = r.type.split(";")[0].trim();
    if (kind && !/html|xml/.test(kind)) return { ...empty, host: new URL(r.url).hostname.replace(/^www\./, "") };
    const charset = /charset=([\w-]+)/i.exec(r.type)?.[1] || /<meta[^>]+charset=["']?([\w-]+)/i.exec(new TextDecoder("latin1").decode(r.buf.subarray(0, 4096)))?.[1] || "utf-8";
    let html; try { html = new TextDecoder(charset).decode(r.buf); } catch (e) { html = new TextDecoder("utf-8").decode(r.buf); }
    const p = lpParse(html, r.url);
    const image = p.image ? await lpImage(p.image) : "";
    return { url: safe.href, host: new URL(r.url).hostname.replace(/^www\./, ""), title: p.title, description: p.description, site: p.site, image, ok: Boolean(p.title || p.description || image) };
  } catch (e) { return empty; }
}
async function lpTable(env) {
  await env.DB.prepare("CREATE TABLE IF NOT EXISTS web_link_previews (url TEXT PRIMARY KEY, data TEXT NOT NULL, ok INTEGER NOT NULL DEFAULT 0, fetched_at INTEGER NOT NULL)").run();
}
/* API: getLinkPreview(url, refresh?) → { url, host, title, description, site, image(data:), ok, cached }. */
async function getLinkPreview(env, url, refresh) {
  const safe = lpSafeUrl(url);
  if (!safe) throw Error("Indirizzo non valido.");
  await lpTable(env);
  const key = safe.href, now = Math.floor(Date.now() / 1000);
  if (refresh !== true) {
    const row = await env.DB.prepare("SELECT data, ok, fetched_at FROM web_link_previews WHERE url=?").bind(key).first();
    if (row && now - row.fetched_at < (row.ok ? LP_TTL_OK : LP_TTL_FAIL)) { try { return { ...JSON.parse(row.data), cached: true }; } catch (e) {} }
  }
  const data = await lpBuild(key);
  await env.DB.prepare("INSERT INTO web_link_previews(url,data,ok,fetched_at) VALUES (?,?,?,?) ON CONFLICT(url) DO UPDATE SET data=excluded.data, ok=excluded.ok, fetched_at=excluded.fetched_at").bind(key, JSON.stringify(data), data.ok ? 1 : 0, now).run();
  await env.DB.prepare("DELETE FROM web_link_previews WHERE url IN (SELECT url FROM web_link_previews ORDER BY fetched_at DESC LIMIT -1 OFFSET ?)").bind(LP_MAX_ROWS).run();
  return { ...data, cached: false };
}
