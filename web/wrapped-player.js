let activeStory;
function close() {
  activeStory?.abort();
  activeStory = undefined;
}

async function present(period, startIndex = 0, paused = false) {
  close();
  const controller = activeStory = new AbortController();
  const {signal} = controller;
  const annual = typeof period === "number";
  const today = todayIso();
  const title = annual ? String(period) : "Settimana";
  const host=document.createElement("div");
  host.id="wrapped-reader";
  const root=host.attachShadow({mode:"open"});
  const css=document.createElement("style");
  css.textContent=document.getElementById("wrapped-skin").content.textContent;
  const el = document.createElement("dialog");
  root.append(css,el);
  el.className = "w9";
  const button = (key,label,icon) => `<button type="button" data-w9="${key}" title="${label}" aria-label="${label}">${icon}</button>`;
  el.setAttribute("aria-label","Wrapped · "+title);
  el.innerHTML = `<div class="w9-ph">
    <div class="w9-bars"></div>
    <div class="w9-top">
      <input aria-label="${annual?"Anno":"Giorno della settimana"}" type="${annual?"number":"date"}" value="${period}" min="${annual?2000:"2000-01-03"}" max="${annual?today.slice(0,4):add(lastMonday(today),6)}">
      <select aria-label="Durata per scheda" title="Durata per scheda"><option value="4000">4 s</option><option value="6500">6,5 s</option><option value="10000">10 s</option></select>
      ${button("refresh","Aggiorna","↻")}${button("prev","Indietro","‹")}${button("pause","Pausa","Ⅱ")}${button("next","Avanti","›")}${button("x","Chiudi","×")}
    </div>
    <div class="w9-msg" role="status">Aggiorno i dati…</div>
  </div>`;
  const get = selector => el.querySelector(selector);
  const control = key => get(`[data-w9="${key}"]`);
  const field = get("input");
  let frame = 0, index = startIndex;
  const stop = () => cancelAnimationFrame(frame);
  signal.addEventListener("abort",()=>{stop();el.close();host.remove()});
  el.oncancel = e=>{e.preventDefault();close()};
  control("x").onclick = close;
  const refresh = ()=>present(period,index,paused);
  control("refresh").onclick = refresh;
  field.onchange = () => {
    if(!field.value || !field.reportValidity())return;
    if(annual)return loWrapped(+field.value);
    const date=field.value;
    return loWeekly(true,add(date,-dow(date)));
  };
  document.body.append(host);
  el.showModal();
  el.classList.add("in");
  control("refresh").focus();
  let slides;
  try {
    if(globalThis.lifeOSLocalMode?.mode==="server" && (!navigator.onLine || globalThis.lifeDesk?.pending()))throw Error("Not synchronized");
    const Y=period, mon=period;
    const end = annual && Y+"-12-31"<today ? Y+"-12-31" : today;
    const data = annual ? await load(`${Y}-01-01`, end, true) : await load(add(mon, -28), add(mon, 6), false);
    if(signal.aborted)return;
    slides = annual ? yearSlides(period,data) : weekSlides(period,data);
  } catch {
    if(!signal.aborted)get(".w9-msg").textContent="Dati incompleti. Controlla la connessione e premi ↻ per riprovare.";
    return;
  }
  const screen = document.createElement("section");
  get(".w9-msg").replaceWith(screen);
  const bars = get(".w9-bars");
  bars.innerHTML = "<i><b></b></i>".repeat(slides.length);
  const progress = [...bars.querySelectorAll("b")];
  const speed=get("select");
  let duration=6500;
  try {
    const saved=Number(localStorage.getItem("lifeos.wrapped.ms"));
    if([4000,6500,10000].includes(saved))duration=saved;
  }catch{}
  speed.value=String(duration);
  speed.onchange=()=>{
    elapsed*=Number(speed.value)/duration;
    duration=Number(speed.value);
    try{localStorage.setItem("lifeos.wrapped.ms",speed.value)}catch{}
  };
  let elapsed=0, previous=0, counters=[], canvases=[], lastPaint=-Infinity;
  function draw(){
    const done = index===slides.length-1;
    const instant = still() || paused || done;
    progress[index].style.transform = "scaleX("+(done?1:Math.min(1,elapsed/duration))+")";
    if(counters.length){
      const k=instant?1:ease((elapsed-250)/1600);
      for(const node of counters){
        const {p="",c,f=0}=node.dataset;
        const text=p+nf(+c*k,+f);
        if(node.textContent!==text)node.textContent=text;
      }
      if(k===1)counters=[];
    }
    if(canvases.length && elapsed-lastPaint>=32){
      for(const c of canvases)paint(c,slides[index],instant?3:elapsed/1000,instant?0:elapsed);
      lastPaint=instant?Infinity:elapsed;
    }
  }
  function tick(time){
    elapsed+=Math.max(0,time-previous);
    previous=time;
    if(elapsed>=duration)return go(index+1);
    draw();
    frame=requestAnimationFrame(tick);
  }
  function resume(){
    stop();
    const halted=paused||document.hidden;
    el.classList.toggle("paused",halted);
    const toggle=control("pause");
    toggle.textContent=paused?"▶":"Ⅱ";
    toggle.title=paused?"Riprendi":"Pausa";
    toggle.setAttribute("aria-label",toggle.title);
    if(!halted && index<slides.length-1){
      previous=performance.now();
      frame=requestAnimationFrame(tick);
    }
  }
  function go(n){
    stop();
    index=Math.max(0,Math.min(slides.length-1,n));
    const s=slides[index];
    screen.scrollTop=0;
    screen.className="w9-s on"+(s.full?" full":"")+(s.bg===YELLOW?" dk":"");
    screen.style.background=s.bg;
    screen.innerHTML=(s.art?`<canvas data-art="${s.art}"></canvas>`:"")+s.html;
    counters=[...screen.querySelectorAll("[data-c]")];
    canvases=[...screen.querySelectorAll("canvas")];
    progress.forEach((b,k)=>b.style.transform="scaleX("+Number(k<index)+")");
    control("prev").disabled=index===0;
    control("next").disabled=control("pause").disabled=index===slides.length-1;
    elapsed=0;lastPaint=-Infinity;
    draw();resume();
  }
  const toggle=()=>{
    if(index===slides.length-1)return;
    paused=!paused;
    if(!paused)lastPaint=-Infinity;
    resume();
  };
  control("pause").onclick=toggle;
  const move=step=>{if(index+step>=0&&index+step<slides.length)go(index+step)};
  control("prev").onclick=()=>move(-1);
  control("next").onclick=()=>move(1);
  screen.onclick=e=>{
    const action=e.target.closest("button")?.dataset.w9;
    if(action==="again"){paused=false;go(0)}
    else if(action==="x")close();
    else if(!action)move(e.clientX-screen.getBoundingClientRect().left<screen.clientWidth*.35?-1:1);
  };
  el.onkeydown=e=>{
    if(e.target===field||e.target===speed)return;
    if(e.key===" "&&e.target.closest("button")&&e.target!==control("refresh"))return;
    const action={ArrowLeft:()=>move(-1),ArrowRight:()=>move(1)," ":toggle}[e.key];
    if(typeof action==="function"){e.preventDefault();action()}
  };
  document.addEventListener("visibilitychange",resume,{signal});
  window.addEventListener("resize",()=>{lastPaint=-Infinity;draw()},{signal});
  window.addEventListener("lifeos-data-changed",refresh,{signal});
  window.addEventListener("storage",e=>{
    if(e.key==="lifeos-change-at")refresh();
  },{signal});
  go(index);
}
function loWrapped(year=yearOf()){
  if(!Number.isInteger(+year)||+year<2000||+year>+todayIso().slice(0,4))return;
  return present(+year);
}
function loWeekly(open=true, mon=lastMonday()){
  if(!open)return close();
  if(!/^\d{4}-\d\d-\d\d$/.test(mon)||mon>lastMonday()||dow(mon)!==0)return;
  return present(mon);
}
