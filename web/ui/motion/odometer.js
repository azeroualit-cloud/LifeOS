(() => {
  "use strict";
  const reduced = matchMedia("(prefers-reduced-motion: reduce)");
  // Keys survive the dashboard's innerHTML replacement. Only numeric display strings are cached.
  const values = new Map();
  const local = new WeakMap();
  function update(el) {
    const key = el.dataset.odometer || el;
    const value = el.textContent;
    const cache = typeof key === "string" ? values : local;
    const old = cache.get(key);
    if (value === old) return;
    if (!/^[\d\s.,:+−%€-]+$/.test(value) || !/\d/.test(value)) {
      cache.delete(key);
      return;
    }
    cache.set(key, value);
    if (!old || reduced.matches || !el.animate) return;
    const fragment = document.createDocumentFragment();
    let plain = "";
    const digits = old.match(/\d/g).reverse();
    let index = (value.match(/\d/g) || []).length;
    for (const char of value) {
      if (!/\d/.test(char) || digits[--index] === char) {
        plain += char;
        continue;
      }
      if (plain) fragment.append(plain);
      plain = "";
      const digit = document.createElement("span");
      digit.className = "life-digit";
      digit.textContent = char;
      fragment.append(digit);
      digit.animate([{ transform: "translateY(38%)", opacity: .25 },
        { transform: "translateY(0)", opacity: 1 }], {duration: 180, easing: "ease-out"});
    }
    if (!fragment.childNodes.length) return;
    if (plain) fragment.append(plain);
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
    const roots = document.querySelectorAll("#today, #nutrition");
    const observer = new MutationObserver(records => {
      const changed = new Set();
      for (const {target, addedNodes} of records) {
        const owner = target.nodeType === 3 ? target.parentElement : target;
        if (owner?.matches(selector)) {
          changed.add(owner);
          continue;
        }
        for (const node of addedNodes) {
          if (node.nodeType !== 1 || !node.isConnected) continue;
          if (node.matches(selector)) changed.add(node);
          else if (node.childElementCount) node.querySelectorAll(selector).forEach(el => changed.add(el));
        }
      }
      changed.forEach(el => { if (el.isConnected) update(el); });
    });
    function watch(root) {
      root.querySelectorAll(selector).forEach(update);
      observer.observe(root, {childList:true, characterData:true, subtree:true});
    }
    // The site replaces content inside stable section nodes. Standalone previews
    // can mount the same component without the site shell.
    if (roots.length) roots.forEach(watch);
    else watch(document.body);
  }
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", start, {once:true});
  else start();
})();
