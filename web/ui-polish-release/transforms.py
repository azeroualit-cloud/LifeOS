"""Presentation-only patch, guarded by the audited production HTML hash."""
from pathlib import Path
import importlib.util
import re
HERE=Path(__file__).resolve().parent

def once(s, old, new):
    if s.count(old)!=1:
        raise RuntimeError('Unexpected web UI anchor: '+old[:60])
    return s.replace(old,new,1)

def motion(html):
    s=html
    s=once(s,'<span>⌕ Cerca</span> <small>${label}</small>',
        '<span class="rp-search-label"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" aria-hidden="true"><circle cx="10.5" cy="10.5" r="6.25"/><path d="m15.4 15.4 4.2 4.2"/></svg><span>Cerca</span></span><small>${label}</small>')
    s=once(s,'<span>${title}</span><strong>${value}</strong></button>',
        '<span>${title}</span><strong data-rp-odo="${key}" data-rp-month="${day.slice(0,7)}">${value}</strong></button>')
    s=once(s,'</svg></button>` : `<button class="os-task-delete"',
        '</svg><span class="rp-swipe-label" aria-hidden="true">${waiting ? "Da fare" : "In attesa"}</span></button>` : `<button class="os-task-delete"')
    s=once(s,'      let osDrag = null;', (HERE/'task-motion.js').read_text() + '      let osDrag = null;')
    s=once(s,'''        if (!handle || (e.pointerType === "mouse" && e.button !== 0) || life.busy) return;
        const row = handle.closest("[data-life-drag-row]");
        osDrag = {
          handle,''','''        if (osDrag || !e.isPrimary || !handle || (e.pointerType === "mouse" && e.button !== 0) || life.busy) return;
        const row = handle.closest("[data-life-drag-row]");
        osDrag = {
          handle, pointer:e.pointerId, startOrder:osTodoOrderIds(row.parentElement).join(","),''')
    s=once(s,'''        if (!osDrag) return;
        const d = osDrag;
        if (Math.abs''','''        if (osDrag?.pointer !== e.pointerId) return;
        const d = osDrag;
        if (Math.abs''')
    s=once(s,'''          at.parentElement.insertBefore(
            d.row,
            e.clientY < midpoint ? at : at.nextSibling,
          );''','''          rpMoveRow(d.row,e.clientY < midpoint ? at : at.nextSibling);''')
    s=once(s,'''      document.addEventListener("pointercancel", () => {
        if (osDrag) {''','''      document.addEventListener("pointercancel", (e) => {
        if (osDrag?.pointer === e.pointerId) {''')
    s=once(s,'''        if (!osDrag) return;
        const d = osDrag;
        osDrag = null;''','''        if (osDrag?.pointer !== e.pointerId) return;
        const d = osDrag;
        osDrag = null;''')
    s=once(s,'''        osCommitOrder(d.category, ids);
      });''','''        if (ids.join(",") !== d.startOrder) osCommitOrder(d.category, ids);
      });''')
    s=once(s,'''          life.routineRevision++;
          document.getElementById("today").innerHTML = osToday();
          life.routineQueue = life.routineQueue
            .then(() => osRequest("setRoutineCheck", { id, checked, day, habitAt: at / 1000 }))
            .catch(osError)''','''          life.routineRevision++;
          const clickedRevision = life.routineRevision;
          let confirmed = false;
          document.getElementById("today").innerHTML = osToday();
          life.routineQueue = life.routineQueue
            .then(() => osRequest("setRoutineCheck", { id, checked, day, habitAt: at / 1000 }))
            .then(result => { confirmed = !result?.queued; })
            .catch(osError)''')
    s=once(s,'''                  life.data = fresh;
                  renderLifeOS();
                }
              }
            })
            .catch(osError);''','''                  life.data = fresh;
                  renderLifeOS();
                  if (confirmed && checked && clickedRevision === revision && renderedHabitDay111 === day && state.view==="today")
                    rpDrawRoutine(id);
                }
              }
            })
            .catch(osError);''')
    s=once(s,'''<h2>${first.toLocaleDateString("it-IT", { month: "long", year: "numeric", timeZone: "UTC" })}</h2><button data-life-month="1"''','''<h2><select class="rp-month" aria-label="Mese del calendario">${Array.from({length:12},(_,i)=>`<option value="${i+1}" ${i+1===month?"selected":""}>${new Date(Date.UTC(year,i,1)).toLocaleDateString("it-IT",{month:"long",year:"numeric",timeZone:"UTC"})}</option>`).join("")}</select></h2><button data-life-month="1"''')
    s=once(s,'''button,.os-drag-handle,.os-category-tabs,.finance-tabs,.chart-scroll,.os-routine-items,.modal-wrap''','''button,.os-drag-handle,.os-category-tabs,.finance-tabs,.chart-scroll,.os-routine-items,.modal-wrap,.os-release,.rp-swipe-open''')
    s=once(s,'if (!window.loWeeklyDue(d, seen)) return;','if (!window.loWeeklyDue(d, seen) || document.querySelector("#os-release[open],.lo-action-confirm[open],.modal-wrap:not(.hidden)")) return;')
    return s

def transform(html):
    source=motion(html)
    spec=importlib.util.spec_from_file_location('lifeos_release_forms',HERE/'forms-release.py')
    module=importlib.util.module_from_spec(spec);spec.loader.exec_module(module)
    source=module.transform(source)
    styles=(HERE/'polish.css').read_text()
    script=(HERE/'polish.js').read_text()
    carousel=(HERE/'release-carousel.html').read_text()
    return once(source,'</body>','\n<style id="lifeos-web-ui-polish-20261220">'+styles+'</style>'+carousel+'\n<script>'+script+'</script>\n</body>')

if __name__=='__main__':
    import sys
    Path(sys.argv[2]).write_text(transform(Path(sys.argv[1]).read_text()),encoding='utf-8')
