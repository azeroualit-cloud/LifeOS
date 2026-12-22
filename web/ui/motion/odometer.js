(() => {
  "use strict";
  const reduced = matchMedia("(prefers-reduced-motion: reduce)");
  // Keys survive the dashboard's innerHTML replacement. Only numeric display strings are cached.
  const values = new Map();
  const local = new WeakMap();
  document.addEventListener("lifeos:leave-dashboard", () => {
    for (const key of values.keys()) if (key.startsWith("dashboard-")) values.delete(key);
  });
  function update(el) {
    const key = el.dataset.odometer || el;
    const value = el.textContent;
    const cache = typeof key === "string" ? values : local;
    const previous = cache.get(key);
    const month = el.dataset.rpMonth;
    const old = previous?.month === month ? previous?.value : undefined;
    if (value === old) return;
    if (!/^[\d\s.,:/+−%€-]+$/.test(value) || !/\d/.test(value)) {
      cache.delete(key);
      return;
    }
    cache.set(key, {month, value});
    if (!old || reduced.matches || !el.animate) return;
    if (month && old.replace(/\d/g,'0') !== value.replace(/\d/g,'0')) return;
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
  reduced.addEventListener("change", () => {
    if (reduced.matches) document.querySelectorAll(".life-digit").forEach(digit =>
      digit.getAnimations?.().forEach(animation => animation.cancel()));
  });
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
