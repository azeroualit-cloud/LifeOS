"""Guarded production rollout for the browser-tested wide Diary transform."""
import importlib.util
from pathlib import Path
import sys
import wide

HERE=Path(__file__).resolve().parent
spec=importlib.util.spec_from_file_location('lo_release',HERE.parent/'deploy.py')
deploy=importlib.util.module_from_spec(spec);spec.loader.exec_module(deploy)
deploy.DEPLOY_BASE='40c92cb3-aada-477c-8767-8d9f90456a66'
deploy.HTML_BASE='811a2d7973b98066ef3b48ee84d91e11e3538ba9b13ef249acf367714634fbfb'
deploy.REVISION='--lo-nut-progress-rail'
deploy.transform=wide.transform
if __name__=='__main__':
    try: deploy.main()
    except Exception as e:
        print('::error::LifeOS wide Diary rollout stopped: '+type(e).__name__+' '+str(getattr(e,'code',''))+((' '+str(e)) if type(e) is RuntimeError else ''))
        sys.exit(1)
