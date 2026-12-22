/* Preview-only switch, on the real dashboard and the current section. */
(() => {
  const names=['PDF · Controlli e spaziature','Unslop · Gerarchia','Impeccable · Contrasto','Dimensional Drawing · Misure','shadcn · Controlli','Canvas UI · Luce','Liquid Glass · Vetro','Looseleaf · Carta','GSAP · Entrata','Tegaki · Titolo','Hairline · Profondità','ASCII · Grafico','CSS Doodle · Trama','Spectral · Colore','GLSL · Onde','MapToPoster · Percorsi','Three.js · Geometria','Pixelcore · Pixel','Anatomy · Struttura','Cloud Lab · Nuvole'];
  const bar=document.createElement('div');
  bar.id='preview-tools';
  bar.innerHTML='<small>Locale · dati simulati</small><select aria-label="Variante grafica"></select><a href="original.html">Confronta originale</a>';
  const demo=document.createElement('a');
  demo.href=window.previewCapsules?'index.html':'index.html?prova=capsule';
  demo.textContent=window.previewCapsules?'Esci dalla prova':'Prova 2 → 3 capsule';
  bar.append(demo);
  if(window.previewCapsules){
    bar.querySelector('small').textContent='Test locale · Mg 350 mg · K 1.400 mg';
    window.addEventListener('load',()=>setView('nutrition'),{once:true});
  }
  const select=bar.querySelector('select');
  names.forEach((name,i)=>select.add(new Option(name,String(i))));
  const status=document.querySelector('#platform-local-status');
  status.after(bar);status.hidden=true;
  const root=document.documentElement;
  const reduced=matchMedia('(prefers-reduced-motion: reduce)');
  const cards='.view.active :is(.loSummary button,.os-card,.card,.n98-card,.t99-col)';
  let id=0, signature='', raf=0;
  const tag=document.createElement('output');
  tag.id='preview-size';document.body.append(tag);
  document.addEventListener('pointermove',e=>{
    if(![3,5,10,18].includes(id))return;
    const c=e.target.closest(cards+',.view.active button');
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
    }else if(id===17){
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
      if(id===8&&!reduced.matches)gsap.fromTo(document.querySelectorAll(cards),{y:8,opacity:.5},{y:0,opacity:1,stagger:.03,duration:.32,clearProps:'transform,opacity'});
    }
    items.forEach((el,i)=>{
      if(el.querySelector('.preview-art'))return;
      if(id===12){
        const d=document.createElement('css-doodle');d.className='preview-art';d.textContent=':doodle { @grid: 6 / 96px; } background:@pick(#d2b1ff,#65dec8,#ffd897);border-radius:100% 0;transform:rotate(@pick(0deg,90deg));margin:1px;';el.append(d);
      }else if([11,14,15,16,17,19].includes(id))el.append(art(el,i));
      if(id===13){const mix=spectral.mix([new spectral.Color('#6ee4c5'),4-i],[new spectral.Color('#cb9aff'),i+1]);el.style.setProperty('--mix',mix.toString())}
    });
    const title=document.querySelector('.w9-ban b');
    if(id===9&&title&&!title.querySelector('.preview-art')){
      const t=document.createElement('tegaki-renderer');t.className='preview-art';t.font=window.lifeFont;t.setAttribute('text',title.textContent);title.append(t);
    }
  }
  function queue(){cancelAnimationFrame(raf);raf=requestAnimationFrame(apply)}
  select.onchange=()=>{
    id=Number(select.value);root.dataset.preview=id;tag.hidden=true;
    document.querySelectorAll('.preview-art').forEach(el=>el.remove());
    queue();
  };
  new MutationObserver(queue).observe(document.querySelector('main')||document.body,{childList:true,subtree:true});
  select.onchange();
})();
