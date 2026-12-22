"""Limit Bloom's selection refresh to its own rendered subtree."""
def patch(page):
    old='new MutationObserver(() => { if (!document.querySelector("#bloom")) return; addBtn(); cards().forEach((c) => c.classList.toggle("ux-sel", sel.has(c.dataset.nbItem))); }).observe(document.body, { childList: true, subtree: true });'
    new='''const bloomSelectionRoot=document.getElementById("bloom");
  if(bloomSelectionRoot){
    const refreshSelection=()=>{
      addBtn();
      if(sel.size)cards().forEach(c=>c.classList.toggle("ux-sel",sel.has(c.dataset.nbItem)));
    };
    new MutationObserver(refreshSelection).observe(bloomSelectionRoot,{childList:true,subtree:true});
    refreshSelection();
  }'''
    if page.count(old)!=1: raise ValueError('Bloom selection observer anchor missing or ambiguous')
    return page.replace(old,new)
