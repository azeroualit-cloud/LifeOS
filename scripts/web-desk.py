"""Apply the web-only additions to the verified private site module."""
import hashlib
import json
import os
from pathlib import Path
import runpy
import sys

ROOT = Path(__file__).resolve().parents[1]
BASE = '507a1d4b307e26f5fefce9806bed4642cfc86f1b63c282d9a6e3e48efa5272ba'


def asset(name):
    return (ROOT / 'web' / ('desk-' + name + '.js' if name != 'css' else 'desk.css')).read_text(encoding='utf8')


def once(text, key, value):
    if text.count(key) != 1:
        raise ValueError(key[:90], text.count(key))
    return text.replace(key, value)


def page_patch(page):
    start = page.index('async function workerRequest(method, args) {')
    end = page.index('window.google =', start)
    transport = page[start:end]
    transport = once(transport, 'workerRequest(method, args)', 'workerRequest(method, args, deskTag=null, deskFields={})')
    transport = once(transport, '"X-LifeOS-Plans-Version": "2"', '''"X-LifeOS-Plans-Version": "2", ...(deskTag===null?{}:{"X-Desk-Read":"1","X-Desk-Hash":deskTag,"X-Desk-Parts":JSON.stringify(deskFields)})''')
    transport = once(transport, 'if (!r.ok) {', '''const deskHash=r.headers.get("X-Desk-Hash");
          if(globalThis.lifeDesk)globalThis.lifeDesk.reads+=Number(r.headers.get("X-Desk-Rows"))||0;
          if(deskHash && deskTag!==null && r.status===204)return {same:true,deskHash};
          if (!r.ok) {''')
    transport = once(transport, 'return await r.json();', '''if(deskHash&&deskTag!==null){
            const bytes=await r.arrayBuffer();
            return {deskHash,delta:r.headers.get("X-Desk-Delta")==="1",bytes:bytes.byteLength,value:JSON.parse(new TextDecoder().decode(bytes))};
          }
          return await r.json();''')
    page = page[:start]+transport+page[end:]
    page = once(page,'const cache110=makeCache110(transport,database110);',asset('parts')+'\n'+asset('sync')+'''
const cache110=makeCache110((method,args)=>
  /^(getLifeData|getFinanceData|getFinanceOverview|getFinancePlans|getReportSpending110|listFoods|listHealthDays|getDeskShifts|getDeskRows|getBloom|listFoodDiaryDays)$/.test(method)
    ?deskRead(method,args,(tag,parts)=>transport(method,args,tag,parts)):transport(method,args),database110);''')
    page = once(page,'if(!fresh&&cached&&device.cache[slot]','if(!navigator.onLine&&!fresh&&cached&&deskState.scope&&device.cache[deskState.scope+slot]')
    page = once(page,'structuredClone(device.cache[slot])','structuredClone(device.cache[deskState.scope+slot])')
    page = once(page,'if(cached){device.cache[slot]=result;try{persist();}catch{}offline=false;draw();}',
                'if(cached&&deskState.scope&&navigator.onLine){device.cache[deskState.scope+slot]=result;try{persist();}catch{deskState.log("Archivio pieno")}offline=false;draw();}')
    page = once(page,'Promise.all(months.map((m) => ask("getLifeData", [m]))), withBloom',
                '''globalThis.lifeOSLocalMode?.mode==="server"
        ?workerRequest("getDeskShifts",[from,to]).then(r=>[{shifts:r.rows}])
        :Promise.all(months.map((m) => ask("getLifeData", [m]))), withBloom''')
    anchor = 'const spend110 = await reportMonths110(months.filter'
    page = once(page,anchor,'''const needShifts=months.filter(m=>!c.months.has(m)||m===todayIso().slice(0,7)).sort();
        let periodShifts;
        if(globalThis.lifeOSLocalMode?.mode==="server" && needShifts.length){
          const last=needShifts.at(-1);
          const endDay=new Date(Date.UTC(+last.slice(0,4),+last.slice(5),0)).toISOString().slice(0,10);
          periodShifts=await workerRequest("getDeskShifts",[needShifts[0]+"-01",endDay]).then(r=>r.rows).catch(()=>null);
        }
        '''+anchor)
    page = once(page,'try { for (const r of (await workerRequest("getLifeData", [month])).shifts || [])',
                'try { if(periodShifts===null)throw Error("Turni non disponibili");const shifts=periodShifts??(await workerRequest("getLifeData",[month])).shifts??[]; for(const k of Object.keys(c.shifts))if(k.startsWith(month))delete c.shifts[k]; for(const r of shifts)')
    page = once(page,'<div class="home100"><p class="d-sub">','''<div class="home100">${deskSummary({
        amount:state.assetsVisible===false?"••••":Number.isFinite(fs?.monthlyRemaining)?Number(fs.monthlyRemaining).toLocaleString("it-IT",{style:"currency",currency:"EUR"}):"—",
        done:doneH,total:habits.length,events:weekEv.filter(e=>e.day===today&&e.occurrence_status!=="done").length,tasks:open.length,day:today
      })}<p class="d-sub">''')
    target='<script>window.dispatchEvent(new Event("lifeos-ready"));'
    return once(page,target,'<style>'+asset('css')+'</style><script>'+asset('summary')+'\n'+asset('ui')+'</script>'+target)


def transform(source):
    if hashlib.sha256(source.encode()).hexdigest()!=BASE:
        raise ValueError('Unexpected web module')
    embedded=runpy.run_path(str(ROOT/'scripts/diary-web110.py'))['embedded']
    head,page,tail=embedded(source)
    source=head+json.dumps(page_patch(page))+tail
    target='if (method === "getRevisions110") {'
    source=once(source,target,'''if (["getDeskRows","getDeskShifts","setDeskCategories"].includes(method))
        return await deskApi(method,args,env,request);
      '''+target)
    source=once(source,'const response2 = await app.fetch(request, env, ctx);',
                'const response2 = await deskConditional(request,await app.fetch(request, env, ctx));')
    return source+'\n'+asset('parts')+'\n'+asset('api')


if __name__=='__main__':
    if sys.argv[1:] not in (['--audit'],['--publish']):
        sys.stdout.buffer.write(transform(Path(sys.argv[1]).read_bytes().decode()).encode())
    else:
        common=runpy.run_path(str(ROOT/'scripts/deploy-expense-split109.py'))
        deployment=common['load']('desk_deploy','deploy-unified-activities.py')
        deployment.helpers.WORKERS=['lifeos']
        deployment.active_module=common['page_module']
        deployment.transform=transform
        os.environ.pop('LIFEOS_ALLOW_LATEST_UPLOAD',None)
        if sys.argv[1:]==['--audit']:
            os.environ['LIFEOS_BACKEND_AUDIT_ONLY']='1'
        deployment.main(label='WEB_DESK_VERIFIED')
