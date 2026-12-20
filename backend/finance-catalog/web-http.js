/** Off by default. This boot file is served only by the synthetic test host. */
window.lifeOSSharedFinancePreview.mount(Object.fromEntries(["read","preview","commit","undo"].map(action=>[
  action,async (...args)=>{
    const res=await fetch("/api/finance-catalog-stage",{
      method:"POST",credentials:"same-origin",headers:{"content-type":"application/json"},
      body:JSON.stringify([action,...args])
    });
    let body;
    try{body=await res.json();}catch{throw Error("Catalogo di prova non disponibile.");}
    if(!res.ok||!body?.data)throw Error(body?.error?.message||"Il server di prova non ha concluso l'operazione.");
    return body.data;
  }
])));
