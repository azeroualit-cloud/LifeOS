export async function request(method, args, deskTag, deskFields, contract) {
  // A stalled read must not trap navigation. Never automatically retry writes:
  // a dropped response does not prove the server rolled the operation back.
  const controller = new AbortController(),
    timer = setTimeout(() => controller.abort(), 20000);
  try {
    const r = await fetch("/api/" + method, {
      method: "POST",
      headers: { "content-type": "application/json", "X-LifeOS-Plans-Version": "2", ...(deskTag===null?{}:{"X-Desk-Read":"1","X-Desk-Hash":deskTag,"X-Desk-Parts":JSON.stringify(deskFields)}) },
      body: JSON.stringify(args),
      signal: controller.signal,
    });
    const deskHash=r.headers.get("X-Desk-Hash");
    if(globalThis.lifeDesk)globalThis.lifeDesk.reads+=Number(r.headers.get("X-Desk-Rows"))||0;
    if(deskHash && deskTag!==null && r.status===204)return {same:true,deskHash};
    if (!r.ok) {
      const raw = (await r.text()).slice(0, 500);
      let message = raw;
      try { message = JSON.parse(raw).error || raw; } catch {}
      if(r.headers.get('content-type')?.includes('text/html')||/<(?:!doctype|html|head|body)\b/i.test(raw))
        message=[429,500,502,503,504].includes(r.status)?'Il server è momentaneamente occupato. Riprova tra poco.':'Il server non ha restituito dati validi. Verifica l’accesso e riprova.';
      if (method.includes("FinancePlan") && (r.status === 404 || message.trim() === "Operazione non disponibile.")) message = contract.plansUnavailable;
      throw Error(r.status === 401 ? "Sessione scaduta. Riapri l’app e accedi." : message);
    }
    if (
      !(r.headers.get("content-type") || "").includes("application/json")
    )
      throw Error("Sessione non disponibile. Riapri l’app e accedi.");
    if(deskHash&&deskTag!==null){
      const bytes=await r.arrayBuffer();
      return {deskHash,delta:r.headers.get("X-Desk-Delta")==="1",bytes:bytes.byteLength,value:JSON.parse(new TextDecoder().decode(bytes))};
    }
    return await r.json();
  } catch (error) {
    if (error.name === "AbortError")
      throw Error(
        method.startsWith("get")
          ? "Connessione lenta. Riprova a caricare la schermata."
          : "Risposta non ricevuta. Aggiorna e verifica il salvataggio prima di riprovare.",
      );
    throw error;
  } finally {
    clearTimeout(timer);
  }
}
