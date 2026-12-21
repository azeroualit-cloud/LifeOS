(() => {
  const sources = [
    ['heydamir/unslop','Confronto originale fra due gerarchie visive ispirato alla skill.'],
    ['pbakaus/impeccable','Esempio manuale dei comandi di revisione del design.'],
    ['enesozturk/dimensional-drawing','Tavola quotata in CSS con misure in pixel.'],
    ['shadcn-ui/ui','Controlli HTML ispirati ai componenti componibili, senza React.'],
    ['DavidHDev/canvas-ui','Effetto Canvas 2D su testo HTML, senza WebGL.'],
    ['bilalgursen/liquid-glass','Simulazione con filtri CSS, senza rifrazione WebGL.'],
    ['kevintngo/looseleaf','Carta e tratti a mano simulati in CSS, senza il registro React.']
  ];
  window.lifeTaste = (id, host) => {
    const n = Number(id);
    const [repo, note] = sources[n - 1];
    const wrapper = document.createElement('div');
    host.replaceChildren(wrapper);
    const root = wrapper.attachShadow({mode:'open'});
    root.innerHTML = `<style>
      :host{display:block;min-width:0}
      *{box-sizing:border-box}
      article{color:#172924;background:#f8faf8;border:1px solid #87988c50;border-radius:20px;overflow:hidden;font:15px/1.45 system-ui,sans-serif;text-align:left;letter-spacing:normal}
      main{padding:clamp(16px,4%,32px);display:grid;gap:20px;min-height:290px;align-content:center}
      footer{font-size:12px;color:#51625b;padding:12px 18px;border-top:1px solid #81998740;overflow-wrap:anywhere}
      a{color:#165844;font-weight:650}
      button,select,input{font:inherit;accent-color:#18634d;cursor:pointer}
      button,select{min-height:44px;background:white;color:inherit;border:1px solid #b5c3ba;border-radius:10px;padding:8px 14px}
      button[aria-pressed=true],button.dark{color:white;background:#19382e}
      button:hover{box-shadow:0 2px 6px #143f3326}
      :focus-visible{outline:3px solid #ec8636;outline-offset:3px}
      nav,label,header{display:flex;align-items:center;gap:8px;flex-wrap:wrap}
      header{justify-content:space-between}
      label{min-height:44px}
      input[type=range]{flex:1;min-width:70px;width:95px}
      output{font-variant-numeric:tabular-nums}
      h2,p{margin:0} h2{font-size:clamp(23px,5vw,36px);line-height:1.12;letter-spacing:-.04em}
      small{font-size:12px;letter-spacing:.11em;text-transform:uppercase;font-weight:650}
      section{display:grid;gap:12px;min-width:0}
      .plain p{background:white;border:1px solid #ccd5de;padding:10px;border-radius:16px;color:#6942bb}
      .edit p{border-bottom:1px solid #c5d5cd;padding-block:9px}
      .edit p:first-child{font:normal clamp(27px,5vw,40px)/1.2 Georgia;color:#0f654a}
      .ring{border-left:4px solid #198457;padding-left:16px}
      .bold{background:#e2f593;padding:20px;transform:rotate(-1deg)}
      .bold h2{font-size:clamp(34px,6vw,60px)}
      .grid{background:linear-gradient(#6595b326 1px,transparent 1px),linear-gradient(90deg,#6595b326 1px,transparent 1px);background-size:12px 12px;color:#164b7e;padding:50px 0;place-items:center}
      .shape{position:relative;background:#d9ecff;border:1px solid;display:grid;place-items:center;width:min(60%,220px);height:44px;border-radius:22px}
      .shape:before,.shape:after{position:absolute;font:12px monospace;white-space:nowrap}
      .shape:before{content:attr(data-width);left:-1px;right:-1px;border:solid;border-width:0 1px 1px;top:-30px;text-align:center}
      .shape:after{content:attr(data-height);left:calc(100% + 6px);height:100%;display:grid;align-items:center;padding-left:4px;border:solid;border-width:1px 0 1px 1px}
      .settings{border:1px solid #ddd;background:white;color:#171717;border-radius:12px;padding:16px;box-shadow:0 2px 3px #0001}
      .settings label{border-bottom:1px solid #eee;justify-content:space-between}
      .sky{position:relative;background:#101b31;color:white;border-radius:16px;overflow:hidden;min-height:220px;align-content:center;padding:24px}
      .sky canvas{position:absolute;inset:0;width:100%;height:100%;touch-action:pan-y}
      .sky h2{font-size:clamp(38px,7vw,72px)}
      .lake{background:radial-gradient(ellipse at 68% 28%,#ffb784,transparent 25%),radial-gradient(ellipse at 30% 66%,#4682a7,transparent 40%),linear-gradient(145deg,#321a54,#99658a 55%,#243656 56%,#163343);padding:56px 16px;border-radius:18px}
      .lens{border-radius:48px;color:white;background:#17336842;box-shadow:inset 1px 2px 2px #ffffffad,inset -2px -3px 4px #c6ffff66,0 12px 24px #17213940;backdrop-filter:blur(8px) saturate(155%);padding:14px 20px;text-shadow:0 1px 4px #000}
      .paper{background:repeating-linear-gradient(#fff9e7 0 31px,#94b8bd 31px 32px);border-left:2px solid #e7958b;padding:16px;gap:0;box-shadow:3px 5px 10px #513f231c;font:20px/32px "Segoe Print","Comic Sans MS",cursive;transform:rotate(-1deg)}
      .paper label{min-height:64px}
      .paper input{appearance:none;width:24px;height:24px;border:2px solid #243845;border-radius:4px 8px 4px 6px;transform:rotate(5deg)}
      .paper input:checked{background:linear-gradient(45deg,transparent 43%,#21476e 45% 55%,transparent 57%),linear-gradient(-45deg,transparent 43%,#21476e 45% 55%,transparent 57%)}
      .paper input:checked+span{text-decoration:line-through;text-decoration-color:#2064ac}
      .paper b{background:#fbe597;width:fit-content;padding:0 8px}
    </style><article><main></main><footer>${note} Adattamento locale originale · <a href="https://github.com/${repo}" target="_blank" rel="noopener noreferrer">${repo}</a></footer></article>`;
    const main = root.querySelector('main');
    const get = selector => main.querySelector(selector);
    if (n <= 2) {
      const first = n === 1;
      const modes = first ? ['Prima','Dopo'] : ['Base','Semplifica','Più deciso'];
      main.innerHTML = '<header><small>'+ (first?'Oggi · Agenda':'Finanza · Settimana') +'</small></header><nav></nav><section></section>';
      const set = index => {
        main.querySelectorAll('button').forEach((b,i)=>b.setAttribute('aria-pressed',String(i===index)));
        get('section').className = first ? ['plain','edit'][index] : ['plain','ring','bold'][index];
        get('section').innerHTML = first
          ? ['09:30　Visita di controllo','12:00　Ritirare il pacco','18:15　Palestra'].map((task,i)=>'<p>'+(index===0?'✦　':'')+task+'</p>').join('')
          : '<small>Ancora disponibili</small><h2>128,40 €</h2><p>Su 200 € di budget</p>'+(index===0?'<p>Spese registrate　71,60 €</p>':'');
      };
      modes.forEach((mode,i)=>{const b=document.createElement('button');b.textContent=mode;b.onclick=()=>set(i);get('nav').append(b)});
      set(1);
    } else if (n===3) {
      main.innerHTML='<header><small>Misure · Salute</small><output></output></header><section class="grid"><div class="shape">+ Acqua</div></section><label>Altezza <input type="range" min="44" max="72" value="44" step="2"></label>';
      const box=get('.shape');
      const measure=()=>{
        const h=Number(get('input').value);
        box.style.height=h+'px';box.style.borderRadius=h/2+'px';
        box.dataset.width=box.offsetWidth+' px';box.dataset.height=h+' px';
        get('output').textContent='Raggio '+h/2+' px';
      };
      get('input').oninput=measure;
      const resize=new ResizeObserver(()=>{if(!box.isConnected) resize.disconnect();else measure()});
      resize.observe(box);measure();
    } else if(n===4){
      main.innerHTML='<section class="settings"><h2>Promemoria</h2><label>Riepilogo <select><option>Ogni sera</option><option>Ogni lunedì</option></select></label><label>Attività ancora aperte <input type="checkbox" checked></label><label>Spese recenti <input type="checkbox"></label><header><output aria-live="polite"></output><button class="dark">Applica</button></header></section>';
      main.onchange=()=>get('output').textContent='Modifiche in sospeso';
      get('button').onclick=()=>get('output').textContent=get('select').value+' · '+main.querySelectorAll(':checked:not(option)').length+' di 2 voci';
    } else if(n===5){
      main.innerHTML='<section class="sky"><small>Bloom · Concentrazione</small><h2>25 min</h2><canvas aria-label="Scia di luce interattiva"></canvas></section><header>Muovi il puntatore o tocca<button>Ripristina</button></header>';
      const canvas=get('canvas'), ctx=canvas.getContext('2d');
      function draw(x=.75,y=.45){
        const w=canvas.width=canvas.clientWidth*2,h=canvas.height=canvas.clientHeight*2;
        const glow=ctx.createRadialGradient(x*w,y*h,0,x*w,y*h,w*.4);
        glow.addColorStop(0,'#66d1da80');glow.addColorStop(1,'#7372ff00');
        ctx.fillStyle=glow;ctx.fillRect(0,0,w,h);
        for(let i=0;i<36;i++){
          ctx.beginPath();ctx.strokeStyle='rgba(153,219,255,'+(.18+i*.012)+')';
          ctx.moveTo(0,h*(.45+i*.016));ctx.bezierCurveTo(x*w,y*h-i*4,x*w,y*h+i*6,w,h*(.02+i*.02));ctx.stroke();
        }
      }
      canvas.onpointermove=canvas.onpointerdown=e=>draw(e.offsetX/canvas.clientWidth,e.offsetY/canvas.clientHeight);
      get('button').onclick=()=>draw();requestAnimationFrame(()=>draw());
    } else if(n===6){
      main.innerHTML='<section class="lake"><header class="lens"><b>Focus · 25 min</b><button class="dark" aria-pressed="false">Avvia</button></header></section><label>Sfocatura<input type="range" min="0" max="24" value="8"><output>8 px</output></label>';
      get('input').oninput=e=>{const amount=e.target.value+'px';get('output').textContent=e.target.value+' px';get('.lens').style.backdropFilter='blur('+amount+') saturate(155%)'};
      get('button').onclick=e=>{const b=e.currentTarget,active=b.textContent==='Avvia';b.textContent=active?'Pausa':'Avvia';b.setAttribute('aria-pressed',String(active));get('b').textContent=active?'Focus attivo':'Focus · 25 min'};
    } else {
      main.innerHTML='<section class="paper"><b>Prima di uscire</b>'+['Riempire la borraccia','Prendere le chiavi','Portare il pranzo'].map(t=>'<label><input type="checkbox"><span>'+t+'</span></label>').join('')+'</section><header><output aria-live="polite">0 di 3</output><button>Azzera</button></header>';
      main.onchange=()=>get('output').textContent=main.querySelectorAll(':checked').length+' di 3';
      get('button').onclick=()=>{main.querySelectorAll('input').forEach(el=>el.checked=false);main.onchange()};
    }
  };
})();
