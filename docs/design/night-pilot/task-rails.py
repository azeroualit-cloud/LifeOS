"""Exact-sandbox transform: replace legacy task row/control geometry at its owner."""
from pathlib import Path
import sys
RULES=Path(__file__).with_name('task-rails.css').read_text()

def transform(html):
    stylesheet='</style>'
    start=html.index('<style id="lifeos-shared-layout-20261220">')
    finish=html.index(stylesheet,start)
    if 'lifeos-task-rails-20261221' in html: raise ValueError('Task rails already installed')
    # Remove obsolete widths from their source declarations rather than stack artificial selectors.
    changes={
      'grid-template-columns:26px minmax(0,1fr) 40px;gap:10px;min-height:48px;padding:2px 0;':'',
      '#tasks .t99-list .os-task.os-task-event{grid-template-columns:26px minmax(0,1fr)}':'',
      'position:absolute;left:0;top:50%;transform:translateY(-50%);width:24px;min-width:24px;height:36px;opacity:0;pointer-events:none;':'',
      '#tasks .t99-list.is-reordering .os-task:has(.os-drag-handle){grid-template-columns:24px 26px minmax(0,1fr) 40px}':'',
      '#tasks .t99-list.is-reordering .os-drag-handle{position:static;transform:none;opacity:1;pointer-events:auto}':'',
      'width:22px;min-width:22px;height:22px;min-height:22px;border:1.5px solid var(--a-task);justify-self:center':'justify-self:center',
      '#tasks .t99-list .os-drag-handle{opacity:.35;pointer-events:auto;width:18px;min-width:18px;left:-6px}':'',
      '#tasks .t99-list .os-task{padding-left:14px}':'',
      '#tasks .t99-list .os-task.done{grid-template-columns:26px minmax(0,1fr) 40px}':'',
    }
    for old,new in changes.items():
        if html.count(old)!=1: raise ValueError(f'Unexpected legacy owner: {old}')
        html=html.replace(old,new,1)
    finish=html.index(stylesheet,html.index('<style id="lifeos-shared-layout-20261220">'))
    return html[:finish]+stylesheet+'\n<style id="lifeos-task-rails-20261221">\n'+RULES+'</style>'+html[finish+len(stylesheet):]

if __name__=='__main__':
    source,dest=map(Path,sys.argv[1:])
    dest.write_text(transform(source.read_text()))
