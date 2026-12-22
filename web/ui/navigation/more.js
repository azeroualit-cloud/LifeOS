(() => {
  const views = ['nutrition', 'bloom', 'alerts', 'stats', 'admin'];
  const more = document.querySelector('[data-nav-more]');
  const sheet = document.getElementById('nav-more-sheet');
  if (!more || !sheet) return;
  const items = () => [...sheet.querySelectorAll('button[data-view]')];
  function fill() {
    const buttons = views.map(v => document.querySelector(`.nav button[data-view="${v}"]`))
      .filter(b => b && !b.hidden && getComputedStyle(b).visibility !== 'hidden' && !b.closest('[hidden]'))
      .map(b => {
        const clone = b.cloneNode(true);
        clone.removeAttribute('id');
        clone.setAttribute('role','menuitem');
        return clone;
      });
    sheet.replaceChildren(...buttons);
  }
  function close(focus) {
    sheet.hidden = true;
    more.setAttribute('aria-expanded','false');
    focus?.focus({preventScroll:true});
  }
  function title() {
    const heading=document.getElementById('page-title');
    if (heading) heading.tabIndex=-1;
    return heading;
  }
  more.addEventListener('click', e => {
    e.stopPropagation();
    if (!sheet.hidden) return close(more);
    fill();
    sheet.hidden=false;
    more.setAttribute('aria-expanded','true');
    items()[0]?.focus({preventScroll:true});
  });
  document.addEventListener('click', e => {
    if (sheet.hidden) return;
    const selection=e.target.closest?.('[data-view]');
    if (sheet.contains(selection)) {
      // Navigation's own delegated handler updates the view/title on this event.
      setTimeout(() => close(document.querySelector('.view.active')?.id===selection.dataset.view ? title() : more));
    } else if (!sheet.contains(e.target)) {
      setTimeout(() => close(sheet.contains(document.activeElement) ? more : null));
    }
  });
  document.addEventListener('keydown', e => {
    if (sheet.hidden) return;
    if (e.key==='Escape') {
      e.preventDefault();
      close(more);
      return;
    }
    const buttons=items();
    const index=buttons.indexOf(document.activeElement);
    if (index<0 || !buttons.length) return;
    const next={ArrowDown:(index+1)%buttons.length,ArrowUp:(index+buttons.length-1)%buttons.length,Home:0,End:buttons.length-1}[e.key];
    if (next===undefined) return;
    e.preventDefault();
    buttons[next].focus({preventScroll:true});
  });
  function sync() {
    more.classList.toggle('active',views.includes(document.querySelector('.view.active')?.id));
  }
  // The actual view sections change class; don't observe their descendant renders.
  const observer=new MutationObserver(sync);
  for (const section of document.querySelectorAll('.view')) {
    observer.observe(section,{attributes:true,attributeFilter:['class']});
  }
  sync();
})();
