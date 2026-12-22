"""Prevent a detached/replaced task row from committing a stale drag order."""
def patch(page):
    def once(old,new):
        nonlocal page
        if page.count(old)!=1:raise ValueError('Task drag lifecycle anchor: '+old[:60])
        page=page.replace(old,new)
    once('      let osDrag = null;\n      document.addEventListener("pointerdown", (e) => {\n        const handle = e.target.closest("[data-life-drag-handle]");', '''      let osDrag = null;
      function osDragCurrent(d){
        return !!d?.row.isConnected && !!d.handle.isConnected && d.row.parentElement===d.parent &&
          state.view==="tasks" && life.category===d.category && d.handle.closest("[data-life-drag-row]")===d.row;
      }
      function osCancelDrag(restore,focus=false){
        const d=osDrag;if(!d)return;osDrag=null;
        d.row.classList.remove("is-dragging");
        if(d.handle.hasPointerCapture?.(d.pointer)){try{d.handle.releasePointerCapture(d.pointer);}catch{}}
        if(restore&&osDragCurrent(d)){
          renderLifeOS();
          if(focus)document.querySelector('[data-life-drag-handle="'+d.row.dataset.lifeDragRow+'"]')?.focus();
        }
      }
      document.addEventListener("pointerdown", (e) => {
        if(osDrag&&!osDragCurrent(osDrag))osCancelDrag(false);
        const handle = e.target.closest("[data-life-drag-handle]");''')
    once('          handle, pointer:e.pointerId, startOrder:osTodoOrderIds(row.parentElement).join(","),','          handle, parent:row.parentElement, pointer:e.pointerId, startOrder:osTodoOrderIds(row.parentElement).join(","),')
    once('        handle.setPointerCapture(e.pointerId);\n        e.preventDefault();','        try{handle.setPointerCapture(e.pointerId);}catch{osCancelDrag(false);return;}\n        e.preventDefault();')
    once('        const d = osDrag;\n        if (Math.abs(e.clientY - d.startY) > 5)', '        const d = osDrag;\n        if(!osDragCurrent(d)){osCancelDrag(false);return;}\n        if (Math.abs(e.clientY - d.startY) > 5)')
    once('''      document.addEventListener("pointercancel", (e) => {
        if (osDrag?.pointer === e.pointerId) {
          osDrag.row.classList.remove("is-dragging");
          osDrag = null;
          renderLifeOS();
        }
      });''','''      document.addEventListener("pointercancel", (e) => {
        if(osDrag?.pointer===e.pointerId)osCancelDrag(true);
      });
      document.addEventListener("lostpointercapture",e=>{
        if(osDrag?.pointer===e.pointerId&&!osDragCurrent(osDrag))osCancelDrag(false);
      });''')
    once('''        const d = osDrag;
        osDrag = null;
        d.row.classList.remove("is-dragging");
        if (!d.active) return;
        const ids = osTodoOrderIds(d.row.parentElement);''','''        const d = osDrag;
        if(!osDragCurrent(d)){osCancelDrag(false);return;}
        osDrag = null;
        d.row.classList.remove("is-dragging");
        if (!d.active) return;
        const ids = osTodoOrderIds(d.parent);''')
    once('''      document.addEventListener("keydown", (e) => {
        const handle = e.target.closest("[data-life-drag-handle]");''','''      document.addEventListener("keydown", (e) => {
        if(e.key==="Escape"&&osDrag){e.preventDefault();osCancelDrag(true,true);return;}
        const handle = e.target.closest("[data-life-drag-handle]");''')
    return page
