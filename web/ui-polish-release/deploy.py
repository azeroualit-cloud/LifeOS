"""Publish only the audited LifeOS web UI, preserving the active Worker code and bindings."""
from email.parser import BytesParser
import email.policy
import hashlib, importlib.util, json, os, re, subprocess, sys, tempfile, time
from pathlib import Path
from urllib.request import Request, urlopen

HERE=Path(__file__).resolve().parent
SCOPE='https://api.cloudflare.com/client/v4/accounts/1728c3b1b852eb6285646842db7256de/workers/scripts/lifeos'
DEPLOY_BASE='c1ca1d39-ecdf-48da-af6a-0c19ceb45f9a'
HTML_BASE='413964a3941349d6aed202d7427cd3bfaea464e18ed796bb497c21b2cac629d2'
REVISION='lifeos-web-ui-polish-20261220'

def importer(path,name):
    spec=importlib.util.spec_from_file_location(name,path)
    module=importlib.util.module_from_spec(spec);spec.loader.exec_module(module)
    return module
helper=importer(HERE.parent.parent/'scripts'/'deploy-lifeos-61.py','lifeos_helpers')
transform=importer(HERE/'transforms.py','lifeos_polish').transform
def fail(text):
    raise RuntimeError(text)
def check(test,text):
    if not test: fail(text)
def sha(data):
    return hashlib.sha256(data).hexdigest()
def api(path, method='GET', payload=None, mime=None):
    token=os.environ.get('CLOUDFLARE_API_TOKEN','').strip()
    check(token,'Cloudflare secret is unavailable.')
    headers={'Authorization':'Bearer '+token}
    if mime: headers['Content-Type']=mime
    req=Request(SCOPE+path,data=payload,method=method,headers=headers)
    with urlopen(req,timeout=60) as res:
        data=res.read()
        if path=='/content/v2': return data,res.headers
        body=json.loads(data)
        check(body.get('success'),'Cloudflare rejected the requested operation.')
        return body['result']
def active():
    versions=api('/deployments')['deployments'][0]['versions']
    check(len(versions)==1 and float(versions[0]['percentage'])==100,'Site traffic is split; stopping.')
    return versions[0]['version_id']
def latest():
    return api('/versions')['items'][0]['id']
def app_range(data):
    hits=list(re.finditer(rb'\b(?:var|let|const)\s+APP_HTML\s*=\s*',data))
    if not hits: return None
    check(len(hits)==1,'APP_HTML appears multiple times in one module.')
    start=hits[0].end()
    check(data[start:start+1]==b'"','APP_HTML is not a JSON string.')
    end=start+1
    while end<len(data) and data[end]!=34:
        end+=2 if data[end]==92 else 1
    check(end<len(data),'Invalid APP_HTML delimiter.')
    return start,end+1
def check_syntax(entry,parts,html):
    with tempfile.TemporaryDirectory() as d:
        path=Path(d)/'entry.mjs'
        path.write_bytes(next(data for name,_,data in parts if name==entry))
        check(subprocess.run(['node','--check',str(path)],capture_output=True).returncode==0,'Worker syntax check failed.')
        for i,body in enumerate(re.findall(r'<script\b[^>]*>(.*?)</script\s*>',html,flags=re.S|re.I),1):
            path.write_text(body,encoding='utf-8')
            check(subprocess.run(['node','--check',str(path)],capture_output=True).returncode==0,'Inline script syntax failed: '+str(i))
def sign(parts):
    return sorted((name,sha(data)) for name,_,data in parts)
def platform_bindings(settings):
    names=[b.get('name') for b in settings['bindings']]
    check(all(names) and len(names)==len(set(names)),'Binding names are ambiguous.')
    check(any(b.get('type')=='d1' and b.get('name')=='DB' and b.get('id')==helper.DATABASE for b in settings['bindings']),
          'The database binding is not the expected existing LifeOS DB.')
    return names
def promote(version):
    meta={'strategy':'percentage','versions':[{'version_id':version,'percentage':100}]}
    api('/deployments','POST',json.dumps(meta).encode(),'application/json')
def verify(expected,tries=6):
    for _ in range(tries):
        if active()==expected:return True
        time.sleep(2)
    return False

def main():
    check(active()==latest()==DEPLOY_BASE,'Production changed since the audit; no deployment attempted.')
    settings=api('/settings')
    names=platform_bindings(settings)
    entry,original=helper.modules(*api('/content/v2'))
    target=[(n,bounds) for n,kind,data in original
            if ('javascript' in kind or n.endswith(('.mjs','.js'))) and (bounds:=app_range(data))]
    check(len(target)==1,'Could not uniquely locate site UI.')
    module,(start,end)=target[0]
    source=next(data for name,_,data in original if name==module)
    base=json.loads(source[start:end])
    check(sha(base.encode())==HTML_BASE,'Live HTML differs from the audited source.')
    revised=transform(base)
    check(REVISION in revised and 'id="os-release"' in revised and revised!=base,'Release markers missing.')
    check(sha(revised.encode())==os.environ.get('LIFEOS_TESTED_HTML_SHA'),'Build does not match the candidate tested in Chromium.')
    encoded=json.dumps(revised,ensure_ascii=True).encode()
    changed=source[:start]+encoded+source[end:]
    candidate=[(n,k,changed if n==module else data) for n,k,data in original]
    check_syntax(entry,candidate,revised)
    check(active()==latest()==DEPLOY_BASE,'Web deployment changed during preparation.')
    metadata={key:settings[key] for key in ('compatibility_date','compatibility_flags','limits','placement') if key in settings}
    metadata.update(main_module=entry,bindings=[{'type':'inherit','name':n} for n in names])
    if any(b.get('type')=='assets' for b in settings['bindings']): metadata['keep_assets']=True
    raw,mime=helper.multipart([('metadata','application/json',json.dumps(metadata).encode()),*candidate])
    new=api('/versions?bindings_inherit=strict','POST',raw,mime)['id']
    check(new and new!=DEPLOY_BASE,'Platform did not stage a new web version.')
    check(active()==DEPLOY_BASE and latest()==new,'Site changed concurrently before activation.')
    staged_entry,staged=helper.modules(*api('/content/v2'))
    check(staged_entry==entry and sign(staged)==sign(candidate),'Staged code differs from the tested payload.')
    info=api('/versions/'+new)
    version_bindings=info.get('resources',{}).get('bindings')
    if version_bindings is not None:
        check(sorted(x['name'] for x in version_bindings)==sorted(names),'Staged bindings differ from production.')
    check(active()==DEPLOY_BASE and latest()==new,'Site changed concurrently before activation.')
    try:
        promote(new)
        check(verify(new),'Cloudflare did not confirm the new active version.')
        print('LIFEOS_WEB_RELEASE_OK active='+new+' previous='+DEPLOY_BASE+' html='+sha(revised.encode()))
    except Exception:
        if active()==new:
            promote(DEPLOY_BASE)
            check(verify(DEPLOY_BASE),'Rollback was attempted but could not be verified.')
            print('LIFEOS_WEB_ROLLBACK_OK active='+DEPLOY_BASE)
        raise
if __name__=='__main__':
    try: main()
    except Exception as e:
        print('::error::LifeOS web publish stopped: '+type(e).__name__+' '+str(getattr(e,'code',''))+((' '+str(e)) if type(e) is RuntimeError else ''))
        sys.exit(1)
