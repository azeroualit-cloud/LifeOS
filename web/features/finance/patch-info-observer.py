"""Scope Finance info processing to the section that actually changed."""
def patch(page):
    start='<script id="lifeos-finance100">'
    if page.count(start)!=1: raise ValueError('Finance info script anchor')
    left=page.index(start);right=page.index('</script>',left)
    script=page[left:right]
    def once(old,new):
        nonlocal script
        if script.count(old)!=1: raise ValueError('Finance info observer anchor: '+old[:60])
        script=script.replace(old,new)
    once('  const run = () => {\n    document.querySelectorAll(SEL)', '  const run = (root) => {\n    root.querySelectorAll(SEL)')
    once('  let t = 0;\n  new MutationObserver(() => { clearTimeout(t); t = setTimeout(run, 60); }).observe(document.body, { childList: true, subtree: true });', '''  for(const id of ["movements","budget","analysis"]){
    const root=document.getElementById(id);if(!root)continue;
    let timer=0;
    new MutationObserver(()=>{clearTimeout(timer);timer=setTimeout(()=>run(root),60);}).observe(root,{childList:true,subtree:true});
    run(root);
  }''')
    once('  run();\n})();', '})();')
    return page[:left]+script+page[right:]
