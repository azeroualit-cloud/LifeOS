(() => {
  const selector = '.nav button[data-view],.os-category-tabs,.finance-tabs';
  const tabs = '.os-category-tabs,.finance-tabs';
  let scheduled = false;
  function sync() {
    scheduled = false;
    document.querySelectorAll('.nav button[data-view]').forEach(button => {
      if (button.classList.contains('active')) button.setAttribute('aria-current', 'page');
      else button.removeAttribute('aria-current');
    });
    document.querySelectorAll(tabs).forEach(strip => {
      const active = strip.querySelector('button.active');
      if (!active) return;
      const left = active.offsetLeft, right = left + active.offsetWidth;
      if (left < strip.scrollLeft) strip.scrollLeft = left;
      else if (right > strip.scrollLeft + strip.clientWidth) strip.scrollLeft = right - strip.clientWidth;
    });
  }
  function relevant(record) {
    const target = record.target;
    if (target.nodeType !== 1) return false;
    // A class change outside navigation cannot change the active tab or page.
    if (target.matches(selector) || target.closest(tabs)) return true;
    if (record.type === 'attributes') return false;
    // Whole strips/buttons can be recreated by a render; also handle removals.
    return [...record.addedNodes, ...record.removedNodes].some(node =>
      node.nodeType === 1 && (node.matches(selector) || node.querySelector(selector)));
  }
  const shell = document.querySelector('.shell');
  if (shell) new MutationObserver(records => {
    if (!scheduled && records.some(relevant)) {
      scheduled = true;
      requestAnimationFrame(sync);
    }
  }).observe(shell, {subtree:true, childList:true, attributes:true, attributeFilter:['class']});
  sync();
})();
