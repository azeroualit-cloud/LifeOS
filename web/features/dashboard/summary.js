// Only the decorative SVG depends on the day. Do not retain amounts or counts.
let artwork;
function waves(day) {
  if (artwork?.day === day) return artwork.paths;
  const phase = Number(day.slice(-2)) * .2;
  const paths = Array.from({length:4}, (_,i) =>
    Array.from({length:22}, (_,j) => {
      const y = 20 + j * 3;
      const wave = Math.sin(i * 2 + j / 13 + phase) * 22;
      return `<path d="M0 ${y+22} Q35 ${wave+y-55} 68 ${y} T150 ${y-22}" opacity="${.22+j*.032}"/>`;
    }).join('')
  );
  artwork = {day,paths};
  return paths;
}

export function summary({amount,done,total,events,tasks,day}) {
  const tiles = [
    ['overview','Budget residuo',amount,'#6ee4c5'],
    ['calendar','Appuntamenti',events,'#9db6ff'],
    ['tasks','Attività aperte',tasks,'#ffbf81'],
    ['habits','Abitudini',done+' / '+total,'#c6a0ff']
  ];
  const paths = waves(day);
  const month = day.slice(0,7);
  const cards = tiles.map(([key,title,value,color],i) =>
    `<button type="button" data-desk-go="${key}" style="--ink:${color}">` +
    `<svg aria-hidden="true" viewBox="0 0 145 100" fill="none" stroke="currentColor">${paths[i]}</svg>` +
    `<span>${title}</span><strong data-odometer="dashboard-${key}" data-rp-month="${month}">${value}</strong></button>`
  );
  return '<div class="loSummary">' + cards.join('') + '</div>';
}
