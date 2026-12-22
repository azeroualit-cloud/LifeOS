"""Single-site presentation patch. Build locally by default. No D1 operations."""
import argparse
import hashlib
import json
import os
from pathlib import Path
import re
import runpy
import tomllib
import urllib.request

ROOT=Path(__file__).resolve().parents[1]
WEB=ROOT/'web'
LOCAL=WEB/'local-preview'
BASE='465536e3b61d5722906bff88e3778cc2f24468cf1d26f3c269ca8f91baaf785a'
MARKER='life-floating-1222'
LIVE='e6dee1defd8703f07a8071127149aaa5ca9d909ea631b5210b2b41cb6ba72f6c'
VERIFIED='d1772b1884a714147a521edd92006c7409e48ca87a4c62a3257abe8d230a2559'

def release_notes(page):
    old='const releaseId = "web-ui-2026-12-20";'
    if page.count(old)!=1:raise ValueError('Unexpected notes')
    start=page.index('const notes = [',page.index(old))
    end=page.index('const dialog = document.getElementById("os-release")',start)
    notes=[
        dict(title='Integratori nel diario',copy='Quando cambi il numero di capsule, il diario ricalcola anche i minerali delle vecchie voci. Le percentuali usano i tuoi obiettivi.',demo=['2 capsule','→','3 capsule']),
        dict(title='Avvisi di spesa',copy='Scegli una categoria dal tuo elenco. Se attivi due soglie identiche, LifeOS ti avvisa. Puoi mantenere separato il confronto con l’andamento.',demo=['Benzina','Soglia fissa','Andamento']),
        dict(title='Numeri più facili da seguire',copy='In dashboard scorrono solo le cifre che cambiano. Con Movimento ridotto i valori si aggiornano subito.',demo=['124,50 €','→','124,70 €'])]
    return page[:start].replace(old,'const releaseId = "web-ui-2026-12-22";')+'const notes = '+json.dumps(notes,ensure_ascii=False)+';\n        '+page[end:]

def digest(text):
    return hashlib.sha256(text.encode()).hexdigest()

def patch(page):
    if MARKER in page:
        return page
    assets=WEB/'ui/site-effects'
    vendor=WEB/'mock/vendor'
    styles=(assets/'effects.css').read_text(encoding='utf8')
    logic=(assets/'effects.js').read_text(encoding='utf8')
    credits='\n'.join((vendor/file).read_text(encoding='utf8') for file in ('tegaki-LICENSE.txt','Caveat-OFL.txt'))
    pen=(vendor/'tegaki.js').read_text(encoding='utf8')
    if page.count('</head>')!=1 or not page.rstrip().endswith('</html>'):
        raise ValueError('Unexpected page')
    page=page.replace('</head>',f'<style id="{MARKER}">{styles}</style>\n</head>')
    before,closing,after=page.rpartition('</body>')
    if not closing or '*/' in credits:
        raise ValueError('Unexpected HTML or license')
    bundle=('/*!\n'+credits+'\n*/\n'+pen).replace('</script',r'<\/script')
    return before+'<script>\n'+bundle+'\n</script>\n<script>\n'+logic+'\n</script>\n'+closing+after

def page_range(source):
    matches=list(re.finditer(r'\b(?:var|const|let)\s+APP_HTML\s*=\s*',source))
    if len(matches)!=1:
        raise ValueError('Ambiguous APP_HTML')
    start=matches[0].end()
    page,length=json.JSONDecoder().raw_decode(source[start:])
    return start,start+length,page

def main():
    parser=argparse.ArgumentParser()
    parser.add_argument('--publish',metavar='TESTED_SHA256')
    args=parser.parse_args()
    base=(LOCAL/'source.html').read_bytes().decode()
    if digest(base)!=BASE:raise ValueError('Different starting page')
    if digest(patch(base))!=LIVE:raise ValueError('Previous release changed')
    migrate=runpy.run_path(str(ROOT/'scripts/site-preview1221.py'))['patch_page']
    result=patch(migrate(base))
    if args.publish and digest(result)!=VERIFIED:raise ValueError('Unverified release')
    result=release_notes(result)
    if any(key in result for key in ['preview-tools','window.previewData','preview-1221','window.previewGuide']):
        raise ValueError('Preview code in production')
    if not args.publish:
        original=(LOCAL/'original.html').read_text(encoding='utf8')
        if "connect-src 'none'" not in original:raise ValueError('Missing offline safeguards')
        offline_result=release_notes(patch(migrate(original)))
        if "connect-src 'none'" not in offline_result:raise ValueError('Missing offline safeguards')
        # Complete both builds and validations before replacing either last-good artifact.
        release_bytes,test_bytes=result.encode(),offline_result.encode()
        (LOCAL/'site-release.html').write_bytes(release_bytes)
        (LOCAL/'site-test.html').write_bytes(test_bytes)
        print('Candidate',digest(result))
        return
    if digest(result)!=args.publish or (LOCAL/'site-release.html').read_bytes()!=result.encode():
        raise ValueError('Candidate changed')
    token=os.environ.get('CLOUDFLARE_API_TOKEN')
    if not token:
        config=tomllib.loads((Path.home()/'.wrangler/config/default.toml').read_text())
        token=config.get('oauth_token') or config['api_token']
    os.environ['CLOUDFLARE_API_TOKEN']=token
    os.environ.pop('LIFEOS_ALLOW_LATEST_UPLOAD',None)
    helper=runpy.run_path(str(ROOT/'scripts/deploy-expense-split109.py'))
    deployment=helper['load']('site','deploy-unified-activities.py')
    deployment.helpers.WORKERS=['lifeos']
    deployment.active_module=helper['page_module']
    def transform(source):
        start,end,page=page_range(source)
        if page==result:return source
        if digest(page)!=VERIFIED:raise ValueError('Unreviewed live changes')
        return source[:start]+json.dumps(result,ensure_ascii=True)+source[end:]
    deployment.transform=transform
    url='https://api.cloudflare.com/client/v4/accounts/'+deployment.helpers.ACCOUNT+'/workers/scripts/lifeos/'
    def read(path):
        req=urllib.request.Request(url+path,headers={'Authorization':'Bearer '+token})
        with urllib.request.urlopen(req,timeout=60) as response:
            if path=='content/v2':return deployment.helpers.modules(response.read(),response.headers)
            return json.load(response)['result']
    def verify():
        versions=read('deployments')['deployments'][0]['versions']
        latest=read('versions')['items'][0]['id']
        if [v['version_id'] for v in versions]!=[latest]:raise ValueError('Unexpected active version')
        entry,parts=read('content/v2')
        module=deployment.active_module(entry,parts)
        live=next(b.decode() for n,_,b in parts if n==module)
        if page_range(live)[2]!=result:raise ValueError('Live HTML mismatch')
        print('Active lifeos version',latest,'HTML',digest(result))
    deployment.main(post_verification=verify,label='SITE_EFFECTS_VERIFIED',verification_delay=4)

if __name__=='__main__':main()
