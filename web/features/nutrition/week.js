import {checkedEntries} from './diary.js';

// A weekly summary is a separate read from the selected day. Coalesce only
// simultaneous requests for the same week; never keep an unlimited cache.
export function createWeekReader(){
  const pending=new Map();
  return {
    async read(state,from,to,request,selectedWeek,localDay,render){
      if(state.week?.from===from)return;
      state.weekLoading=from;
      if(pending.has(from))return;
      const token={};pending.set(from,token);let totals={},error='';
      try{
        const result=await request('listFoodDiaryDays',[from,to]);
        if(!Array.isArray(result?.entries))throw Error('Risposta del diario non valida');
        for(const entry of checkedEntries(result.entries)){
          const day=localDay(new Date(entry.at));
          if(day<from||day>to)throw Error('Voce fuori dal periodo richiesto');
          if(entry.kcal==null||entry.kcal==='')continue;
          const kcal=Number(entry.kcal);
          if(!Number.isFinite(kcal)||kcal<0)throw Error('Energia del diario non valida');
          totals[day]=(totals[day]??0)+kcal;
        }
      }catch(reason){totals={};error=String(reason?.message||reason);}
      if(pending.get(from)!==token)return; // invalidated by an acknowledged edit
      pending.delete(from);
      if(state.weekLoading===from)state.weekLoading=null;
      if(selectedWeek()!==from)return; // other week is now on screen
      state.week={from,totals,error};render();
    },
    invalidate(state){pending.clear();state.week=null;state.weekLoading=null;},
  };
}
