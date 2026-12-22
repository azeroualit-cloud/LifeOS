/* Private data never enters the preview. Use the site's own LocalModel for supported actions. */
window.previewData = (() => {
  const day = date => new Intl.DateTimeFormat('sv-SE',{timeZone:'Europe/Rome'}).format(new Date(date));
  const food={id:'preview-mg-k',name:'Magnesio + Potassio',family:'supplement',basis:'g',brand:'',aliases:[],kcal:0,protein:0,carbs:0,fat:0,fibre:0,micro:{magnesium:7600,potassium:62000},app:{supplementUnit:'capsule',defaultQuantity:2}};
  const id=crypto.randomUUID().toUpperCase(), at=new Date().toISOString();
  const diary=new Map([[id,{id,day:day(at),at,name:food.name,grams:null,ml:null,kcal:0,protein:0,carbs:0,fat:0,fibre:0,revision:1,modified:Date.now(),app:{id,foodID:food.id,foodName:food.name,date:Date.parse(at)/1000-978307200,confirmed:false,revision:1,protein:0,carbohydrate:0,fat:0,supplementQuantity:2,supplementUnit:'capsule',nutrientValues:{magnesium:152,potassium:{amount:1240}}}}]]);
  const settings={alerts:{version:2,weekly:{enabled:false},rules:[]},'nutrition-goals':{micro:{magnesium:400,potassium:3000},fibre:30},'nutrition-targets':{calories:2000,protein:110,carbohydrate:250,fat:60}};
  // The simulator tests and this local demo use the same incomplete Worker row.
  // Shift only its date for the current diary, never patch the stored fixture.
  if (window.previewCapsules) {
    const row=window.previewCapsules;
    diary.clear();
    diary.set(row.id,{...row,at,day:day(at),modified:Date.now()});
    Object.assign(food,{id:row.app.foodID,name:row.name,micro:{magnesium:3500,potassium:10500}});
    settings['nutrition-goals'].micro={magnesium:350,potassium:1400};
  }
  return (method,args)=>{
    const [a,b]=args;
    switch(method){
      case 'getSettings':return {doc:settings[a]||{},modified:Date.now()};
      case 'saveSettings':settings[a]=b;return {doc:b,modified:Date.now(),saved:true};
      case 'listAlertLog':return {entries:[]};
      case 'listFoods':return {foods:[food]};
      case 'listFoodDiaryDays':return {entries:[...diary.values()].filter(e=>e.day>=a&&e.day<=b)};
      case 'saveFoodDiaryEntry':{
        const old=diary.get(a.id);
        if ((a.expectRevision!==undefined && (!old || old.revision!==a.expectRevision)) || (old && old.modified>a.modified))
          return old?{saved:false,entry:old}:{saved:false};
        const entry={...a,day:day(a.at),revision:old?Math.max(old.revision+1,a.revision||0):a.revision||0,deleted:false};
        delete entry.expectRevision;
        diary.set(entry.id,entry);return {entry,saved:true};
      }
      case 'deleteFoodDiaryEntry':{
        const old=diary.get(a), expected=args[2];
        if (!old) return {deleted:false};
        if (old.modified>b || (expected!==undefined && old.revision!==expected)) return {deleted:false,entry:old};
        diary.delete(a);return {deleted:true};
      }
      case 'getBloom':return {items:[],collections:[],tags:[]};
      case 'listHealthDays':return {days:[]};
    }
  };
})();
