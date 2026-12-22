(() => {
  const ns='http://www.w3.org/2000/svg';
  function svg(name,attrs) {
    const node=document.createElementNS(ns,name);
    for(const [key,value] of Object.entries(attrs))node.setAttribute(key,value);
    return node;
  }
  const filters=svg('svg',{width:0,height:0,'aria-hidden':true,style:'position:absolute;pointer-events:none'});
  document.body.append(filters);
  // Refract the backdrop along the inward normal of the rounded rectangle.
  // Neutral pixels leave the center undistorted. Text and icons are never filtered.
  function displacement(w,h,radius) {
    const canvas=document.createElement('canvas');
    canvas.width=w;canvas.height=h;
    const ctx=canvas.getContext('2d');
    const map=ctx.createImageData(w,h);
    const rim=Math.min(radius,12);
    for(let y=0;y<h;y++)for(let x=0;x<w;x++){
      const u=x+.5-w/2, v=y+.5-h/2;
      const a=Math.abs(u)-w/2+radius,b=Math.abs(v)-h/2+radius;
      const dx=Math.max(0,a),dy=Math.max(0,b);
      const length=Math.hypot(dx,dy);
      const depth=radius-length-Math.min(0,Math.max(a,b));
      const bend=depth>0&&depth<rim ? 124*Math.sin(Math.PI*depth/rim) : 0;
      const i=4*(y*w+x);
      map.data[i]=128-bend*Math.sign(u)*(length?dx/length:Number(a>b));
      map.data[i+1]=128-bend*Math.sign(v)*(length?dy/length:Number(b>=a));
      map.data[i+2]=128;map.data[i+3]=255;
    }
    ctx.putImageData(map,0,0);
    return canvas.toDataURL();
  }
  let serial=0;
  const lenses=new Map();
  function measure(el) {
    const style=getComputedStyle(el),w=el.offsetWidth,h=el.offsetHeight;
    const floating=style.position==='fixed'||(el.matches('.nav-more-sheet')&&
      style.position==='absolute'&&el.closest('.sidebar')?.hasAttribute('data-life-lens'));
    const old=lenses.get(el);
    if(!floating||!w||!h||!el.isConnected) {
      old?.filter?.remove();lenses.delete(el);
      el.removeAttribute('data-life-lens');el.style.removeProperty('--life-lens');
      return;
    }
    const r=Math.min(w/2,h/2,parseFloat(style.borderRadius)||16);
    const signature=[w,h,r].join('-');
    if(old?.signature===signature)return;
    old?.filter?.remove();
    el.setAttribute('data-life-lens','');
    el.style.removeProperty('--life-lens');
    lenses.set(el,{signature});
    if(w*h>500000||!CSS.supports('backdrop-filter','url("#lens") blur(2px)'))return;
    const id='life-lens-'+(++serial);
    const filter=svg('filter',{id,x:0,y:0,width:w,height:h,filterUnits:'userSpaceOnUse','color-interpolation-filters':'sRGB'});
    filter.append(svg('feImage',{href:displacement(w,h,r),x:0,y:0,width:w,height:h,preserveAspectRatio:'none',result:'normal'}),
      svg('feDisplacementMap',{in:'SourceGraphic',in2:'normal',scale:18,xChannelSelector:'R',yChannelSelector:'G'}));
    filters.append(filter);
    lenses.set(el,{signature,filter});
    el.style.setProperty('--life-lens','blur(5px) saturate(1.5) url("#'+id+'")');
  }
  const observed=new Set();
  const resize=new ResizeObserver(entries=>entries.forEach(({target})=>measure(target)));
  function bars(){
    for(const el of observed)if(!el.isConnected){resize.unobserve(el);observed.delete(el);measure(el)}
    for(const el of document.querySelectorAll('.sidebar,.nav-more-sheet,.ux-selbar')){
      if(!observed.has(el)){observed.add(el);resize.observe(el)}
      measure(el);
    }
  }
  const motion=matchMedia('(prefers-reduced-motion: reduce)');
  function dashboard() {
    const habits=document.querySelector('.loSummary [data-desk-go="habits"]');
    if(habits&&!habits.querySelector('.life-pixels')){
      const art=svg('svg',{class:'life-pixels','aria-hidden':true,viewBox:'0 0 160 100',preserveAspectRatio:'none',fill:'currentColor'});
      art.style.color=getComputedStyle(habits.querySelector('strong')).color;
      for(let x=0;x<16;x++)for(let y=0;y<10;y++)if(y>5+Math.cos(x*.6+3)*2){
        art.append(svg('rect',{x:x*10,y:y*10,width:9,height:9,opacity:(10-y)/8}));
      }
      habits.append(art);
    }
    const title=document.querySelector('.w9-ban b');
    if(!title)return;
    const previous=title.querySelector('tegaki-renderer');
    if(motion.matches){
      title.classList.remove('life-writing');previous?.remove();return;
    }
    if(previous||!title.textContent.trim()||!customElements.get('tegaki-renderer'))return;
    const pen=document.createElement('tegaki-renderer');
    pen.font=window.lifeFont;pen.setAttribute('speed','1.6');
    pen.setAttribute('text',title.textContent);pen.setAttribute('aria-hidden','true');
    title.append(pen);title.classList.add('life-writing');
  }
  motion.addEventListener('change',dashboard);
  const today=document.getElementById('today');
  if(today)new MutationObserver(dashboard).observe(today,{childList:true,subtree:true});
  const watch='.sidebar,.nav-more-sheet,.ux-selbar';
  new MutationObserver(records=>{
    for(const record of records)for(const el of [...record.addedNodes,...record.removedNodes]){
      if(el.nodeType===1&&(el.matches(watch)||el.querySelector(watch)))return bars();
    }
  }).observe(document.body,{childList:true,subtree:true});
  window.addEventListener('resize',bars,{passive:true});
  bars();dashboard();
})();
