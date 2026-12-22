(() => {
  "use strict";
  const actions = {
    Eliminare: "Elimina", Spostare: "Sposta", Aprire: "Apri demo",
    Annullare: "Annulla pianificazione"
  };
  window.lifeConfirm = (message) => new Promise(resolve => {
    if (document.querySelector("dialog.life-confirm")) return resolve(false);
    const dialog = document.createElement("dialog");
    dialog.className = "life-confirm";
    dialog.setAttribute("aria-labelledby", "life-confirm-title");
    dialog.setAttribute("aria-describedby", "life-confirm-detail");
    dialog.innerHTML = '<header><h2 id="life-confirm-title"></h2><button type="button" aria-label="Chiudi">×</button></header><p id="life-confirm-detail"></p><footer><button type="button" autofocus></button><button type="button"></button></footer>';
    const [close, cancel, accept] = dialog.querySelectorAll("button");
    const verb = message.split(" ")[0];
    const split = message.lastIndexOf("?") + 1;
    dialog.querySelector("h2").textContent = message.slice(0, split) || "Confermare la modifica?";
    dialog.querySelector("p").textContent = message.slice(split).trim() ||
      (verb === "Eliminare" ? "La voce verrà rimossa dall’elenco." : "La modifica verrà salvata.");
    cancel.textContent = verb === "Annullare" ? "Mantieni" : "Annulla";
    accept.textContent = actions[verb] || "Conferma";
    if (verb === "Eliminare") accept.className = "life-danger";
    cancel.onclick = close.onclick = () => dialog.close();
    accept.onclick = () => dialog.close("accept");
    dialog.onclose = () => { dialog.remove(); resolve(dialog.returnValue === "accept"); };
    document.body.append(dialog);
    dialog.showModal();
    cancel.focus();
  });

})();
