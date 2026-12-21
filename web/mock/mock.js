(()=>{
const $=s=>document.querySelector(s), app=$('#app'), entry=$('#entry');
const names=['Unslop','Impeccable','Dimensional Drawing','shadcn','Canvas UI','Liquid Glass','Looseleaf','GSAP','Tegaki','Hairline','ascii.rest','CSS Doodle','Spectral.js','GLSL Studies','MapToPoster','Three.js','Pixelcore','Anatomy','Cloud Lab'];
const demo=()=>({dose:2,expenses:[['Spesa',2480],['Benzina',3000],['Pranzo',1200]]});
let data=demo(), choice=1, cleanup;
const money=c=>(c/100).toLocaleString('it-IT',{style:'currency',currency:'EUR'});
const date='Lunedì 21 dicembre 2026';
const heading=(name,action='')=>`<div class="between heading"><div><p class="eyebrow">${date}</p><h1>${name}</h1></div>${action}</div>`;
const landscape=`<svg viewBox="0 0 760 240" preserveAspectRatio="none" aria-hidden="true">
<defs><linearGradient id="fog"><stop stop-color="#e5eccf"/><stop offset=".34" stop-color="#e5eccf" stop-opacity="0"/></linearGradient></defs>
<circle cx="509" cy="94" r="68" fill="#ffb574"/>
<path fill="#bacfa6" d="M0 180Q90 50 236 108T540 95T760 56V240H0"/>
<path fill="#7fa888" d="M0 240Q240 57 446 133T760 98V240"/>
<path fill="#397b62" d="M0 235Q160 110 385 185Q520 220 760 121V240H0"/>
<path fill="#1d513f" d="M130 240Q260 172 450 202T760 162V240"/>
<path fill="#f3dcaa" d="M527 151Q394 162 521 179T458 240H318Q397 212 492 206Q654 193 488 179T527 151"/>
<g fill="#163e33"><path id="pine" d="M0 0l-11 38h5l-10 29h10l-13 30h16v13h6V97h16L6 67h10L6 38h5z" transform="translate(665 89)"/><use href="#pine" transform="translate(225 51) scale(.72)"/><use href="#pine" transform="translate(170 76) scale(.65)"/><use href="#pine" transform="translate(-244 99) scale(.6)"/></g>
<path d="M283 57q10 -4 17 4q6 -10 17 -8M326 40q8 -3 13 3q4 -7 12 -6" fill="none" stroke="#22573e" stroke-width="2"/>
<path fill="url(#fog)" d="M0 0h760v240H0z"/></svg>`;
const meter=(name,amount,goal,unit='mg')=>{
 const percent=Math.round(amount*100/goal);
 return `<div class="between metric"><strong>${name}</strong><span>${amount} / ${goal} ${unit} · ${percent}%</span></div><div class="track"><i style="width:${Math.min(100,percent)}%"></i></div>`;
};
const link=(route)=>`<a class="action" href="#${route}">Dettagli ↗</a>`;
function nutrition(detail=false){
 const dose=data.dose;
 return `<section class="panel"><div class="between"><h2>${detail?'Totali del giorno':'Nutrizione'}</h2>${detail?'':link('nutrizione')}</div>
 <div class="between"><div><div class="figure">1.640 <small>kcal</small></div><small>Obiettivo di 2.000 kcal</small></div><div class="ring" style="--progress:82%"><span>82%</span></div></div>
 ${meter('Magnesio',dose*76,400)}${meter('Potassio',dose*620,3000)}
 <div class="row"><strong>Mg + K<small>Integratore · ${dose} ${dose===1?'capsula':'capsule'}</small></strong><button data-edit="dose">Modifica</button></div></section>`;
}
const total=()=>data.expenses.reduce((n,[,c])=>n+c,0);
function finance(detail=false){
 const values=[1800,4100,8600,1200,5400,3100,total()];
 return `<section class="panel"><div class="between"><h2>${detail?'Uscite':'Finanza'}</h2>${detail?'':link('finanza')}</div>
 <div class="figure">${money(total())}</div><small>Spese di oggi · ultimi sette giorni</small>
 <div class="bars">${values.map((v,i)=>`<div title="${money(v)}"><b>${Math.round(v/100)}€</b><i style="height:${Math.max(2,v/Math.max(...values)*78)}px"></i><small>${['Ma','Me','Gi','Ve','Sa','Do','Lu'][i]}</small></div>`).join('')}</div>
 <div class="row"><strong>Settimana mobile<small>15 – 21 dicembre</small></strong>${money(values.reduce((a,b)=>a+b))}</div></section>`;
}
function showLab(){
 if(typeof cleanup==='function')cleanup();
 cleanup=null;
 const host=$('#stage');
 host.replaceChildren();
 if(typeof window.lifeLab==='function')cleanup=window.lifeLab(choice,host);
 else host.textContent='Modulo grafico non disponibile.';
}
function render(){
 if(typeof cleanup==='function') cleanup();
 cleanup=null;
 const route=location.hash.slice(1)||'oggi';
 document.querySelectorAll('nav a').forEach(a=>a.hash==='#'+route?a.setAttribute('aria-current','page'):a.removeAttribute('aria-current'));
 if(route==='lab'){
 app.innerHTML=heading('Laboratorio')+`<div class="labtools"><label>Stile<select id="styleId">${names.map((n,i)=>`<option value="${i+1}">${i+1}. ${n}</option>`).join('')}</select></label><button aria-label="Precedente" id="prev">←</button><button aria-label="Successivo" id="next">→</button></div><div id="stage"></div>`;
 const select=$('#styleId');
 select.value=choice;
 select.onchange=()=>{choice=Number(select.value);showLab()};
 $('#prev').onclick=()=>{select.value=(choice+17)%19+1;select.onchange()};
 $('#next').onclick=()=>{select.value=choice%19+1;select.onchange()};
 showLab();
 }else if(route==='nutrizione'){
 app.innerHTML=heading('Nutrizione')+`<div class="grid">${nutrition(true)}<section class="panel"><h2>Diario</h2>${[['Yogurt e avena',420],['Riso con verdure',720],['Pane e hummus',500]].map(([n,k])=>`<div class="row"><strong>${n}</strong>${k} kcal</div>`).join('')}<div class="row"><strong>Alimenti<small>Mg e K non dichiarati</small></strong></div><div class="row"><strong>Integratore · per capsula<small>76 mg Mg · 620 mg K</small></strong></div></section></div>`;
 }else if(route==='finanza'){
 app.innerHTML=heading('Finanza','<button class="primary" data-edit="new">+ Spesa</button>')+`<div class="grid">${finance(true)}<section class="panel"><h2>Movimenti di oggi</h2>${data.expenses.map(([n,c],i)=>`<div class="row"><strong>${n}</strong>${money(c)}<button data-edit="${i}" aria-label="Modifica ${n}">Modifica</button></div>`).join('')}</section></div>`;
 }else{
 app.innerHTML=heading('Buongiorno')+`<div class="hero">${landscape}<p class="eyebrow">Laboratorio visivo</p><h2>19 modi di vedere LifeOS</h2><p>Prova colori, superfici e movimento.</p><a class="action primary" href="#lab">Esplora gli stili ↗</a></div><div class="grid">${nutrition()}${finance()}</div>`;
 }
}
app.addEventListener('click',e=>{
 const key=e.target.closest('[data-edit]')?.dataset.edit;
 if(!key)return;
 const dose=key==='dose', current=data.expenses[key];
 $('#modalTitle').textContent=dose?'Mg + K':current?'Modifica spesa':'Nuova spesa';
 $('#fields').innerHTML=dose?`<label>Capsule<input name="amount" required type="number" min="1" max="99" value="${data.dose}"></label>`:`<label>Categoria<select name="category">${['Spesa','Benzina','Pranzo','Trasporti','Svago'].map(n=>`<option>${n}</option>`).join('')}</select></label><label>Importo in euro<input name="amount" type="number" step=".01" min=".01" max="9999" value="${current?current[1]/100:''}" required></label>`;
 if(current)$('#edit select').value=current[0];
 $('#edit').onsubmit=event=>{
 event.preventDefault();
 const form=new FormData(event.currentTarget), amount=Number(form.get('amount'));
 if(dose)data.dose=amount;
 else data.expenses[current?Number(key):data.expenses.length]=[form.get('category'),Math.round(amount*100)];
 entry.close(); render();
 };
 entry.showModal();
});
$('#close').onclick=()=>entry.close();
$('#reset').onclick=()=>{data=demo();render()};
window.addEventListener('hashchange',render);
render();
})();
