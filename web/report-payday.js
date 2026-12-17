// Called only by the data check, on the rows already loaded for the current month.
function salaryDays(rows,year,month) {
  const first=new Date(Date.UTC(year,month-6,1)).toISOString().slice(0,10);
  const end=new Date(Date.UTC(year,month,1)).toISOString().slice(0,10);
  const days=[];
  for(const row of rows){
    if(row.status!=="Eseguito"||!row.description||!(Number(row.amount)>0))continue;
    if(row.category!=="Stipendio"&&row.resolved_category!=="Stipendio")continue;
    const date=String(row.actual_date);
    if(date>=first&&date<end&&/^\d{4}-\d\d-\d\d/.test(date))days.push(Number(date.slice(8,10)));
  }
  return days.sort((a,b)=>a-b);
}
