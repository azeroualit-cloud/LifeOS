"""Activate the shared layout system without altering the current web features."""
import importlib.util
from pathlib import Path
import sys
HERE=Path(__file__).resolve().parent

def module(file,name):
    spec=importlib.util.spec_from_file_location(name,HERE/file)
    out=importlib.util.module_from_spec(spec);spec.loader.exec_module(out)
    return out

def transform(html):
    layout=module('layout.py','lo_layout').transform(module('toolbar.py','lo_toolbar').transform(html))
    finance=module('trend.py','lo_trend').transform(layout)
    return module('nutrition.py','lo_nutrition').transform(finance)

if __name__=='__main__':
    if len(sys.argv)==3:
        src,out=map(Path,sys.argv[1:])
        out.write_text(transform(src.read_text()),encoding='utf-8')
    else:
        deploy=module('../deploy.py','lo_deploy_existing')
        deploy.DEPLOY_BASE='9635f459-191f-4a5e-8042-6e137f7bc6ce'
        deploy.HTML_BASE='9f270aea72b2fd82057e01be7e5c30ddfd6cdfcbef1fc7a245b56b6e8525c44f'
        deploy.REVISION='lifeos-shared-layout-20261220'
        deploy.transform=transform
        try:
            deploy.main()
        except Exception as e:
            print('::error::LifeOS responsive layout stopped: '+type(e).__name__+' '+str(getattr(e,'code',''))+((' '+str(e)) if type(e) is RuntimeError else ''))
            sys.exit(1)
