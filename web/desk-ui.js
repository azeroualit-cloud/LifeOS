(()=>{
  const ds=globalThis.lifeDesk;
  const tabs={find:"Cerca",range:"Movimenti",agenda:"Agenda",history:"Cronologia",stats:"Diagnostica"};
  const views={today:"Dashboard",calendar:"Calendario",tasks:"Attività",overview:"Finanza",movements:"Movimenti",budget:"Budget",extras:"Piani",analysis:"Analisi",nutrition:"Nutrizione",bloom:"Bloom",stats:"Statistiche e salute",admin:"Impostazioni",alerts:"Avvisi",guide:"Guida"};
  const esc=x=>String(x??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
  const money=n=>state.assetsVisible===false?"••••":Number(n).toLocaleString("it-IT",{style:"currency",currency:"EUR"});
  const stamp=t=>new Date(t).toLocaleString("it-IT");
  const launcher=document.createElement("button"),panel=document.createElement("dialog");
  launcher.id="deskLaunch";launcher.type="button";launcher.title="Cerca e strumenti · Ctrl K";
  document.getElementById("page-title").after(launcher);
  panel.id="loDesk";document.body.append(panel);
  const $=s=>panel.querySelector(s);
  function status(){
    const label=!navigator.onLine?"Offline":ds.pending()?"In attesa":ds.active?"Sincronizzo…":ds.offline()?"Copia locale":"Online";
    launcher.innerHTML=`<span>⌕ Cerca</span> <small>${label}</small>`;
  }
  ["desk-sync","online","offline"].forEach(e=>addEventListener(e,status));status();
  const raw=workerRequest;
  workerRequest=async function(method,args=[],options){
    try{
      const data=await raw(method,args,options);
      if(!/^(get|list|check|preview|search|setDesk)/.test(method)&&/^(save|delete|update|edit|record|set|classify|change|remove|add|import|rename)/.test(method)){
        ds.history.unshift({at:Date.now(),label:method==="saveTransaction"&&ds.pending()?"Movimento in attesa":({saveTransaction:"Movimento salvato",saveTask:"Attivit\u00e0 salvata",saveEvent:"Evento salvato",editMovement:"Movimento modificato",deleteMovement:"Movimento eliminato",setRoutineCheck:"Abitudine aggiornata",saveFinancePlan:"Piano salvato",saveShift:"Turno salvato",saveFood:"Alimento salvato",classifyMovement:"Categoria aggiornata"})[method]||"Modifica salvata"});
        ds.history.length=Math.min(ds.history.length,80);
        if(/Movement|Transaction|Finance|Payment|Extra/.test(method)){rows=[];selected.clear();loaded="";}
      }
      return data;
    }catch(e){
      if(/sessione|accedi/i.test(e.message)){
        rows=[];loaded="";selected.clear();ds.history=[];
        if(panel.open){panel.close();panel.replaceChildren()}
      }
      ds.log(method+" · "+(/sessione|accedi/i.test(e.message)?"Accesso richiesto":navigator.onLine?"Richiesta non riuscita":"Offline"));throw e}
    finally{status()}
  };
  let tab="find",seq=0,busy=false,rows=[],loaded="",selected=new Set(),matches=[],cursor=0;
  let month=todayIso().slice(0,7),from=month+"-01",to=todayIso(),query="",day=todayIso();
  const msg=t=>{if($("#deskMsg"))$("#deskMsg").textContent=t};
  function show(next){
    if(busy)return;
    const token=++seq;tab=next;
    panel.innerHTML=`<header><strong>Life OS</strong><button data-close aria-label="Chiudi">✕</button></header><nav>${Object.entries(tabs).map(([k,v])=>`<button data-tab="${k}" aria-current="${k===tab}">${v}</button>`).join("")}</nav><div id="deskMsg" role="status"></div><div id="deskContent"></div>`;
    if(!panel.open)panel.showModal();
    const box=$("#deskContent");
    if(tab==="find"){
      box.innerHTML=`<input type="search" aria-label="Cerca" placeholder="Sezioni, eventi, attività, spese, Bloom, alimenti…" value="${esc(query)}"><div class="deskLine"><small>Nei dati caricati</small><button data-more>Includi Bloom, alimenti e movimenti del mese</button></div><div id="deskHits"></div>`;
      $("input").focus();$("input").select();find();
    }else if(tab==="range")range(box);
    else if(tab==="agenda")agenda(box,token).catch(e=>{if(token===seq)msg(e.message)});
    else if(tab==="stats"){
      const counts=lifeOSReadStats110();
      const fields=[["Ultimo controllo",ds.at?stamp(ds.at):"—"],["Salvataggi in attesa",ds.pending()],["Risposte recuperate in locale",ds.local],["Letture condivise o da archivio",counts.hits],["Scaricamenti controllati",ds.downloads],["Dati non riscaricati",Math.round(ds.avoided/1024)+" KiB"],["D1 · righe lette dagli strumenti",ds.reads],["D1 · righe scritte dagli strumenti",ds.writes]];
      box.innerHTML='<small>Questa scheda del browser · D1 solo per le richieste misurate, esclusi i consumi degli altri dispositivi.</small>'+fields.map(([k,v])=>`<p>${k}<b>${v}</b></p>`).join("")+"<h3>Errori recenti</h3>"+(ds.errors.map(([t,e])=>`<p>${esc(e)} <small>${stamp(t)}</small></p>`).join("")||"Nessun errore registrato.");
    }else{
      box.innerHTML="<small>Questa sessione · Puoi annullare i cambi di categoria di gruppo se le spese sono ancora invariate.</small>"+(ds.history.map((x,i)=>`<p>${esc(x.label)} <small>${stamp(x.at)}</small>${x.undo?`<button data-undo="${i}">Annulla</button>`:""}</p>`).join("")||"<p>Nessuna modifica registrata.</p>");
    }
  }
  function go(view){
    panel.close();
    if(view==="habits")return osManageRoutines();
    setView(view);
  }
  function find(){
    const d=life.data||{},list=[],words=query.toLowerCase().trim().split(/\s+/);
    const add=(area,name,run,extra="")=>{
      const text=[name,area,extra].join(" ").toLowerCase();
      if(name&&words.every(w=>text.includes(w)))list.push({area,name,run});
    };
    for(const [v,title] of Object.entries(views))add("Sezione",title,()=>go(v));
    add("Strumenti","Esporta CSV e modifica multipla",()=>show("range"));
    for(const t of d.tasks||[])add("Attività",t.title,()=>{panel.close();osOpenTask(t.id)},t.notes);
    for(const e of d.events||[])add(e.day,e.title,()=>{panel.close();osOpenEvent(e.id)},e.notes);
    for(const s of d.shifts||[])add(s.day,"Turno "+(osShift[s.kind]||s.kind),()=>{day=s.day;show("agenda")},s.kind);
    for(const e of fd.entries||[])add("Diario",e.name||e.title,()=>go("nutrition"),e.meal);
    for(const h of d.routines||[])add("Abitudini",h.title,()=>go("habits"));
    for(const p of (state.data||life.finance)?.plansV2?.plans||[])add("Piano",p.name,()=>go("extras"));
    for(const x of nb.bloom?.items||[])if(!x.trashedAt)add("Bloom",x.title||x.body?.slice(0,80)||x.url,()=>{panel.close();nbOpenItem(x.id)},[x.body,x.notes,x.tags,x.url].join(" "));
    for(const f of nb.foods||[])add("Alimenti",f.name,()=>{nb.fq=f.name;go("nutrition");if(typeof n98!=="undefined"){n98.view="aggiungi";n98.tab=n98IsSup(f)?"sup":"food";n98.sel=null;n98.fam="";n98.q=f.name;renderNutrition()}});
    for(const x of rows.length?rows:state.data?.transactions||life.finance?.transactions||[]){
      const id=x.source_row??x.row;
      add(x.actual_date||x.date,x.description||x.name,()=>{panel.close();if(id)openMovementEdit(Number(id));else setView("movements")},[x.category,x.notes,x.merchant].join(" "));
    }
    matches=list;cursor=0;
    $("#deskHits").innerHTML=list.slice(0,80).map((x,i)=>`<button data-hit="${i}">${esc(x.name)} <small>${esc(x.area)}</small></button>`).join("")||"<p>Nessun risultato. Prova a includere le altre sezioni.</p>";
    highlight();
  }
  function highlight(){panel.querySelectorAll("[data-hit]").forEach((el,i)=>el.classList.toggle("picked",i===cursor))}
  async function fetchRows(a,b){
    const out=[];let after=0;
    for(;;){
      const r=await workerRequest("getDeskRows",[a,b,after]);
      out.push(...r.rows);
      if(!r.more)break;
      if(!(r.rows.at(-1)?.source_row>after))throw Error("Intervallo incompleto");
      after=r.rows.at(-1).source_row;
    }
    return out.sort((x,y)=>y.actual_date.localeCompare(x.actual_date)||y.source_row-x.source_row);
  }
  function range(box){
    box.innerHTML=`<div class="deskLine"><label>Dal <input type="date" id="deskFrom" value="${from}"></label><label>Al <input type="date" id="deskTo" value="${to}"></label><button data-read>Carica</button></div><small>Data effettiva, estremi inclusi. CSV per Excel con tutti i movimenti dell’intervallo.</small><div id="deskRows"></div>`;
    if(loaded===from+to)renderRows();
  }
  function renderRows(){
    $("#deskRows").innerHTML=`<div class="deskLine"><b>${rows.length} movimenti</b><button data-export ${rows.length?"":"disabled"}>Esporta CSV</button></div><div class="deskLine"><select aria-label="Categoria">${lifeOSContract.expenseCategories.map(x=>`<option>${esc(x)}</option>`).join("")}</select><button data-apply>Applica a ${selected.size} spese</button></div><small>Seleziona fino a 100 spese. Gli importi non cambiano.</small>`+rows.map((x,i)=>`<label class="deskRow"><input type="checkbox" data-row="${i}" ${selected.has(i)?"checked":""} ${x.movement_type==="Spesa"&&x.category&&x.category.length<=80?"":"disabled"}><span>${esc(x.description)}<small>${esc(x.actual_date+" · "+(x.category||x.movement_type))}</small></span><b>${money(x.amount)}</b></label>`).join("");
  }
  function csv(){
    const names=["source_row","actual_date","budget_date","description","amount","account","category","movement_type","counterparty_account","merchant","competence_months","budget_month","competence_end","monthly_share","status","notes"];
    function cell(x){
      let s=typeof x==="number"?String(x).replace(".",","):String(x??"");
      if(typeof x==="string"&&/^\s*[=+@-]|^[\t\r\n]/.test(s))s="'"+s;
      return '"'+s.replaceAll('"','""')+'"';
    }
    const data=["ID;Data;Data budget;Descrizione;Importo;Conto;Categoria;Tipo;Controparte;Esercente;Mesi;Mese budget;Fine competenza;Quota;Stato;Note",...rows.map(r=>names.map(k=>cell(r[k])).join(";"))].join("\r\n");
    const a=document.createElement("a");a.href=URL.createObjectURL(new Blob(["\ufeff",data],{type:"text/csv;charset=utf-8"}));
    a.download=`LifeOS-${from}-${to}.csv`;a.click();setTimeout(()=>URL.revokeObjectURL(a.href),30000);
  }

  async function apply(entry){
    const category=$("select")?.value;
    const edits=entry?.undo||Array.from(selected,i=>({...rows[i],next:category})).filter(x=>x.category!==category);
    if(!edits.length||edits.length>100)throw Error("Seleziona da 1 a 100 spese da cambiare.");
    if(!navigator.onLine||ds.pending())throw Error("Attendi la connessione e la sincronizzazione dei movimenti.");
    if(!confirm((entry?"Ripristinare le categorie precedenti":"Assegnare «"+category+"»")+" per "+edits.length+" spese?"))return;
    const marker=" [Categoria manuale]";
    const undo=entry?null:edits.map(x=>{
      const added=!x.notes?.includes(marker.trim());
      return {...x,category:x.next,next:x.category,notes:added?(x.notes||"")+marker:x.notes,restore:added?(x.notes===null?"null":"text"):undefined};
    });
    let result;
    try{result=await workerRequest("setDeskCategories",[edits])}
    catch(e){loaded="";rows=[];selected.clear();$("#deskRows")?.replaceChildren();throw Error(e.message+" Verifica i movimenti prima di riprovare.")}
    if(!result.saved)throw Error("Salvataggio incerto. Ricarica prima di riprovare.");
    ds.reads+=Number(result.reads)||0;ds.writes+=Number(result.writes)||0;
    if(entry)delete entry.undo;
    ds.history.unshift({at:Date.now(),label:(entry?"Ripristinate ":"Riclassificate ")+edits.length+" spese"+(entry?"":" · "+category),undo});
    selected.clear();loaded="";rows=[];state.data=null;state.loadedDetail=false;
    osLoadHomeFinance();
    if(["movements","overview","analysis","extras","budget"].includes(state.view))load();
    return result.refresh?"Modifica salvata.":"Modifica salvata. Riapri Finanza per aggiornare i riepiloghi.";
  }
  async function agenda(box,token){
    const m=day.slice(0,7);
    box.innerHTML=`<div class="deskLine"><button data-step="-1">‹</button><input type="date" aria-label="Giorno" value="${day}"><button data-step="1">›</button><button data-now>Oggi</button></div><div id="deskDay">Caricamento…</div>`;
    const [lifeResult,planResult]=await Promise.allSettled([workerRequest("getLifeData",[m]),workerRequest("getFinancePlans",[m])]);
    if(token!==seq||!panel.open)return;
    const d=lifeResult.value,v=planResult.value,items=[],plans=[];
    const row=(k,t)=>`<p><small>${esc(k)}</small>${esc(t)}</p>`;
    if(d){
      for(const s of d.shifts||[])if(s.day===day)items.push(row("Turno",osShift[s.kind]||s.kind));
      for(const e of d.events||[])if(e.day===day&&e.occurrence_status!=="skipped")items.push(row(e.start_time||"Evento",e.title));
      for(const t of d.tasks||[])if(t.status!=="done"&&[t.due_date,t.scheduled_date].includes(day))items.push(row(t.due_date===day?"Scadenza":"Attività",t.title));
      for(const h of d.routines||[])if(lifeOSHabits.due(h,day))items.push(row("Abitudine",h.title));
    }
    for(const p of v?.plans||[])if((!p.status||p.status==="active")&&p.contributionCents)plans.push(row(p.name,money(p.contributionCents/100)));
    for(const x of v?.payments||[])if(x.date===day&&x.status==="posted")items.push(row(v.plans.find(p=>p.id===x.planId)?.name||"Pagamento",money(x.amountCents/100)));
    $("#deskDay").innerHTML=(!d?"Calendario non disponibile.":items.join("")||"<p>Nessun impegno.</p>")+"<h3>Rate e accantonamenti · "+esc(m)+"</h3><small>Quote mensili, senza attribuire una scadenza fittizia.</small>"+(!v?"<p>Piani non disponibili.</p>":plans.join("")||"<p>Nessuna quota.</p>");
  }
  panel.oncancel=e=>{if(busy)e.preventDefault()};
  panel.onclose=()=>{seq++};
  panel.oninput=e=>{
    const t=e.target;
    if(t.type==="search"){query=t.value;find()}
    if(t.type==="date"&&tab==="range"){from=$("#deskFrom").value;to=$("#deskTo").value;selected.clear();$("#deskRows").replaceChildren()}
  };
  panel.onchange=e=>{
    const t=e.target;
    if(t.type==="date"&&tab==="agenda"&&/^\d{4}-\d\d-\d\d$/.test(t.value)){day=t.value;show("agenda")}
    if(t.type==="checkbox"){const i=+t.dataset.row;t.checked?selected.add(i):selected.delete(i);$("[data-apply]").textContent="Applica a "+selected.size+" spese"}
  };
  panel.onclick=async e=>{
    const t=e.target.closest("button");if(!t||busy)return;
    const a=t.dataset;
    if("close"in a)return panel.close();
    if(a.tab)return show(a.tab);
    if("hit"in a)return matches[+a.hit]?.run();
    if("step"in a||"now"in a){day=a.step?fdShift(day,+a.step):todayIso();return show("agenda")}
    if("export"in a)return csv();
    busy=true;panel.querySelectorAll("input,select,button").forEach(el=>{if(!el.disabled){el.disabled=true;el.dataset.paused=""}});
    msg("Attendi…");
    let result;
    try{
      if("more"in a){
        const today=todayIso(),start=today.slice(0,7)+"-01";
        const data=await Promise.allSettled([workerRequest("getBloom",[]),workerRequest("listFoods",[]),fetchRows(start,today)]);
        if(data[0].value)nb.bloom=data[0].value;
        if(data[1].value)nb.foods=data[1].value.foods;
        if(data[2].value){rows=data[2].value;from=start;to=today;loaded=from+to;selected.clear()}
        find();msg(data.some(x=>x.status==="rejected")?"Alcune sezioni non sono disponibili.":"Dati inclusi fino a oggi.");return;
      }
      if("read"in a){
        if(!from||!to||from>to)throw Error("Scegli un intervallo valido.");
        rows=await fetchRows(from,to);selected.clear();loaded=from+to;renderRows();msg(navigator.onLine?"":"Copia locale");return;
      }
      if("apply"in a||"undo"in a)result=await apply("undo"in a?ds.history[+a.undo]:null);
      msg("");
    }catch(error){msg(error.message||"Operazione non riuscita. Verifica prima di riprovare.")}
    finally{
      busy=false;panel.querySelectorAll("[data-paused]").forEach(el=>{el.disabled=false;delete el.dataset.paused});
      if(result){show("history");msg(result)}
    }
  };
  launcher.onclick=()=>show("find");
  document.addEventListener("click",e=>{const el=e.target.closest?.("[data-desk-go]");if(el)el.dataset.deskGo==="calendar"?show("agenda"):go(el.dataset.deskGo)});
  document.addEventListener("keydown",e=>{
    if((e.metaKey||e.ctrlKey)&&e.key.toLowerCase()==="k"){e.preventDefault();show("find");return}
    if(!panel.open)return;
    e.stopPropagation();
    if(tab==="find"&&e.target.type==="search"){
      if(e.key==="Enter"){e.preventDefault();matches[cursor]?.run()}
      if(["ArrowDown","ArrowUp"].includes(e.key)){
        e.preventDefault();cursor=Math.max(0,Math.min(matches.length-1,79,cursor+(e.key==="ArrowDown"?1:-1)));
        highlight();$(`[data-hit="${cursor}"]`)?.scrollIntoView({block:"nearest"});
      }
    }
  },true);
})();
