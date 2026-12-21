/* Each demo owns its DOM and releases animation handles on navigation. */
window.lifeLab = function(id, host) {
  id = Number(id);
  const box = document.createElement('div');
  host.replaceChildren(box);
  if (id < 8) return window.lifeTaste(id,box);
  if (id > 14) return window.lifeWorlds(id,box);
  const root = box.attachShadow({mode:'open'});
  const [label,source,action] = [
    ['GSAP 3.15.1','https://gsap.com/','Ripeti'],
    ['Tegaki 1.1.0 · Caveat','https://github.com/gkurt/tegaki','Riscrivi'],
    ['Hairline · studio originale','https://github.com/lucasmarkes/hairline','Apri i livelli'],
    ['ascii.rest · studio originale',null,'Cambia profilo'],
    ['CSS Doodle 0.76','https://github.com/css-doodle/css-doodle','Rigenera'],
    ['Spectral.js 3.0','https://github.com/rvanwijnen/spectral.js','Inverti colori'],
    ['GLSL Studies · shader originale','https://github.com/gokayfem/glsl-studies','Cambia luce']
  ][id-8];
  root.innerHTML = `<style>
    *{box-sizing:border-box}section{background:#102e27;border-radius:20px;overflow:hidden;color:#f5f6ef}
    article{height:320px;display:grid;place-items:center;overflow:hidden}
    footer{display:flex;align-items:center;justify-content:space-between;gap:12px;padding:16px;flex-wrap:wrap;border-top:1px solid #ffffff27}
    a{color:inherit;text-underline-offset:4px}button{background:#d6e5c4;border:none;border-radius:24px;padding:12px 20px;color:#153e33;font:inherit;cursor:pointer}
    svg,canvas{width:100%;height:100%;display:block}pre{font:clamp(7px,1.3vw,16px)/1 monospace;color:#dcf4ac}
    input{accent-color:#fed488;width:100%}tegaki-renderer{font-size:clamp(42px,8vw,82px);color:#e6ffa4}
    </style><section><article></article><footer><small></small><button>${action}</button></footer></section>`;
  const stage=root.querySelector('article'), button=root.querySelector('button');
  const credit=document.createElement(source?'a':'span');
  if(source){credit.href=source;credit.target='_blank';credit.rel='noopener noreferrer'}
  credit.textContent=label; root.querySelector('small').append(credit);
  const reduced=matchMedia('(prefers-reduced-motion: reduce)').matches;
  let toggle=false, cleanup=()=>{};
  if(id===8){
    stage.innerHTML='<div style="width:76%">'+['Magnesio · 57%','Potassio · 62%','Energia · 78%'].map((l,i)=>
      `<p>${l}</p><div style="border-radius:8px;background:#ffffff20"><div style="height:14px;border-radius:8px;width:${[57,62,78][i]}%;background:${['#fdb680','#d6e5c4','#9bd7d1'][i]}"></div></div>`).join('')+'</div>';
    const bars=Array.from(stage.querySelectorAll('div>div>div'));
    const draw=()=>{gsap.killTweensOf(bars);gsap.fromTo(bars,{scaleX:0,transformOrigin:'left'},{scaleX:1,duration:reduced?0:1,stagger:reduced?0:.14,ease:'power3.out'})};
    button.onclick=draw;draw();cleanup=()=>gsap.killTweensOf(bars);
  } else if(id===9){
    const text=document.createElement('tegaki-renderer');
    text.font=window.lifeFont;text.setAttribute('text','Un passo alla volta');
    stage.append(text);button.onclick=()=>text.restart();cleanup=()=>text.pause();
  } else if(id===10){
    const draw=(gap=26,x=0)=>{stage.innerHTML=`<svg viewBox="0 0 400 320" aria-label="Tre piani del diario">${[2,1,0].map((n)=>`<g transform="translate(${200+x*(n-1)} ${160+gap*(n-1)})" stroke="#d7f0bc" fill="#174438"><path d="M-112 0 0 -52 112 0 0 52Z M-112 0v9L0 61l112-52V0L0 52Z"/><path stroke="#fbb77a" fill="none" d="M-70 0l32 -15 34 15 37-18 33 16"/></g>`).join('')}</svg>`};
    stage.onpointermove=e=>{const r=stage.getBoundingClientRect();draw(15+70*(e.clientY-r.top)/r.height,80*((e.clientX-r.left)/r.width-.5))};
    button.onclick=()=>draw((toggle=!toggle)?80:26);draw();
  } else if(id===11){
    const pre=document.createElement('pre');stage.append(pre);
    const draw=phase=>{pre.textContent=Array.from({length:22},(_,y)=>Array.from({length:56},(_,x)=>{
      const d=y-11-4*Math.sin(x*.15+phase)-2*Math.cos(x*.34-phase);
      return ' .:+=*#%@'[Math.max(0,8-Math.floor(Math.abs(d)))]
    }).join('')).join('\n')};
    stage.onpointermove=e=>draw(e.clientX/50);button.onclick=()=>draw((toggle=!toggle)?3:0);draw(0);
  } else if(id===12){
    const tile=document.createElement('css-doodle');
    tile.textContent=':doodle { @grid: 14 / 280px; } background:@pick(#d6e5c4,#faad70,#5b9881);border-radius:100% 0;transform:rotate(@pick(0deg,90deg));margin:1px;';
    stage.append(tile);button.onclick=()=>tile.update();
  } else if(id===13){
    stage.innerHTML='<div style="width:80%"><div style="display:flex;height:130px;border-radius:18px;overflow:hidden"></div><p></p><input aria-label="Proporzione di pigmento" type="range" value="50"></div>';
    const input=stage.querySelector('input'), strip=stage.querySelector('div>div');
    const colors=['#ffc638','#105cbd'].map(v=>new spectral.Color(v));
    const mix=x=>spectral.mix([colors[0],1-x],[colors[1],x]).toString();
    const draw=()=>{strip.innerHTML=Array.from({length:15},(_,i)=>`<i style="flex:1;background:${mix(i/14)}"></i>`).join('');stage.querySelector('p').textContent=input.value+'%  ·  '+mix(input.value/100);stage.style.background=mix(input.value/100)};
    input.oninput=draw;button.onclick=()=>{colors.reverse();draw()};draw();
  } else {
    const canvas=document.createElement('canvas');canvas.width=1080;canvas.height=420;stage.append(canvas);
    const gl=canvas.getContext('webgl2');
    if(!gl){stage.textContent='WebGL 2 non disponibile';button.disabled=true;return}
    const program=gl.createProgram();
    function shader(type,src){
      const s=gl.createShader(type);gl.shaderSource(s,'#version 300 es\n'+src);gl.compileShader(s);
      if(!gl.getShaderParameter(s,gl.COMPILE_STATUS))throw Error(gl.getShaderInfoLog(s));
      gl.attachShader(program,s);gl.deleteShader(s)
    }
    shader(gl.VERTEX_SHADER,'void main(){gl_Position=vec4(gl_VertexID==1?3.:-1.,gl_VertexID==2?3.:-1.,0.,1.);}');
    shader(gl.FRAGMENT_SHADER,`precision highp float;uniform float phase;out vec4 col;
      void main(){vec2 p=(gl_FragCoord.xy-vec2(540,210))/420.;
      float r=length(p+vec2(.15*cos(phase),.08*sin(phase)));
      float v=.5+.5*cos(r*54.+sin(p.x*11.+phase)*2.+phase);
      col=vec4(mix(vec3(.035,.14,.12),vec3(.87,.98,.63),pow(v,4.)*exp(-r)),1.);}`);
    gl.linkProgram(program);gl.useProgram(program);
    const phase=gl.getUniformLocation(program,'phase');
    const draw=t=>{gl.uniform1f(phase,t);gl.drawArrays(gl.TRIANGLES,0,3)};
    stage.onpointermove=e=>draw(e.clientX/58);button.onclick=()=>draw((toggle=!toggle)?4:0);draw(0);
    cleanup=()=>{gl.deleteProgram(program);gl.getExtension('WEBGL_lose_context')?.loseContext()};
  }
  return cleanup;
};
