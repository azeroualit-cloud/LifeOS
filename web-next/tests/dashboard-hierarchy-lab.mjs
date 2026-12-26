import {chromium} from 'playwright';
import {startAuthenticatedStage} from './helpers/authenticated-stage.mjs';
import {mkdir,writeFile} from 'node:fs/promises';import {join} from 'node:path';
const stage=await startAuthenticatedStage();let browser;
const label=process.argv[2]; const out=join(process.env.LOCALAPPDATA,'Temp','lifeos-dashboard-hierarchy-1225');await mkdir(out,{recursive:true});
const day='2026-10-05'; const result=[];
try { await stage.DB.batch([
 stage.DB.prepare("INSERT INTO movements(source_row,category,amount,actual_date,account,status,movement_type) VALUES(2,'Stipendio',1200,'2026-10-10','Trade Republic','Eseguito','Entrata')"),stage.DB.prepare("INSERT INTO finance_movement_category_v2 VALUES('synthetic',2,'salary','Stipendio','manual',1)"),stage.DB.prepare("INSERT INTO web_food_diary(id,day,at,name,kcal,revision,modified,app) VALUES(?,?,?,?,?,?,?,?)").bind('00000000-0000-4000-8000-000000000701',day,day+'T12:00:00Z','Pasto sintetico',321,1,1,'{}')
 ]);browser=await chromium.launch({channel:'chrome',headless:true});
 for (const events of [0,2,10]){
  if(events)for(let i=events===2?0:2;i<events;i++)await stage.DB.prepare("INSERT INTO os_events(title,day,start_time,end_time,location,notes) VALUES(?,?,?,'18:00','Synthetic room','')").bind('Evento sintetico '+(i+1),day,`${String(8+i).padStart(2,'0')}:00`).run();
  for(const width of [320,375,1440,1792]){
   const page=await browser.newPage({viewport:{width,height:width<500?812:950},colorScheme:'dark'});await stage.authorize(page);await page.goto(stage.url+'/#dashboard?day='+day);await page.getByRole('button',{name:'Allenamento',exact:true}).waitFor();await page.evaluate(()=>scrollTo(0,0));
   const geometry=await page.evaluate(()=>{const box=e=>{const r=e.getBoundingClientRect();return [Math.round(r.x),Math.round(r.y),Math.round(r.width),Math.round(r.height)]};const sel=s=>{const e=document.querySelector(s);return e?box(e):null};return {width:innerWidth,overflow:document.documentElement.scrollWidth>innerWidth,metric:sel('.dashboard-metrics'),agenda:sel('.dashboard-columns > section:first-child'),habits:sel('.dashboard-columns > section:nth-child(2)'),firstHabit:sel('.habit-row'),agendaLink:sel('.dashboard-link'),settings:sel('.web-layout-settings'),nav:sel('.navigation')};});
   result.push({events,...geometry}); if([2,10].includes(events)&&[375,1440].includes(width))await page.screenshot({path:join(out,`${label}${events===10?'-busy':''}-${width}.png`)});await page.close();
  }
 }
 await writeFile(join(out,`${label}.json`),JSON.stringify(result,null,2));console.log(JSON.stringify(result));
} finally {await browser?.close();await stage.close()}
