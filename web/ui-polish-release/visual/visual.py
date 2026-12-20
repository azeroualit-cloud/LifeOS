"""Small web-only visual hotfix. Reuses the tested staged activation and rollback."""
from pathlib import Path
import importlib.util
import sys
HERE=Path(__file__).resolve().parent

def module(file,name):
    spec=importlib.util.spec_from_file_location(name,HERE/file)
    out=importlib.util.module_from_spec(spec);spec.loader.exec_module(out)
    return out

def transform(html):
    revised=module('calendar.py','lo_calendar_visual').transform(module('task.py','lo_task_visual').transform(html))
    end=revised.rfind('</body>')
    if end<0: raise RuntimeError('Missing document end')
    return revised[:end]+'<style id="lifeos-shift-tools-visual-hotfix">'+(HERE/'shifts.css').read_text()+'</style>\n'+revised[end:]

if __name__=='__main__':
    if len(sys.argv)==3:
        src,out=map(Path,sys.argv[1:])
        out.write_text(transform(src.read_text()),encoding='utf-8')
    else:
        deploy=module('../deploy.py','lo_deploy_existing')
        deploy.DEPLOY_BASE='882444b9-3ccd-4e68-8c6d-21f847499bd2'
        deploy.HTML_BASE='651c2bf77f616e404938e93380e064dd36bdaba2620f9feb7c7df645cf40a2b9'
        deploy.REVISION='lifeos-task-visual-hotfix-20261220'
        deploy.transform=transform
        try:
            deploy.main()
        except Exception as e:
            print('::error::LifeOS visual hotfix stopped: '+type(e).__name__+' '+str(getattr(e,'code',''))+((' '+str(e)) if type(e) is RuntimeError else ''))
            sys.exit(1)
