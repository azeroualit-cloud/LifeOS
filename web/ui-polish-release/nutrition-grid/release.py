"""Guarded production rollout for the browser-tested Diary-only transform."""
import importlib.util
from pathlib import Path
import sys
import grid

HERE=Path(__file__).resolve().parent
spec=importlib.util.spec_from_file_location('lo_release',HERE.parent/'deploy.py')
deploy=importlib.util.module_from_spec(spec);spec.loader.exec_module(deploy)
deploy.DEPLOY_BASE='bcf590b7-d2e2-4e88-a388-ab65aba2f89e'
deploy.HTML_BASE=grid.BASE_SHA
deploy.REVISION='lifeos-nutrition-diario-grid'
deploy.transform=grid.transform
if __name__=='__main__':
    try: deploy.main()
    except Exception as e:
        print('::error::LifeOS Diary grid rollout stopped: '+type(e).__name__+' '+str(getattr(e,'code',''))+((' '+str(e)) if type(e) is RuntimeError else ''))
        sys.exit(1)
