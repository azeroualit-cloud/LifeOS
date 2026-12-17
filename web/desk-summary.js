function deskSummary({amount,done,total,events,tasks,day}) {
  const tiles=[["overview","Budget residuo",amount,"#6ee4c5"],["calendar","Appuntamenti",events,"#9db6ff"],["tasks","Attività aperte",tasks,"#ffbf81"],["habits","Abitudini",done+" / "+total,"#c6a0ff"]];
  return '<div class="loSummary">'+tiles.map(([key,title,value,color],i)=>{
    const paths=Array.from({length:22},(_,j)=>{
      const y=20+j*3, wave=Math.sin(i*2+j/13+Number(day.slice(-2))*.2)*22;
      return `<path d="M0 ${y+22} Q35 ${wave+y-55} 68 ${y} T150 ${y-22}" opacity="${.22+j*.032}"/>`;
    }).join("");
    return `<button type="button" data-desk-go="${key}" style="--ink:${color}"><svg aria-hidden="true" viewBox="0 0 145 100" fill="none" stroke="currentColor">${paths}</svg><span>${title}</span><strong>${value}</strong></button>`;
  }).join("")+'</div>';
}
