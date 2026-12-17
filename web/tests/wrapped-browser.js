// Run after desk-browser's loopback-only fake transport is installed.
addEventListener("load",async()=>{
 const wait=ms=>new Promise(r=>setTimeout(r,ms));
 const root=()=>document.querySelector("#wrapped-reader")?.shadowRoot;
 const q=s=>root().querySelector(s);
 const click=a=>q('[data-w9="'+a+'"]').click();
 const check=(v,m)=>{if(!v)throw Error(m)};
 let amount=-20,broken=false;
 try{
  await wait(600);
  const api=window.lifeosWrapped;
  check(api.yearOf("2027-01-01")===2027&&api.yearOf("2028-07-12")===2028,"year");
  const original=workerRequest;
  workerRequest=async(method,args,...rest)=>{
    if(method==="getDeskShifts")return {rows:[]};
    if(method==="listHealthDays"){if(broken)throw Error("network");return {days:[]}}
    if(method==="listFoodDiaryDays")return {entries:[]};
    if(method==="getBloom")return {items:[]};
    if(method==="getReportSpending110")return {transactions:[{date:"2024-02-29",amount,type:"Spesa"},{date:"2024-02-29",amount:-400,type:"Investimento"}]};
    return original(method,args,...rest);
  };
  await window.loWrapped(2024);
  check(q(".w9-s"),"annual "+q(".w9-msg")?.textContent);
  check(q(".w9-top").scrollWidth<=q(".w9-top").clientWidth,"controls overflow");
  const speed=q("select");
  speed.value="10000";speed.dispatchEvent(new Event("change"));
  click("pause");click("next");
  check(q("[data-c]").textContent.includes("20,00"),"amount");
  const bar=q(".w9-bars i:nth-child(2) b");
  const pos=bar.style.transform;
  await wait(180);check(bar.style.transform===pos,"pause");
  click("prev");check(q(".w9-yr"),"back");
  click("next");amount=-32.31;
  dispatchEvent(new Event("lifeos-data-changed"));await wait(100);
  check(q("[data-c]").textContent.includes("32,31"),"refresh");
  check(q("select").value==="10000","duration");
  click("pause");await wait(170);
  check(q(".w9-bars i:nth-child(2) b").style.transform!==pos,"resume");
  click("x");check(!root(),"close");
  await window.loWeekly(true,"2024-02-26");click("pause");click("next");
  check(q("[data-c]").textContent.includes("32,31"),"weekly");
  broken=true;click("refresh");await wait(120);
  check(q(".w9-msg").textContent.includes("incompleti"),"missing data");
  broken=false;click("refresh");click("x");await wait(100);
  check(!root(),"late response");
  await reportTest("/pass?"+encodeURIComponent(errorsDesk.join("|")));
 }catch(e){await reportTest("/fail?"+encodeURIComponent([e.message,...errorsDesk].join("|")))}
});
