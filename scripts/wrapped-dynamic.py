"""Install isolated web Wrapped assets on the verified site."""
import hashlib
import json
from pathlib import Path
import runpy
import sys

scripts = Path(__file__).resolve().parent
base = '4923c8da21ef5cec918fe8ed061803849509ae275d7c00b0e39fbf9274b7425c'


def asset(name):
    return (scripts.parent / 'web' / name).read_text(encoding='utf8')


def transform(source):
    if hashlib.sha256(source.encode()).hexdigest() != base:
        raise ValueError('Unexpected web module')
    head, page, tail = runpy.run_path(str(scripts/'diary-web110.py'))['embedded'](source)
    start = page.index('const fdRomeDay = ')
    end = page.index('/**', start)
    page = page[:start] + asset('rome-dates.js') + page[end:]
    start = page.index('new Intl.DateTimeFormat(', page.index('function fdRomeIso('))
    end = page.index('.formatToParts(new Date(guess))', start)
    page = page[:start] + 'romeParts' + page[end:]
    css = page.index('<style id="lifeos-wrapped109-css">')
    banner = page.index('.w9-ban{', css)
    end_css = page.index('@media(prefers-reduced-motion', banner)
    end_js = page.index('</script>', page.index('<script id="lifeos-wrapped109-js">'))
    skin = '<template id="wrapped-skin">' + asset('wrapped-player.css') + '</template>'
    js = asset('wrapped.js').replace('/* PLAYER */', asset('wrapped-player.js'))
    page = (page[:css] + '<style>' + page[banner:end_css] + '</style>' + skin +
            '<script id="lifeos-wrapped109-js">' + js + page[end_js:])
    anchor = 'const data=await raw(method,args,options);'
    if page.count(anchor) != 1:
        raise ValueError('Unexpected transport')
    page = page.replace(anchor, anchor + '''
      if(/^(save|delete|update|edit|record|set|classify|change|remove|add|import|rename)/.test(method))
      {
        try { localStorage.setItem("lifeos-change-at",String(Date.now())); } catch {}
        dispatchEvent(new Event("lifeos-data-changed"));
      }''')
    return head + json.dumps(page) + tail


if __name__ == '__main__':
    if sys.argv[1:] not in (['--audit'], ['--publish']):
        sys.stdout.buffer.write(transform(Path(sys.argv[1]).read_bytes().decode()).encode())
    else:
        common = runpy.run_path(str(scripts/'deploy-expense-split109.py'))
        deploy = common['load']('wrapped_deploy', 'deploy-unified-activities.py')
        deploy.helpers.WORKERS = ['lifeos']
        deploy.active_module = common['page_module']
        deploy.transform = transform
        if sys.argv[1:] == ['--audit']:
            import os
            os.environ['LIFEOS_BACKEND_AUDIT_ONLY'] = '1'
        deploy.main(label='WRAPPED_DYNAMIC_VERIFIED', verification_delay=5)
