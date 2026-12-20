      const rpMotion = matchMedia("(prefers-reduced-motion: reduce)");
      const rpRowMotion = new WeakMap();
      function rpMoveRow(row, before) {
        if(row===before||row.nextSibling===before)return;
        const parent=row.parentElement;
        if(rpMotion.matches||!row.animate){parent.insertBefore(row,before);return}
        const first=[...parent.children].filter(x=>x!==row&&x.matches("[data-life-drag-row]"))
          .map(x=>[x,x.getBoundingClientRect()]).filter(([,r])=>r.bottom>=0&&r.top<innerHeight);
        parent.insertBefore(row,before);
        for(const [el] of first)rpRowMotion.get(el)?.cancel();
        const deltas=first.map(([el,r])=>[el,r.top-el.getBoundingClientRect().top]);
        for(const [el,y] of deltas)if(Math.abs(y)>=1)rpRowMotion.set(el,el.animate([{translate:`0 ${y}px`},{translate:"0 0"}],
          {duration:150,easing:"cubic-bezier(.2,.8,.25,1)"}));
      }
      function rpDrawRoutine(id){
        const pill=document.querySelector('#today [data-life-routine="'+id+'"][aria-pressed=true]');
        if(!pill||rpMotion.matches)return;
        const mark=[...pill.children].find(x=>x.getAttribute("aria-hidden")==="true"&&x.textContent.trim()==="✓");
        if(!mark)return;
        mark.classList.add("rp-draw");
        mark.innerHTML='<svg viewBox="0 0 16 16" aria-hidden="true"><path d="m3 8 3.2 3.1L13 4.5" pathLength="1" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"/></svg>';
      }
      let rpSwipe=null,rpSuppress=null;
      document.addEventListener("pointerdown",e=>{
        if(e.pointerType!=="touch"||!e.isPrimary||life.busy)return;
        const row=e.target.closest("#tasks .os-task-title")?.closest("[data-life-drag-row]");
        if(row?.querySelector(".os-wait"))rpSwipe={row,pointer:e.pointerId,x:e.clientX,y:e.clientY};
      });
      document.addEventListener("pointercancel",e=>{if(rpSwipe?.pointer===e.pointerId)rpSwipe=null});
      document.addEventListener("pointerup",e=>{
        if(rpSwipe?.pointer!==e.pointerId)return;
        const {row,x,y}=rpSwipe;rpSwipe=null;
        const dx=e.clientX-x,dy=Math.abs(e.clientY-y);
        if(!row.isConnected||Math.abs(dx)<52||Math.abs(dx)<1.7*dy)return;
        if(dx>0&&!row.classList.contains("rp-swipe-open"))return;
        document.querySelectorAll(".rp-swipe-open").forEach(other=>other.classList.remove("rp-swipe-open"));
        if(dx<0)row.classList.add("rp-swipe-open");
        rpSuppress={row,until:performance.now()+400};
      });
      document.addEventListener("click",e=>{
        if(rpSuppress?.row===e.target.closest("[data-life-drag-row]")&&performance.now()<rpSuppress.until&&e.target.closest(".os-task-title")){
          e.preventDefault();e.stopImmediatePropagation();
        }
      },true);
      document.addEventListener("change",async e=>{
        if(!e.target.matches("#calendar .rp-month"))return;
        const [year,current]=life.month.split("-").map(Number),month=Number(e.target.value);
        if(!Number.isInteger(month)||month<1||month>12||month===current)return;
        life.month=year+"-"+String(month).padStart(2,"0");
        life.selected=null;life.creatingEvent=false;life.editingEvent=null;
        await loadLifeOS();
        if(state.view==="calendar")document.querySelector("#calendar .rp-month")?.focus({preventScroll:true});
      });
