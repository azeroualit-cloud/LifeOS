/* PDF 36–60. Keep the existing label as the accessible name and its hint intact. */
(() => {
  const install = () => {
    const host = document.getElementById('nb-dialog');
    if (!host) return;
    function prepare() {
      const form = host.querySelector('form[data-nb-form="food"], #fd-form');
      if (!form) return;
      for (const field of form.querySelectorAll('label.wide > input:not([type])')) {
        const label = field.parentElement;
        if (label.childNodes.length !== 2 || label.firstChild.nodeType !== Node.TEXT_NODE ||
            field.readOnly || field.disabled || !label.firstChild.textContent.trim()) continue;
        const caption = document.createElement('span');
        label.prepend(caption);
        caption.append(caption.nextSibling);
        label.classList.add('life-floating');
        if (!field.placeholder) field.placeholder = ' ';
      }
    }
    prepare();
    new MutationObserver(prepare).observe(host, {childList:true});
  };
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', install, {once:true});
  else install();
})();
