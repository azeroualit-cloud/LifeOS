/* SECURITY-REVIEW-110: prova del blocco dei tentativi di password e di getAdminStatus su un Worker avviato in locale
   (wrangler dev col modulo online trasformato da scripts/deploy-security-110.py, lo schema del D1 e [[ratelimits]] AUTH_LIMIT).
   Uso: B=http://127.0.0.1:8787 PW=<password locale> node web/tests/security110-auth.mjs */
const B=process.env.B||'http://127.0.0.1:8787', PW=process.env.PW||'test-password-locale-0123456789abcdef';
const post=(p,body,h={})=>fetch(B+p,{method:'POST',headers:{origin:B,'content-type':'application/json',...h},body:JSON.stringify(body),redirect:'manual'});
const ip=(n)=>({'cf-connecting-ip':'198.51.100.'+(n+Number(process.env.OFF||0))});
let r=await post('/auth/login',{user:'nas',password:PW},ip(1));const cookie=r.headers.get('set-cookie')?.split(';')[0];console.log('login giusto',r.status,!!cookie);
r=await post('/api/getAdminStatus',[],{cookie});const j=await r.text().then(t=>{try{return JSON.parse(t)}catch{return t}});console.log('admin',r.status,Array.isArray(j.tables)?('tabelle '+j.tables.length+' righe os_events='+j.tables.find(t=>t.name==='os_events')?.rows):JSON.stringify(j).slice(0,120));
for(let i=1;i<=6;i++){r=await post('/auth/login',{user:'nas',password:'sbagliata'+i},ip(2));process.stdout.write(r.status+' ');}console.log('<- 6 sbagliati da IP 2');
r=await post('/auth/login',{user:'nas',password:PW},ip(2));console.log('giusto da IP 2 bloccato:',r.status);
r=await post('/auth/login',{user:'nas',password:PW},ip(3));console.log('giusto da IP 3:',r.status);
r=await post('/api/getLifeData',[],{cookie,...ip(2)});console.log('cookie da IP 2 bloccato? (deve essere 200):',r.status);
const basic=(p)=>({authorization:'Basic '+Buffer.from('nas:'+p).toString('base64')});
for(let i=1;i<=6;i++){r=await post('/api/getLifeData',[],{...basic('x'+i),...ip(4)});process.stdout.write(r.status+' ');}console.log('<- 6 Basic sbagliati da IP 4');
r=await post('/api/getLifeData',[],{...basic(PW),...ip(4)});console.log('Basic giusto da IP 4 bloccato:',r.status);
r=await post('/api/getLifeData',[],{...basic(PW),...ip(5)});console.log('Basic giusto da IP 5:',r.status);
