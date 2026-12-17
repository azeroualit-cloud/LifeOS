// Load before the page scripts on loopback only. No requests to the real API.
if(location.hostname!=="127.0.0.1")throw Error("Loopback required");
const reportTest=fetch.bind(window);
const errorsDesk=[];
addEventListener("error",e=>errorsDesk.push(e.lineno+"-"+e.message));
const dateTest=new Date().toLocaleDateString("sv-SE",{timeZone:"Europe/Rome"});
let postedDesk=0,localDesk=false;
window.confirm=()=>true;
window.fetch=async (url,opt={})=>{
 const method=String(url).split("/").pop();
 const fixture={
  getRevisions110:{scope:"local",day:dateTest,food:1,bloom:1},
  getLifeData:{today:dateTest,tasks:[{title:"Ritirare pacco",list_kind:"action",status:"todo",due_date:dateTest}],shifts:[],categories:[],routines:[],events:[],upcomingEvents:[]},
  getFinanceOverview:{summary:{monthlyRemaining:20},transactions:[],plansV2:{plans:[]}},
  getFinancePlans:{plans:[{name:"Rata test",contributionCents:100}],payments:[]},
  listFoods:{foods:[{name:"Kiwi"}]},getBloom:{items:[],collections:[]},listFoodDiaryDays:{entries:[]},
  getDeskRows:{rows:[{source_row:5,amount:-3,category:"Altro",notes:null,actual_date:dateTest,description:"=3+2",movement_type:"Spesa"}]},
  setDeskCategories:{saved:true,refresh:true}
 };
 if(method==="setDeskCategories")postedDesk++;
 if(opt.headers?.["X-Desk-Hash"]==="tag"){localDesk=true;return new Response(null,{status:204,headers:{"X-Desk-Hash":"tag"}})}
 return Response.json(fixture[method]||{},{headers:{"X-Desk-Hash":"tag"}});
};
addEventListener("load",async()=>{
 const $=s=>document.querySelector(s), wait=ms=>new Promise(r=>setTimeout(r,ms));
 let step="start";
 async function click(s){step=s;$(s).click();await wait(100)}
 try{
  await wait(550);
  if(!$(".loSummary"))throw Error("summary "+typeof lifeDesk);
  const rect=$("#deskLaunch").getBoundingClientRect();
  if(!rect.width||rect.right>innerWidth||rect.left<0||!$("#deskLaunch").contains(document.elementFromPoint(rect.x+rect.width/2,rect.y+rect.height/2)))throw Error("hidden "+[rect.x,rect.y,rect.width,innerWidth]);
  document.body.dispatchEvent(new KeyboardEvent("keydown",{ctrlKey:true,key:"k",bubbles:true}));
  if(!$("#loDesk").open)throw Error("shortcut");
  await click("[data-more]");
  if(!$("#deskHits").innerText.includes("Kiwi"))throw Error("search");
  await click("[data-tab=agenda]");
  if(!$("#deskDay").innerText.includes("Rata test")||!$("#deskDay").innerText.includes("pacco"))throw Error("agenda");
  await click("[data-tab=range]");await click("[data-read]");
  let csv;
  URL.createObjectURL=b=>{csv=b;return "blob:test"};HTMLAnchorElement.prototype.click=()=>{};
  await click("[data-export]");
  if(!(await csv.text()).includes("'=3+2"))throw Error("CSV");
  await click("[data-row]");await click("[data-apply]");await click("[data-undo]");
  if(postedDesk!==2||!localDesk)throw Error("undo/cache "+postedDesk+" "+localDesk);
  await click("[data-tab=stats]");
  if(!$("#deskContent").innerText.includes("D1"))throw Error("stats");
  await reportTest("/pass?"+encodeURIComponent(errorsDesk.slice(0,2)));
 }catch(e){await reportTest("/fail?"+encodeURIComponent([step,e.message,...errorsDesk.slice(0,3)].join("|")))}
});
