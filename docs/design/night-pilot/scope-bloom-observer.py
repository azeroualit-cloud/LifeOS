"""Move one global Bloom-specific observer to its stable view root."""
from pathlib import Path
import sys

BEFORE = '  new MutationObserver(() => { if (!document.querySelector("#bloom")) return; addBtn(); cards().forEach((c) => c.classList.toggle("ux-sel", sel.has(c.dataset.nbItem))); }).observe(document.body, { childList: true, subtree: true });'
AFTER = '''  // Bloom replaces its own descendants in renderBloom; other views and dialogs do not affect selection.
  const bloomRoot = document.getElementById("bloom");
  if (bloomRoot) {
    const syncSelection = () => {
      addBtn();
      cards().forEach((c) => c.classList.toggle("ux-sel", sel.has(c.dataset.nbItem)));
    };
    new MutationObserver(syncSelection).observe(bloomRoot, { childList: true, subtree: true });
    syncSelection();
  }'''

def transform(html):
    if html.count(BEFORE) != 1:
        raise ValueError("Bloom observer not found exactly once")
    return html.replace(BEFORE, AFTER, 1)

if __name__ == '__main__':
    source,dest=map(Path,sys.argv[1:])
    dest.write_text(transform(source.read_text()))
