(() => {
  const reduced = matchMedia("(prefers-reduced-motion: reduce)");
  const today = document.getElementById("today");
  if (!today) return;
  let previous = new Map(), frame = 0, releaseOpened = false;
  function refresh() {
    frame = 0;
    if (state.view !== "today") { previous.clear(); return; }
    for (const node of today.querySelectorAll("[data-rp-odo]")) {
      if (node.dataset.rpPainted) continue;
      node.dataset.rpPainted = "1";
      const {rpOdo:key,rpMonth:month} = node.dataset, next = node.textContent;
      const old = previous.get(key);
      if (!/\d/.test(next)) { previous.delete(key); continue; }
      previous.set(key,{month,value:next});
      if (reduced.matches || !old || old.month!==month || old.value===next ||
          old.value.replace(/\d/g,"0")!==next.replace(/\d/g,"0")) continue;
      const spoken=document.createElement("span"), visual=document.createElement("span");
      spoken.className="rp-odo-exact";spoken.textContent=next;visual.setAttribute("aria-hidden","true");
      for (const [i,c] of [...next].entries()) {
        if (!/\d/.test(c)||c===old.value[i]) { visual.append(c);continue; }
        const unit=document.createElement("span"),track=document.createElement("span");
        unit.className="rp-odo-unit";track.className="rp-odo-track";
        for (const digit of [old.value[i],c]) {
          const el=document.createElement("span");el.textContent=digit;track.append(el);
        }
        unit.append(track);visual.append(unit);
      }
      node.replaceChildren(spoken,visual);
      setTimeout(()=>{if(node.isConnected)node.textContent=next},300);
    }
    if (!releaseOpened && life.data && globalThis.lifeOSLocalMode?.mode === "server" &&
        today.querySelector(".loSummary") && !document.querySelector(".modal-wrap:not(.hidden),dialog[open],#wrapped-reader,#os-event-editor,.n98-pop-box,.al9-dim.in") &&
        document.visibilityState === "visible") {
      document.dispatchEvent(new Event("lifeos:ready"));
      releaseOpened = !!document.getElementById("os-release")?.open;
    }
  }
  const schedule=()=>{if(!frame) frame=requestAnimationFrame(refresh)};
  new MutationObserver(schedule).observe(today,{childList:true,subtree:true,attributes:true,attributeFilter:["class"]});
  document.addEventListener("visibilitychange",schedule);
  schedule();
  reduced.addEventListener("change",e=>{
    if(!e.matches)return;
    for(const node of today.querySelectorAll(".rp-odo-exact")) node.parentElement.textContent=node.textContent;
    document.querySelectorAll(".rp-selection-ink,[data-life-drag-row]").forEach(node=>node.getAnimations?.().forEach(a=>a.cancel()));
  });

  const nav = document.querySelector(".nav");
  let activeNav = nav?.querySelector("button.active"), moving = null;
  if (nav) new MutationObserver(() => {
    const next = nav.querySelector("button.active");
    if (next === activeNav) return;
    const old = moving?.ink.getBoundingClientRect() || activeNav?.getBoundingClientRect();
    moving?.finish();
    activeNav = next;
    if (!old || !next || !next.offsetWidth || reduced.matches || !next.animate) return;
    const end = next.getBoundingClientRect();
    const ink=document.createElement("span");
    ink.className="rp-selection-ink";ink.setAttribute("aria-hidden","true");
    ink.style.setProperty("--rp-selection",getComputedStyle(next).backgroundColor);
    next.dataset.rpSelected="";next.append(ink);
    const previousBackground=next.style.getPropertyValue("background"), priority=next.style.getPropertyPriority("background");
    next.style.setProperty("background","transparent","important");
    const animation=ink.animate([
      {transformOrigin:"top left",transform:`translate(${old.left-end.left}px,${old.top-end.top}px) scale(${old.width/end.width},${old.height/end.height})`},
      {transformOrigin:"top left",transform:"none"}
    ],{duration:165,easing:"cubic-bezier(.2,.8,.25,1)"});
    function finish(){
      animation.cancel();ink.remove();delete next.dataset.rpSelected;
      if(previousBackground)next.style.setProperty("background",previousBackground,priority);else next.style.removeProperty("background");
      if(moving?.ink===ink)moving=null;
    }
    moving={ink,finish};
    animation.onfinish=finish;
  }).observe(nav,{subtree:true,attributes:true,attributeFilter:["class"]});
  reduced.addEventListener("change",e=>{if(e.matches)moving?.finish()});

  // Details already have disclosure semantics. Animate only the opened panel,
  // anchored under its own summary, without making its contents non-interactive.
  document.addEventListener("toggle",e=>{
    const d=e.target;
    if(reduced.matches||!d.open||!d.matches(".os-home-times,.budget-calculation,details[data-budget-panel]"))return;
    const body=[...d.children].filter(x=>x.tagName!=="SUMMARY").slice(0,4);
    for(const part of body)part.animate?.([{opacity:0,translate:"0 -4px"},{opacity:1,translate:"0 0"}],{duration:140,easing:"ease-out"});
  },true);
})();
