"""Build only from a local UI extraction. No Worker code, bindings or database."""
import runpy
import json
from pathlib import Path
web=Path(__file__).resolve().parents[1]/'web'
folder=web/'local-preview'
page=(folder/'source.html').read_text(encoding='utf8')
patch=runpy.run_path(str(Path(__file__).with_name('site-preview1221.py')))['patch_page']
def once(html,old,new):
    if html.count(old)!=1:
        raise ValueError(old)
    return html.replace(old,new)
for filename,html in [('index.html',patch(page)),('original.html',page)]:
    security="""<meta http-equiv="Content-Security-Policy" content="default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; img-src data: blob:; font-src data:; connect-src 'none'; form-action 'none'; base-uri 'none'">"""
    adapter=(web/'preview-data.js').read_text(encoding='utf8')
    if filename=='index.html':
        fixture=web.parent/'native-next/Tests/Fixtures/diary-capsules.json'
        legacy=json.loads(fixture.read_text(encoding='utf8'))['entries'][0]
        payload=json.dumps(legacy,ensure_ascii=True).replace('<',r'\u003c')
        adapter='if (new URLSearchParams(location.search).get("prova")==="capsule") window.previewCapsules='+payload+';\n'+adapter
    html=once(html,'<head>','<head>'+security+'<script>'+adapter+'</script>')
    html=once(html,'const key = "lifeos-web-local-v2", transport = workerRequest;', 'const key = "preview-1221", transport = workerRequest;')
    html=once(html,'if (raw) restore(raw);\n    } catch {','mode = "demo"; model = new LocalModel(demoArchive(todayIso()), todayIso(), persist);\n    } catch {')
    html=once(html,'if (mode === "server") return transport(method, args, options);','''const value = window.previewData(method,args);
      if (value !== undefined) return structuredClone(value);
      if (mode === "server") throw Error("Anteprima offline");''')
    html=once(html,'localStorage.removeItem(key);\n        mode = "server";','return location.reload();')
    if filename=='index.html':
        vendor=web/'mock/vendor'
        libs=['gsap.min.js','css-doodle.min.js','spectral.min.js','tegaki.js','three.min.js']
        scripts=[(vendor/name).read_text(encoding='utf8') for name in libs]
        scripts.extend((web/name).read_text(encoding='utf8') for name in ('preview-guide.js','preview-effects.js'))
        extra='<style>'+(web/'preview-effects.css').read_text(encoding='utf8')+'</style>'
        for script in scripts:
            extra+='<script>'+script.replace('</script',r'<\/script')+'</script>'
    else:
        extra="""<script>document.getElementById('platform-local-status').insertAdjacentHTML('afterend','<a href="index.html">Torna alle modifiche</a>')</script>"""
    before,_,after=html.rpartition('</body>')
    html=before+extra+'</body>'+after
    (folder/filename).write_text(html,encoding='utf8')
