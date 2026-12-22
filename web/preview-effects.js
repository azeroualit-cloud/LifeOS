/* Preview-only switch, on the real dashboard and the current section. */
(() => {
  const guide=window.previewGuide;
  const bar=document.createElement('section');
  bar.id='preview-tools';
  bar.setAttribute('aria-label','Confronto grafico locale');
  bar.innerHTML=`
    <div class="pv-controls">
      <select aria-label="Variante grafica"></select>
      <div class="pv-pair" role="group" aria-label="Confronto sulla stessa pagina">
        <button data-side="before">Prima</button><button data-side="after">Dopo</button>
      </div>
      <button id="pv-jump">Mostra qui</button>
      <button id="pv-replay">Ripeti</button>
      <label id="pv-color">Luce <input type="color" value="#81abff" aria-label="Colore della luce"><button id="pv-auto" type="button">Auto</button></label>
    </div>
    <p aria-live="polite"></p>
    <div class="pv-links"><small>Locale · dati simulati</small><a href="original.html">Confronta originale</a></div>`;
  const demo=document.createElement('a');
  demo.href=window.previewCapsules?'index.html':'index.html?prova=capsule';
  demo.textContent=window.previewCapsules?'Esci dalla prova':'Prova 2 → 3 capsule';
  bar.querySelector('.pv-links').append(demo);
  if(window.previewCapsules){
    bar.querySelector('small').textContent='Test locale · Mg 350 mg · K 1.400 mg';
    window.addEventListener('load',()=>setView('nutrition'),{once:true});
  }
  const select=bar.querySelector('select');
  for(const [name,ids] of [
    ['Combinazione',[20,0]],['Lettura e controlli',[1,2,3,4,18]],
    ['Superfici',[5,6,7,13]],['Movimento',[8,9,10]],['Illustrazioni',[11,12,14,15,16,17,19]]
  ]){
    const group=document.createElement('optgroup');group.label=name;
    for(const i of ids) group.append(new Option(guide[i][0],String(i)));
    select.append(group);
  }
  select.value=window.previewCapsules?'0':'20';
  const status=document.querySelector('#platform-local-status');
  status.after(bar);status.hidden=true;
  const root=document.documentElement;
  const reduced=matchMedia('(prefers-reduced-motion: reduce)');
  const cards='.view.active :is(.loSummary button,.os-card,.card,.n98-card,.t99-col)';
  let id=0, signature='', raf=0;
  const tag=document.createElement('output');
  tag.id='preview-size';document.body.append(tag);
  document.addEventListener('pointermove',e=>{
    if(![3,5,10,18,20].includes(id))return;
    const c=e.target.closest(id===3||id===18 ? cards+',.view.active button':'.loSummary button');
    tag.hidden=true;
    if(!c)return;
    const r=c.getBoundingClientRect();
    c.style.setProperty('--px',(e.clientX-r.left)+'px');
    c.style.setProperty('--py',(e.clientY-r.top)+'px');
    c.style.setProperty('--rotate',((e.clientX-r.left)/r.width-.5)*8+'deg');
    if(id===3||id===18){
      tag.textContent=id===3?Math.round(r.width)+' × '+Math.round(r.height)+' px · r '+getComputedStyle(c).borderTopLeftRadius:c.tagName.toLowerCase()+' · '+c.className;
      tag.style.left=Math.max(4,Math.min(innerWidth-220,e.clientX+12))+'px';
      tag.style.top=Math.min(innerHeight-48,e.clientY+16)+'px';tag.hidden=false;
    }
  });
  function art(card,i){
    const c=document.createElement('canvas');
    c.className='preview-art';c.width=260;c.height=180;c.setAttribute('aria-hidden','true');
    if(id===14){
      const gl=c.getContext('webgl2',{preserveDrawingBuffer:true,alpha:true});
      if(gl){
        const program=gl.createProgram();
        function attach(type,src){
          const shader=gl.createShader(type);
          gl.shaderSource(shader,'#version 300 es\n'+src);gl.compileShader(shader);
          gl.attachShader(program,shader);gl.deleteShader(shader);
        }
        attach(gl.VERTEX_SHADER,'void main(){gl_Position=vec4(gl_VertexID==1?3.:-1.,gl_VertexID==2?3.:-1.,0.,1.);}');
        attach(gl.FRAGMENT_SHADER,`precision highp float;out vec4 col;
          void main(){vec2 p=gl_FragCoord.xy/vec2(260.,180.);
          float t=sin(50.*p.y+5.*sin(p.x*6.+${i}.));
          col=vec4(.54,.91,.85,smoothstep(.8,1.,t));}`);
        gl.linkProgram(program);gl.useProgram(program);gl.drawArrays(gl.TRIANGLES,0,3);
        const bitmap=document.createElement('canvas');bitmap.width=c.width;bitmap.height=c.height;
        bitmap.className=c.className;bitmap.setAttribute('aria-hidden','true');
        bitmap.getContext('2d').drawImage(c,0,0);
        gl.deleteProgram(program);gl.getExtension('WEBGL_lose_context')?.loseContext();
        return bitmap;
      }
    }
    const g=c.getContext('2d');g.strokeStyle=g.fillStyle=getComputedStyle(card.querySelector('strong')).color;
    if(id===11){
      g.font='16px monospace';
      for(let x=0;x<24;x++)for(let y=0;y<10;y++)g.fillText(' .:-=+*#@'[Math.floor(4+4*Math.sin(x*.31+i+y*.45))],x*11,y*18+15);
    }else if(id===15){
      for(let j=0;j<20;j++){g.beginPath();g.moveTo(20*j,-15);g.lineTo(j*20-90,200);g.stroke();g.beginPath();g.moveTo(0,j*21);g.lineTo(260,j*21-100);g.stroke()}
      g.lineWidth=7;g.beginPath();g.moveTo(120,-5);g.bezierCurveTo(35,90,235,70,164,185);g.stroke();
    }else if(id===16){
      const shape=new THREE.TorusKnotGeometry(46,12,70,6,2,3);
      shape.rotateX(i*.45);const wire=new THREE.WireframeGeometry(shape),p=wire.attributes.position;
      g.translate(130,90);g.beginPath();
      for(let k=0;k<p.count;k+=2){g.moveTo(p.getX(k),p.getY(k));g.lineTo(p.getX(k+1),p.getY(k+1))}g.stroke();wire.dispose();shape.dispose();
    }else if(id===17||id===20){
      for(let x=0;x<16;x++)for(let y=0;y<10;y++)if(y>5+Math.cos(x*.6+i)*2){g.globalAlpha=(10-y)/8;g.fillRect(x*16,y*18,15,17)}
    }else if(id===19){
      g.filter='blur(12px)';g.globalAlpha=.22;
      for(let x=0;x<18;x++){g.beginPath();g.arc(x*16,100+30*Math.cos(x*.5+i),38+10*Math.sin(x),0,7);g.fill()}
    }else{
      for(let j=0;j<22;j++){g.beginPath();for(let x=0;x<260;x++)g.lineTo(x,90+38*Math.sin(x*.032+i+j*.17)+j*3);g.stroke()}
    }
    return c;
  }
  function apply(){
    const items=[...document.querySelectorAll('.loSummary button')];
    const current=document.querySelector('.view.active');
    const key=id+'-'+current?.id;
    if(key!==signature){
      signature=key;
      if((id===8||id===20)&&items.length&&!reduced.matches&&current?.id==='today'){
        animation=gsap.fromTo(items,{y:14,opacity:.25},{y:0,opacity:1,stagger:.06,duration:.38,ease:'power2.out',clearProps:'transform,opacity'});
      }
    }
    items.forEach((el,i)=>{
      if(id===5||id===20)el.style.setProperty('--pv-tint',getComputedStyle(el.querySelector('strong')).color);
      if(el.querySelector('.preview-art'))return;
      if(id===20&&el.dataset.deskGo==='habits')el.append(art(el,i));
      if(id===12){
        const d=document.createElement('css-doodle');d.className='preview-art';d.textContent=':doodle { @grid: 6 / 96px; } background:@pick(#d2b1ff,#65dec8,#ffd897);border-radius:100% 0;transform:rotate(@pick(0deg,90deg));margin:1px;';el.append(d);
      }else if([11,14,15,16,17,19].includes(id))el.append(art(el,i));
      if(id===13){const mix=spectral.mix([new spectral.Color('#6ee4c5'),4-i],[new spectral.Color('#cb9aff'),i+1]);el.style.setProperty('--mix',mix.toString())}
    });
    const todo=document.querySelector('#today .d-todo');
    if(todo){
      if(id===7||id===20)todo.style.setProperty('background-image','var(--pv-paper)','important');
      else if(todo.style.backgroundImage==='var(--pv-paper)')todo.style.removeProperty('background-image');
    }
    const title=document.querySelector('.w9-ban b');
    if((id===9||id===20)&&!reduced.matches&&title&&!title.querySelector('.preview-art')){
      const t=document.createElement('tegaki-renderer');t.className='preview-art';t.font=window.lifeFont;t.setAttribute('speed','1.6');t.setAttribute('aria-hidden','true');t.setAttribute('text',title.textContent);title.append(t);
    }
  }
  function queue(){cancelAnimationFrame(raf);raf=requestAnimationFrame(apply)}
  let animation, before=false;
  const jump=bar.querySelector('#pv-jump'), replay=bar.querySelector('#pv-replay');
  const picker=bar.querySelector('input'), auto=bar.querySelector('#pv-auto');
  const dock=document.createElement('div');
  dock.id='preview-compare';dock.hidden=true;
  const pair=bar.querySelector('.pv-pair');
  const home=document.createElement('button');
  home.textContent='↑ Effetti';
  home.onclick=()=>bar.scrollIntoView({block:'start',behavior:reduced.matches?'instant':'smooth'});
  dock.append(pair.cloneNode(true),home);
  document.body.append(dock);
  function dockPosition(){
    dock.hidden=select.value==='0'||pair.getBoundingClientRect().bottom>=0||
      !document.querySelector('#today.view.active');
  }
  window.addEventListener('scroll',dockPosition,{passive:true,capture:true});
  new MutationObserver(dockPosition).observe(document.body,{attributes:true,attributeFilter:['data-view']});
  const switches=[...pair.children,...dock.querySelectorAll('[data-side]')];
  function show(){
    const choice=Number(select.value);
    id=before?0:choice;
    signature=''; root.dataset.preview=id; tag.hidden=true;
    if(animation){animation.progress(1).kill();animation=null}
    document.querySelectorAll('.preview-art').forEach(el=>el.remove());
    const motion=[8,9,10,20].includes(choice);
    const help=bar.querySelector('p');
    help.textContent=before?'Stessa pagina, con lo stile di base. Premi Dopo per riattivare la prova.':guide[choice][1];
    if(!before&&reduced.matches&&motion)help.textContent+=' Movimento ridotto è attivo. Le animazioni sono ferme.';
    switches.forEach(button=>button.setAttribute('aria-pressed',String((button.dataset.side==='before')===before)));
    bar.querySelector('.pv-pair').hidden=!choice;
    dockPosition();
    jump.hidden=!choice;
    replay.hidden=![8,9,20].includes(choice)||reduced.matches;
    bar.querySelector('#pv-color').hidden=![5,20].includes(choice);
    queue();
  }
  function focusExample(){
    if(document.querySelector('.view.active')?.id!=='today')setView('today');
    requestAnimationFrame(()=>{
      const target=document.querySelector(guide[Number(select.value)][2]||'.loSummary');
      if(!target)return;
      target.scrollIntoView({block:'center',behavior:reduced.matches?'instant':'smooth'});
      if(!reduced.matches)target.animate([{outline:'2px solid currentColor',outlineOffset:'4px'},{outline:'2px solid transparent',outlineOffset:'8px'}],{duration:1100});
    });
  }
  select.onchange=()=>{before=false;show()};
  switches.forEach(b=>b.onclick=()=>{before=b.dataset.side==='before';show()});
  jump.onclick=focusExample;
  replay.onclick=()=>{before=false;if(document.querySelector('.view.active')?.id!=='today')setView('today');show()};
  picker.oninput=()=>{root.style.setProperty('--pv-choice',picker.value);auto.setAttribute('aria-pressed','false');if(before){before=false;show()}};
  auto.onclick=()=>{root.style.removeProperty('--pv-choice');auto.setAttribute('aria-pressed','true')};
  auto.setAttribute('aria-pressed','true');
  reduced.addEventListener('change',show);
  new MutationObserver(queue).observe(document.querySelector('main')||document.body,{childList:true,subtree:true});
  select.onchange();
})();
