(() => {
  'use strict';
  const root = document.documentElement;
  const library = window.LiquidGlass;
  if (!library || library.version !== '1.0.2') return;
  const records = new Map();
  const reducedTransparency = matchMedia('(prefers-reduced-transparency: reduce)');
  const forcedColors = matchMedia('(forced-colors: active)');
  const FLOAT = '.sidebar,.nav-more-sheet,.ux-selbar,.page-fab,.sc-tip,.os-more-menu[open]>div,.b99-zoom button';
  const DIALOG = '.modal-wrap:not(.hidden)>.modal,.c1-host>#os-event-editor,#os-event-editor.os-inline-event,.n98-pop .n98-pop-box,.al9-dim .al9-modal,#admin #cat95 .cat-edit,.a100-dlg,.et101-modal,dialog[open]:is(#loDesk,.life-confirm,.lo-action-confirm,.os-release)';
  const surfaces = `${FLOAT},${DIALOG}`;
  const watch = `${surfaces},.view,.modal-wrap,.c1-host,.n98-pop,.al9-dim,.et101-back,.os-more-menu,.b99-zoom,dialog,.sidebar`;
  let frame = 0;
  const number = (name, fallback) => {
    const value = Number.parseFloat(getComputedStyle(root).getPropertyValue(name));
    return Number.isFinite(value) ? value : fallback;
  };
  function visible(el) {
    return el.isConnected && !el.closest('[hidden],.hidden,[aria-hidden="true"]') &&
      el.offsetWidth > 0 && el.offsetHeight > 0 && getComputedStyle(el).visibility === 'visible' &&
      getComputedStyle(el).display !== 'none';
  }
  function role(el) {
    if (!visible(el)) return null;
    const c = getComputedStyle(el);
    if (el.matches(DIALOG)) {
      if (el.matches('#os-event-editor.os-inline-event,#admin #cat95 .cat-edit') && c.position !== 'fixed') return null;
      if (el.matches('dialog') && !el.open) return null;
      return 'dialog';
    }
    if (!el.matches(FLOAT)) return null;
    if (c.position === 'fixed') return 'floating';
    if (el.matches('.nav-more-sheet') && c.position === 'absolute' && getComputedStyle(el.closest('.sidebar')||el.parentElement).position === 'fixed') return 'floating';
    if (el.matches('.os-more-menu[open]>div') && c.position === 'absolute') return 'popover';
    if (el.matches('.b99-zoom button') && getComputedStyle(el.closest('.b99-zoom')).position === 'absolute') return 'floating';
    return null;
  }
  const variables = ['--lifeos-engine-filter','--lifeos-lg-original-shadow'];
  function detach(el, state) {
    state.observer.disconnect();
    library.detach(el);
    el.classList.remove('lifeos-lg');
    if (state.addedLg) el.classList.remove('lg');
    el.removeAttribute('data-lifeos-lg-role');
    el.removeAttribute('data-lifeos-lg-scrim');
    for (const key of variables) el.style.removeProperty(key);
    el.style.backdropFilter = state.backdrop;
    el.style.webkitBackdropFilter = state.webkit;
    records.delete(el);
  }
  function attach(el, type) {
    const c = getComputedStyle(el);
    const state = { type, backdrop: el.style.backdropFilter, webkit: el.style.webkitBackdropFilter };
    // These two existing dialogs use a very large shadow as their scrim, not
    // a separate node. Preserve it; it cannot be replaced with a soft shadow.
    if (el.matches('#admin #cat95 .cat-edit,.a100-dlg')) {
      el.setAttribute('data-lifeos-lg-scrim','');
      el.style.setProperty('--lifeos-lg-original-shadow',c.boxShadow);
    }
    el.setAttribute('data-lifeos-lg-role',type);
    el.classList.add('lifeos-lg');
    // The package's decorative ::before rim must never replace a real handle,
    // label or indicator, and position:static cannot host that pseudo-element.
    state.addedLg = !el.classList.contains('lg') && c.position !== 'static' && getComputedStyle(el,'::before').content === 'none';
    if (state.addedLg) el.classList.add('lg');
    const dialog = type === 'dialog';
    library.attach(el,{
      preset: dialog ? 'tinted' : 'clear',
      blur: number(dialog ? '--lifeos-lens-dialog-frost' : '--lifeos-lens-float-frost',dialog?6:.5),
      fallbackBlur: number('--lifeos-lens-fallback',18),
      chromatic: dialog ? 0 : number('--lifeos-lens-chromatic',.05),
      lightAngle: number('--lifeos-lens-light',-135), fixedLight:true
    });
    const sync = () => {
      const filter = el.style.backdropFilter || el.style.webkitBackdropFilter;
      if (filter && el.style.getPropertyValue('--lifeos-engine-filter') !== filter) el.style.setProperty('--lifeos-engine-filter', filter);
    };
    sync();
    state.observer = new MutationObserver(sync);
    state.observer.observe(el,{attributes:true,attributeFilter:['style']});
    records.set(el,state);
  }
  function reconcile() {
    frame=0;
    const wanted=new Map();
    if (!reducedTransparency.matches && !forcedColors.matches) {
      const limit=number('--lifeos-lens-area',500000);
      for(const el of document.querySelectorAll(surfaces)) {
        const type=role(el);
        if(type && el.offsetWidth*el.offsetHeight<=limit) wanted.set(el,type);
      }
    }
    for(const [el,state] of records) if(!wanted.has(el)||wanted.get(el)!==state.type) detach(el,state);
    for(const [el,type] of wanted) if(!records.has(el)) attach(el,type);
  }
  function schedule(){if(!frame)frame=requestAnimationFrame(reconcile);}
  // One filtered observer. It does not scan every activity or nutrition row
  // on unrelated renders; transient overlays and view changes alone wake it.
  const interesting = node => node.nodeType===1 && (node.matches(watch)||node.querySelector(surfaces));
  const observer=new MutationObserver(mutations=>{
    for(const m of mutations){
      if(m.type==='childList') {
        if(m.target.nodeType===1 && m.target.matches(watch) || [...m.addedNodes,...m.removedNodes].some(interesting)){schedule();return;}
      } else if(m.target.nodeType===1) {
        if(m.attributeName==='style'){
          if((m.target.matches(surfaces)||records.has(m.target)) && (!!role(m.target)!==records.has(m.target))){schedule();return;}
        } else if(m.target.matches(watch)||records.has(m.target)){schedule();return;}
      }
    }
  });
  observer.observe(document.body,{childList:true,subtree:true,attributes:true,attributeFilter:['class','hidden','open','style','aria-hidden']});
  reducedTransparency.addEventListener('change',schedule);forcedColors.addEventListener('change',schedule);
  addEventListener('resize',schedule,{passive:true});
  window.__lifeosGlass=Object.freeze({get count(){return records.size;},get supported(){return library.supported;}});
  schedule();
})();
