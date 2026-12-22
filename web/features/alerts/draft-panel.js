import {variables,periods,comparisons,evaluateDraft} from './rule-draft.js';
const blank=()=>({variable:'expense',category:'',period:'month',comparison:'gt',threshold:'',sample:''});
let draft={operator:'all',conditions:[blank()]},rememberedOpen=false;
const messages={match:'Condizione soddisfatta: in una regola futura sarebbe un avviso.', 'no-match':'Condizione non soddisfatta: nessun avviso.', unknown:'Esito non determinabile: almeno un valore manca.',invalid:'Completa le condizioni con valori e periodi validi.'};
const statuses={match:'Sì','no-match':'No',unknown:'Dato mancante',invalid:'Da completare'};
export function mountAlertDraft(root){
  const host=root?.querySelector('.lo-alert-primary');if(!host||host.querySelector('[data-alert-draft]'))return;
  const doc=host.ownerDocument;
  const create=(tag,text,attrs={})=>{const el=doc.createElement(tag);if(text!=null)el.textContent=text;for(const [k,v] of Object.entries(attrs))el.setAttribute(k,String(v));return el;};
  const panel=create('details',null,{class:'al9-card life-alert-draft','data-alert-draft':''});panel.open=rememberedOpen;
  panel.append(create('summary','Regole personalizzate · prova'));
  panel.append(create('p','Non salva regole e non invia notifiche. Inserisci valori di prova per capire quando una condizione scatterebbe. Nessun dato personale viene letto da questo test.'));
  const controls=create('div',null,{class:'life-alert-draft-operator'}), rows=create('div',null,{class:'life-alert-draft-rows'});
  const operator=create('select',null,{'data-draft-operator':''});
  operator.append(create('option','Tutte (AND)',{value:'all'}),create('option','Almeno una (OR)',{value:'any'}));operator.value=draft.operator;
  const operatorLabel=create('label','SE / IF');operatorLabel.append(operator);controls.append(operatorLabel);panel.append(controls,rows);
  const add=create('button','Aggiungi condizione',{type:'button',class:'al9-btn'}), reset=create('button','Azzera bozza',{type:'button',class:'al9-btn'});
  const buttons=create('div',null,{class:'life-alert-draft-actions'});buttons.append(add,reset);panel.append(buttons);
  panel.append(create('p','Ultime X ore non disponibili: i movimenti finanziari salvano la data, non l’ora effettiva. Anche per gli altri dati manca il contratto condiviso per attivare questa modalità.'));
  const result=create('p',null,{'data-draft-result':'',role:'status','aria-live':'polite',class:'life-alert-draft-result'});panel.append(result);
  function update(){
    const state=evaluateDraft(draft);result.textContent='ALLORA: '+messages[state.result];result.dataset.state=state.result;
    rows.querySelectorAll('[data-draft-status]').forEach((el,i)=>{el.textContent=statuses[state.conditions[i]]||'Da completare';});
    add.disabled=draft.conditions.length>=3;
  }
  function selectField(label,key,options,value){
    const el=create('select',null,{'data-field':key});for(const [id,title] of options)el.append(create('option',title,{value:id}));el.value=value;
    const wrapper=create('label',label);wrapper.append(el);return [wrapper,el];
  }
  function inputField(label,key,value,hint=''){
    const el=create('input',null,{'data-field':key,type:'text',maxlength:key==='category'?100:20});el.value=value;el.placeholder=hint;
    if(key!=='category')el.inputMode='decimal';const wrapper=create('label',label);wrapper.append(el);return [wrapper,el];
  }
  function renderRows(){
    rows.replaceChildren();draft.conditions.forEach((condition,index)=>{
      const meta=variables[condition.variable],field=create('fieldset',null,{'data-draft-condition':''});field.append(create('legend',`Condizione ${index+1}`));
      const grid=create('div',null,{class:'life-alert-draft-grid'});
      function append(pair,key){const [label,control]=pair;grid.append(label);control.addEventListener(key==='variable'||key==='period'||key==='comparison'?'change':'input',()=>{condition[key]=control.value;
        if(key==='variable'){const next=variables[condition.variable];condition.period=next.periods[0];condition.threshold='';condition.sample='';condition.category='';renderRows();rows.children[index].querySelector('[data-field=variable]').focus();}else update();});return control;}
      append(selectField('Variabile','variable',Object.entries(variables).map(([k,v])=>[k,v.label]),condition.variable),'variable');
      if(meta.category)append(inputField('Categoria di prova','category',condition.category,'Es. trasporti'),'category');
      const period=append(selectField('Periodo','period',meta.periods.map(p=>[p,periods[p]]),condition.period),'period');period.append(create('option','Ultime X ore (non disponibile)',{value:'hours',disabled:''}));
      append(selectField('Confronto','comparison',Object.entries(comparisons),condition.comparison),'comparison');
      append(inputField(`Soglia (${meta.unit})`,'threshold',condition.threshold,'Da definire'),'threshold');
      append(inputField(`Valore di prova (${meta.unit})`,'sample',condition.sample,'Vuoto = dato mancante'),'sample');
      field.append(grid);
      const footer=create('div',null,{class:'life-alert-draft-condition-footer'});footer.append(create('span','Da completare',{'data-draft-status':''}));
      if(draft.conditions.length>1){const remove=create('button','Rimuovi condizione',{type:'button',class:'al9-btn'});remove.addEventListener('click',()=>{draft.conditions.splice(index,1);renderRows();add.focus();});footer.append(remove);}
      field.append(footer);rows.append(field);
    });update();
  }
  panel.addEventListener('toggle',()=>{rememberedOpen=panel.open;});operator.addEventListener('change',()=>{draft.operator=operator.value;update();});
  add.addEventListener('click',()=>{if(draft.conditions.length<3){draft.conditions.push(blank());renderRows();rows.lastElementChild.querySelector('[data-field=variable]').focus();}});
  reset.addEventListener('click',()=>{draft={operator:'all',conditions:[blank()]};operator.value='all';renderRows();rows.firstElementChild.querySelector('[data-field=variable]').focus();});
  renderRows();host.append(panel);
}
