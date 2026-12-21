(() => {
  const sources = ['originalankur/maptoposter','mrdoob/three.js','xikhar/pixelcore','wheresryan22/anatomy','lovisdotio/cloud-lab'];
  const notes = [
    'Poster originale con strade simulate. Nessun dato cartografico reale.',
    'Scena originale in Three.js r160, con proiezione su Canvas per funzionare anche senza WebGL.',
    'Pixel art originale a strati, disegnata in tempo reale. La skill non viene eseguita.',
    'Modello isometrico originale di un filtro a tre stadi. La skill non viene eseguita.',
    'Studio originale in 2D con particelle illuminate e vento. Non usa il motore volumetrico WebGL del progetto.'
  ];
  window.lifeWorlds = (id, host) => {
    id = Number(id);
    const shell = document.createElement('div');
    host.append(shell);
    const root = shell.attachShadow({mode:'open'});
    root.innerHTML = `<style>
      :host{display:block;color:inherit;font:inherit}
      *{box-sizing:border-box}
      canvas{display:block;width:100%;height:auto;border-radius:16px}
      div{display:flex;gap:12px;align-items:center;flex-wrap:wrap;margin:16px 0}
      button,input{font:inherit;color:inherit;accent-color:#249989}
      button,input[type=text]{min-height:44px;background:transparent;border:1px solid currentColor;border-radius:12px;padding:8px 13px;max-width:100%}
      button{cursor:pointer} button:hover{background:#80949426}
      label{display:grid;gap:4px;font-size:14px}input[type=range]{width:132px;height:24px}
      p{font-size:14px;line-height:1.55;margin:10px 0}a{color:inherit;text-underline-offset:3px}
    </style><canvas width="900" height="510"></canvas><div></div><p role="status"></p><p>${notes[id-15]} <a target="_blank" rel="noopener noreferrer" href="https://github.com/${sources[id-15]}">Fonte · ${sources[id-15]} ↗</a></p>`;
    const canvas = root.querySelector('canvas'), ctx = canvas.getContext('2d'), controls = root.querySelector('div'), status = root.querySelector('p');
    canvas.setAttribute('aria-label',['Poster di una città immaginaria','Nodo tridimensionale','Paesaggio alpino in pixel art','Esploso di un filtro','Cielo con nuvole'][id-15]);
    let frame, time = 0, last = 0, moving = !matchMedia('(prefers-reduced-motion: reduce)').matches, draw, dispose;
    function button(label, fn) {
      const b = document.createElement('button');
      b.type='button'; b.textContent=label; b.onclick=()=>{fn(b);draw()}; controls.append(b); return b;
    }
    function input(title, value, max) {
      const l=document.createElement('label'), el=document.createElement('input');
      el.type=max?'range':'text';
      if(max) {el.min=0;el.max=max} else el.maxLength=21;
      el.value=value;l.append(title,el);controls.append(l);el.oninput=()=>draw();return el;
    }
    function random(seed) {return ()=>((seed=Math.imul(seed,1664525)+1013904223>>>0)/4294967296)}
    function line(points, color, width, fill=false) {
      ctx.beginPath();for(const [x,y] of points) ctx.lineTo(x,y);
      if(fill){ctx.fillStyle=color;ctx.fill()}else{ctx.strokeStyle=color;ctx.lineWidth=width;ctx.stroke()}
    }
    function gradient(a,b) {
      const g=ctx.createLinearGradient(0,0,0,canvas.height);g.addColorStop(0,a);g.addColorStop(1,b);
      ctx.fillStyle=g;ctx.fillRect(0,0,canvas.width,canvas.height);
    }
    if(id===15){
      const name=input('Titolo','Valleverde'), zoom=input('Scala',40,100);
      let palette=0;
      const themes=[['#efe9d9','#554537','#80aca9'],['#10273b','#d8c397','#326589'],['#c8543b','#fff1d2','#662f37']];
      button('Cambia colori',()=>palette=(palette+1)%3);
      button('Salva PNG',()=>{const a=document.createElement('a');a.href=canvas.toDataURL();a.download='poster.png';a.click()});
      draw=()=>{
        const [paper,ink,water]=themes[palette],rand=random(945);
        gradient(paper,paper);
        ctx.save();ctx.beginPath();ctx.rect(21,21,858,365);ctx.clip();ctx.translate(450,196);
        const scale=.8+zoom.value/95;ctx.scale(scale,scale);
        ctx.rotate(-.29);
        for(let i=-45;i<=45;i++){
          const n=i*15+rand()*5;
          for(const d of [1,-1]){
            ctx.save();ctx.rotate(d===1?0:1.54);
            line([[-700,n],[-180,n+rand()*12],[60,n-4],[700,n+rand()*50]],ink,i%7===0?2.5:.65);ctx.restore();
          }
        }
        ctx.strokeStyle=water;ctx.lineWidth=28;ctx.beginPath();ctx.moveTo(-750,-50);ctx.bezierCurveTo(100,300,-145,-280,750,95);ctx.stroke();
        for(let i=1;i<=5;i++){ctx.beginPath();ctx.ellipse(32,-16,i*56,i*38,0,0,7);ctx.lineWidth=4;ctx.strokeStyle=paper;ctx.stroke();ctx.lineWidth=2;ctx.strokeStyle=ink;ctx.stroke()}
        ctx.restore();ctx.textAlign='center';ctx.fillStyle=ink;ctx.font='bold 48px Georgia';ctx.fillText(name.value.toUpperCase(),450,450,810);
        ctx.font='16px monospace';ctx.fillText('A T L A N T E   /   0 1',450,485);
      };
    }
    if(id===16) {
      const T=window.THREE;
      if(!T){status.textContent='Three.js locale assente.';return ()=>shell.remove()}
      const angle=input('Rotazione',18,360), size=input('Spessore',24,60);
      let geo, key, wire=false;
      const camera=new T.PerspectiveCamera(36,900/510,.1,100);camera.position.z=7;camera.updateMatrixWorld();
      const rotation=new T.Euler(),sun=new T.Vector3(-.6,.9,.4).normalize();
      button('Pieno / reticolo',()=>wire=!wire);
      draw=()=>{
        if(key!==size.value){key=size.value;geo?.dispose();geo=new T.TorusKnotGeometry(1.13,.08+key/105,105,14)}
        gradient('#101e36','#09111d');
        rotation.set(.5,time*.43+angle.value*Math.PI/180,.1);
        const points=[], normals=[], a=geo.attributes, indices=geo.index.array;
        for(let i=0;i<a.position.count;i++){
          const p=new T.Vector3().fromBufferAttribute(a.position,i).applyEuler(rotation).project(camera);
          points.push([450+p.x*450,255-p.y*255,p.z]);
          normals.push(new T.Vector3().fromBufferAttribute(a.normal,i).applyEuler(rotation).dot(sun));
        }
        const faces=[];
        for(let i=0;i<indices.length;i+=3){
          const x=indices[i],y=indices[i+1],z=indices[i+2],p=points[x],q=points[y],r=points[z];
          if((q[0]-p[0])*(r[1]-p[1])>(q[1]-p[1])*(r[0]-p[0]))continue;
          faces.push([p[2]+q[2]+r[2],p,q,r,(normals[x]+normals[y]+normals[z])/3]);
        }
        faces.sort((a,b)=>b[0]-a[0]);
        for(const [,p,q,r,n] of faces){
          const color='hsl('+(186-25*n)+' 76% '+(36+41*Math.max(0,n)+10*n)+'%)';
          if(!wire)line([p,q,r],color,0,true);
          line([p,q,r,p],color,.85);
        }
      };
      dispose=()=>geo?.dispose();
    }
    if(id===17) {
      canvas.width=300;canvas.height=170;canvas.style.imageRendering='pixelated';
      const speed=input('Velocità',35,100);let night=false;
      button('Giorno / notte',()=>night=!night);
      const rect=(x,y,w,h,c)=>{ctx.fillStyle=c;ctx.fillRect(Math.floor(x),Math.floor(y),w,h)};
      draw=()=>{
        const t=time*speed.value/5,rand=random(705);
        gradient(...(night?['#0b1136','#8269a4']:['#539bc9','#ffe0a6']));
        if(night)for(let i=0;i<100;i++)rect(rand()*300,rand()*85,1,1,'#eeeafa');
        for(let y=-13;y<=13;y++){const r=Math.round(Math.sqrt(169-y*y));rect(218-r,42+y,r*2,1,night?'#e7e1ff':'#fff1c1')}
        for(let j=0;j<3;j++){
          const c=(night?['#574881','#372d61','#201e40']:['#9b95ad','#567883','#215762'])[j];
          for(let x=0;x<300;x++){
            const u=x+t*(j+1);
            const y=77+j*23+Math.sin(u*.035+j)*16+Math.sin(u*.09)*6+Math.sin(u*.34)*2;
            rect(x,y,1,170,c);
            if(j===2&&x%2===0){const h=10+Math.sin(u*.83)*8;for(let i=0;i<h;i++)rect(x-(i>>2),y-h+i,1+(i>>2)*2,2,c)}
          }
        }
        rect(0,144,300,26,'#142d37');rect(0,144,300,3,'#719656');
        for(let i=0;i<64;i++)rect(((rand()*300-t*5)%300+300)%300,148+rand()*20,4,1,'#335462');
        const b=Math.round(Math.sin(t*1.7)),x=132;
        rect(x,121+b,15,12,'#27303f');rect(x+1,122+b,13,9,'#f1ba63');rect(x+6,124+b,9,5,'#132742');
        rect(x+11,125+b,2,2,'#7bf3ec');rect(x+2,133+b,11,8,'#d75e43');rect(x-3,133+b,5,7,'#f19d49');
        for(const s of [-1,1])rect(x+5+s*(3+b),140,4,4,'#101d2b');
      };
    }
    if(id===18) {
      const gap=input('Distanza tra gli strati',48,100);
      let selected=1;
      const layers=['Vaschetta','Membrana','Ingresso'];
      layers.forEach((v,i)=>button(v,()=>selected=i));
      draw=()=>{
        gradient('#f6f3eb','#dfebe8');
        status.textContent=['01 · La vaschetta raccoglie il liquido filtrato.','02 · La membrana trattiene le particelle più grandi dei pori.','03 · La piastra forata distribuisce il flusso.'][selected];
        for(let j=0;j<3;j++){
          const y=235+(1-j)*(45+gap.value*.95), x=405, active=j===selected;
          const a=[x-202,y],b=[x,y+92],c=[x+202,y],d=[x,y-92];
          const down=([x,y])=>[x,y+33];
          line([a,b,down(b),down(a)],active?'#ce6c33':'#537878',0,true);
          line([b,c,down(c),down(b)],active?'#914521':'#304c56',0,true);
          line([a,b,c,d],active?'#ffc181':'#98bdba',0,true);
          line([a,b,c,d,a], '#314757',2);
          for(let u=-4;u<=4;u++)for(let v=-4;v<=4;v++){
            ctx.beginPath();ctx.ellipse(x+(u-v)*21,y+(u+v)*9.4,j===1?3:8,j===1?1.7:4,0,0,7);
            ctx.fillStyle=j===0?'#64b7cd':'#2f5057';ctx.fill();
          }
          line([c,[655,y],[676,y-18]],'#33434a',2);
          ctx.fillStyle='#192e36';ctx.font=(active?'bold ':'')+'25px system-ui';ctx.fillText('0'+(j+1)+' '+layers[j],685,y-12,200);
        }
      };
    }
    if(id===19) {
      const wind=input('Vento',30,100),light=input('Luce',70,100);let seed=42;
      button('Nuova formazione',()=>seed++);
      draw=()=>{
        const rand=random(seed),l=light.value/100;
        gradient('hsl(220 55% '+(10+l*39)+'%)','hsl('+(23+l*174)+' 85% '+(50+l*36)+'%)');
        for(let j=0;j<8;j++){
          const x=((rand()*1450+time*wind.value*.3*(1+j*.12))%1450)-270,y=95+j*44;
          const points=[];
          for(let i=0;i<90;i++){
            const dx=(rand()-.5)*410,dy=rand()*115*(1-Math.abs(dx)/230);
            points.push([x+dx,y-dy,30+rand()*64,dy]);
          }
          points.sort((a,b)=>a[3]-b[3]);
          for(const [a,b,r,h] of points){
            const g=ctx.createRadialGradient(a,b,0,a,b,r);
            const c=h>48?'255,'+(180+Math.round(l*75))+','+(130+Math.round(l*125)):'84,100,132';
            g.addColorStop(0,'rgba('+c+',.36)');g.addColorStop(1,'rgba('+c+',0)');
            ctx.fillStyle=g;ctx.fillRect(a-r,b-r,r*2,r*2);
          }
        }
      };
    }
    function loop(now){
      if(!moving)return;
      if(now-last>40){time+=Math.min(.1,(now-last)/1000);last=now;draw()}
      frame=requestAnimationFrame(loop);
    }
    draw();
    if([16,17,19].includes(id)){
      button(moving?'Pausa':'Riproduci',b=>{
        moving=!moving;b.textContent=moving?'Pausa':'Riproduci';
        if(moving)frame=requestAnimationFrame(loop);else cancelAnimationFrame(frame);
      });
      if(moving)frame=requestAnimationFrame(loop);
    }
    return ()=>{moving=false;cancelAnimationFrame(frame);dispose?.();shell.remove()};
  };
})();
