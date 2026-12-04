import {readFileSync} from 'node:fs';
import {DatabaseSync} from 'node:sqlite';
import assert from 'node:assert/strict';
const source=readFileSync(new URL('../../../web/link-preview-api.js',import.meta.url),'utf8');
const m=await import('data:text/javascript;base64,'+Buffer.from(source+'\nexport {lpSafeUrl,lpParse,lpDecode,getLinkPreview,lpBuild};').toString('base64'));

// SSRF: indirizzi respinti
for(const bad of ['ftp://a.com/x','file:///etc/passwd','javascript:alert(1)','http://localhost/x','http://127.0.0.1/','http://10.0.0.5/','http://[::1]/','http://2130706433/','http://0x7f000001/','http://intranet/','http://nas.local/','http://user:pw@a.com/','http://a.com:8080/','https://metadata.internal/','','not a url',null])
  assert.equal(m.lpSafeUrl(bad),null,'deve respingere '+bad);
for(const ok of ['https://www.instagram.com/p/abc/','http://example.com/a?b=1#x','https://bücher.example.org/']) assert(m.lpSafeUrl(ok),ok);
assert.equal(m.lpSafeUrl('https://a.com/x#frag').hash,'');

// Parsing Open Graph
const html=`<html><head><title> Titolo &amp; pagina </title>
<meta property="og:title" content="Ramen da Ichiran &#8211; Shibuya"><meta content="Brodo tonkotsu" property="og:description">
<meta property='og:image' content='/img/a.jpg'><meta property="og:site_name" content="Ichiran"><meta name="description" content="meta desc"></head></html>`;
const p=m.lpParse(html,'https://ichiran.example.com/menu/');
assert.deepEqual(p,{title:'Ramen da Ichiran – Shibuya',description:'Brodo tonkotsu',site:'Ichiran',image:'https://ichiran.example.com/img/a.jpg'});
assert.equal(m.lpParse('<title>Solo titolo</title>','https://a.com/').title,'Solo titolo');
assert.equal(m.lpParse('<meta name="twitter:image" content="javascript:x">','https://a.com/').image.startsWith('javascript'),false);

// getLinkPreview con fetch simulato, D1 simulata, cache, redirect, limiti
const sqlite=new DatabaseSync(':memory:');
class S{constructor(q,a=[]){this.q=q;this.a=a}bind(...a){return new S(this.q,a)}async run(){sqlite.prepare(this.q).run(...this.a)}async first(){return sqlite.prepare(this.q).get(...this.a)??null}}
const env={DB:{prepare:q=>new S(q)}};
const png=Uint8Array.from({length:400},(_,i)=>i%256);
const calls=[];
globalThis.fetch=async(u,o)=>{
  calls.push(u);
  assert.equal(o.redirect,'manual');
  const h=(type,body,status=200,extra={})=>new Response(body,{status,headers:{'content-type':type,...extra}});
  if(u==='https://short.example.com/x')return h('text/plain','',302,{location:'https://real.example.com/page'});
  if(u==='https://real.example.com/page')return h('text/html; charset=utf-8',`<title>Pagina vera</title><meta property="og:image" content="https://cdn.example.com/i.png">`);
  if(u==='https://cdn.example.com/i.png')return h('image/png',png);
  if(u==='https://evil.example.com/r')return h('text/plain','',302,{location:'http://127.0.0.1/admin'});
  if(u==='https://loop.example.com/')return h('text/plain','',302,{location:'https://loop.example.com/'});
  if(u==='https://big.example.com/')return h('text/html','<title>Grande</title><meta property="og:image" content="https://big.example.com/b.jpg">');
  if(u==='https://big.example.com/b.jpg')return h('image/jpeg',new Uint8Array(300000));
  if(u==='https://pdf.example.com/')return h('application/pdf','%PDF');
  if(u==='https://down.example.com/')return h('text/html','x',503);
  throw Error('rete '+u);
};
let r=await m.getLinkPreview(env,'https://short.example.com/x');
assert.equal(r.title,'Pagina vera');assert.equal(r.ok,true);assert.equal(r.cached,false);
assert(r.image.startsWith('data:image/png;base64,'));assert.equal(r.host,'short.example.com'.replace('short','real'));
const n=calls.length;
r=await m.getLinkPreview(env,'https://short.example.com/x');assert.equal(r.cached,true);assert.equal(calls.length,n,'la cache non deve rifare fetch');
r=await m.getLinkPreview(env,'https://short.example.com/x',true);assert.equal(r.cached,false);
// redirect verso IP interno: nessuna richiesta fuori, anteprima vuota
r=await m.getLinkPreview(env,'https://evil.example.com/r');assert.equal(r.ok,false);assert(!calls.includes('http://127.0.0.1/admin'));
r=await m.getLinkPreview(env,'https://loop.example.com/');assert.equal(r.ok,false);
// immagine troppo grande: titolo sì, immagine no
r=await m.getLinkPreview(env,'https://big.example.com/');assert.equal(r.title,'Grande');assert.equal(r.image,'');
r=await m.getLinkPreview(env,'https://pdf.example.com/');assert.equal(r.ok,false);
r=await m.getLinkPreview(env,'https://down.example.com/');assert.equal(r.ok,false);
// errore di rete = anteprima vuota, non eccezione; indirizzo vietato = errore
r=await m.getLinkPreview(env,'https://nowhere.example.com/');assert.equal(r.ok,false);
await assert.rejects(()=>m.getLinkPreview(env,'http://localhost:3000/'),/non valido/);
// i fallimenti si riprovano dopo 1 giorno, i successi dopo 14
sqlite.prepare("UPDATE web_link_previews SET fetched_at=fetched_at-100000 WHERE url='https://down.example.com/'").run();
const k=calls.length;await m.getLinkPreview(env,'https://down.example.com/');assert(calls.length>k,'fallimento vecchio: riprova');
console.log('link-preview ok');
