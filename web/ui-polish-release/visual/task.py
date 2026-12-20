"""Presentation-only task editor adjustments for the existing life-form controls."""
from pathlib import Path
import re
HERE=Path(__file__).resolve().parent

def once(source,old,new):
    if source.count(old)!=1:
        raise RuntimeError('Unexpected task editor anchor: '+old[:60])
    return source.replace(old,new,1)

def transform(html):
    start=html.index("      function osOpenTask(id) {")
    end=html.index("      /**",start+20)
    s=html[start:end]
    s=once(s,'class="modal os-dialog"','class="modal os-dialog lo-task-sheet"')
    s=once(s,'aria-label="Chiudi">×</button>','aria-label="Chiudi"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" aria-hidden="true"><path d="m6 6 12 12M18 6 6 18"/></svg></button>')
    s=once(s,'<span class="lo-form-float"><input name="title"','<span class="lo-task-well"><input name="title"')
    s=once(s,'"><span>Titolo *</span></span></label>','"><span class="lo-task-caption">Titolo *</span></span></label>')
    s=once(s,'<label>Categoria *<select name="list_kind"','<label class="wide"><span class="lo-task-well lo-task-choice"><span class="lo-task-caption">Categoria *</span><select name="list_kind"')
    s=once(s,'.join("")}</select></label>','.join("")}</select><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m6 9 6 6 6-6"/></svg></span></label>')
    icon='<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="4" y="6" width="16" height="14" rx="2"/><path d="M8 4v4m8-4v4M4 10h16"/></svg>'
    for title,name in [('In calendario','scheduled_date'),('Scadenza','due_date')]:
        a='<label>'+title+'<input type="date" name="'+name+'" value="${osSafe(t?.'+name+' || "")}"></label>'
        b='<label><span class="lo-task-well lo-task-date"><span class="lo-task-caption">'+title+'</span><input type="date" name="'+name+'" value="${osSafe(t?.'+name+' || "")}">'+icon+'</span></label>'
        s=once(s,a,b)
    s=once(s,'<label class="wide">Note<textarea name="notes" maxlength="1000">${osSafe(t?.notes || "")}</textarea></label>',
      '<label class="wide"><span class="lo-task-well lo-task-notes"><span class="lo-task-caption">Note</span><textarea name="notes" maxlength="1000">${osSafe(t?.notes || "")}</textarea></span></label>')
    html=html[:start]+s+html[end:]
    body_end=html.rfind('</body>')
    if body_end<0 or '</html>' not in html[body_end:]: raise RuntimeError('Missing document end')
    return html[:body_end]+'\n<style id="lifeos-task-visual-hotfix-20261220">'+(HERE/'task.css').read_text()+'</style>\n'+html[body_end:]
