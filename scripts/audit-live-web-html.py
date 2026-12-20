"""Read-only live HTML retrieval. Only an encrypted copy and nonsecret release identifiers leave CI."""
import email.policy, hashlib, json, os, re, subprocess, sys
from email.parser import BytesParser
from pathlib import Path
from urllib.request import Request, urlopen

SCOPE = '/accounts/1728c3b1b852eb6285646842db7256de/workers/scripts/lifeos'
ROOT = 'https://api.cloudflare.com/client/v4'
def get(path):
    token = os.environ.get('CLOUDFLARE_API_TOKEN', '').strip()
    if not token:
        raise RuntimeError('Cloudflare access is not configured in Actions')
    with urlopen(Request(ROOT + SCOPE + path, headers={'Authorization': 'Bearer ' + token}), timeout=45) as r:
        return r.read(), dict(r.headers.items())
def result(path):
    value=json.loads(get(path)[0])
    if not value.get('success'):
        raise RuntimeError('Cloudflare audit request rejected')
    return value['result']
def active():
    versions=result('/deployments')['deployments'][0]['versions']
    if len(versions)!=1 or float(versions[0]['percentage'])!=100:
        raise RuntimeError('An active deployment is split across versions; no writes')
    return versions[0]['version_id']
def html_in_module(source):
    hits=list(re.finditer(rb'\b(?:var|let|const)\s+APP_HTML\s*=\s*',source))
    if not hits: return None
    if len(hits)!=1:
        raise RuntimeError('More than one APP_HTML in a module')
    start=hits[0].end()
    if source[start:start+1]!=b'"':
        raise RuntimeError('APP_HTML must be a JSON string')
    end=start+1
    while end<len(source) and source[end]!=34:
        end+=2 if source[end]==92 else 1
    value=json.loads(source[start:end+1]).encode()
    if b'</body>' not in value or b'</html>' not in value:
        raise RuntimeError('APP_HTML did not contain the website')
    return value
def parts(data,headers):
    kind=next((v for k,v in headers.items() if k.lower()=='content-type'),'')
    if not kind.startswith('multipart/'):
        return [data]
    msg=BytesParser(policy=email.policy.default).parsebytes(b'Content-Type: '+kind.encode()+b'\r\nMIME-Version: 1.0\r\n\r\n'+data)
    return [p.get_payload(decode=True) for p in msg.iter_parts() if 'javascript' in p.get_content_type() or (p.get_filename() or '').endswith(('.mjs','.js'))]
def main():
    current=active()
    latest=result('/versions')['items'][0]['id']
    if current!=latest:
        raise RuntimeError('Live and latest uploaded versions differ; refusing the legacy endpoint')
    data,headers=get('/content/v2')
    candidates=[x for module in parts(data,headers) if (x:=html_in_module(module))]
    if len(candidates)!=1 or active()!=current or result('/versions')['items'][0]['id']!=current:
        raise RuntimeError('Site changed during audit, or HTML could not be located')
    output=Path(os.environ['RUNNER_TEMP'])/'lifeos-web-html.der'
    subprocess.run(['openssl','cms','-encrypt','-binary','-outform','DER','-aes-256-gcm','-out',str(output),sys.argv[1]],input=candidates[0],check=True)
    print('LIFEOS_HTML_AUDIT_OK version='+current+' sha256='+hashlib.sha256(candidates[0]).hexdigest())
if __name__=='__main__':
    try: main()
    except Exception as e:
        print('::error::LifeOS read-only audit failed: '+type(e).__name__+' '+str(getattr(e,'code',''))+((' '+str(e)) if type(e) is RuntimeError else ''))
        sys.exit(1)
