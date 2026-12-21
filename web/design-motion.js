(() => {
  "use strict";
  const reduced = matchMedia("(prefers-reduced-motion: reduce)");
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

  // Keys survive the dashboard's innerHTML replacement. Only numeric display strings are cached.
  const values = new Map();
  const local = new WeakMap();
  function update(el) {
    const key = el.dataset.odometer || el;
    const value = el.textContent;
    const cache = typeof key === "string" ? values : local;
    const old = cache.get(key);
    if (!/^[\d\s.,:+−%€-]+$/.test(value) || !/\d/.test(value)) {
      cache.delete(key);
      return;
    }
    cache.set(key, value);
    if (!old || old === value || reduced.matches || !el.animate) return;
    const fragment = document.createDocumentFragment();
    const digits = old.match(/\d/g).reverse();
    let index = (value.match(/\d/g) || []).length;
    for (const char of value) {
      if (!/\d/.test(char) || digits[--index] === char) {
        fragment.append(char);
        continue;
      }
      const digit = document.createElement("span");
      digit.className = "life-digit";
      digit.textContent = char;
      fragment.append(digit);
      digit.animate([{ transform: "translateY(38%)", opacity: .25 },
        { transform: "translateY(0)", opacity: 1 }], {duration: 180, easing: "ease-out"});
    }
    el.replaceChildren(fragment);
  }
  window.lifeNumber = (el, text) => {
    if (el.textContent === String(text)) return;
    if (!el.dataset.odometer) el.dataset.odometer = "";
    update(el);
    el.textContent = text;
    update(el);
  };
  const selector = "[data-odometer]";
  function start() {
    document.querySelectorAll(selector).forEach(update);
    new MutationObserver(records => {
      const changed = new Set();
      for (const {target, addedNodes} of records) {
        if (target.matches?.(selector)) changed.add(target);
        for (const node of addedNodes) {
          if (node.nodeType !== 1) continue;
          if (node.matches(selector)) changed.add(node);
          node.querySelectorAll(selector).forEach(el => changed.add(el));
        }
      }
      changed.forEach(el => { if (el.isConnected) update(el); });
    }).observe(document.body, { childList: true, subtree: true });
  }
  if (document.body) start(); else document.addEventListener("DOMContentLoaded", start);
})();
