/* UX-100: comportamenti. Nessuna dipendenza, nessun timer a ciclo. */
(() => {
  const $ = (s, r = document) => r.querySelector(s);
  const reduce = matchMedia("(prefers-reduced-motion: reduce)");
  /* 1. Scroll conservato per vista */
  const saved = {};
  if (typeof window.setView === "function") {
    const orig = window.setView;
    window.setView = function (view) {
      const prev = window.state?.view;
      if (prev) saved[prev] = window.scrollY;
      const r = orig.apply(this, arguments);
      requestAnimationFrame(() => window.scrollTo(0, saved[view] || 0));
      return r;
    };
  }
  /* 2. Bordi sfumati: finestre (verticale) e fasce scorrevoli (orizzontale) */
  const fade = (el) => {
    if (el.classList.contains("ux-fade")) {
      const t = Math.min(el.scrollTop, 20), b = Math.min(el.scrollHeight - el.clientHeight - el.scrollTop, 20);
      el.style.setProperty("--ux-ft", Math.max(0, t) + "px"); el.style.setProperty("--ux-fb", Math.max(0, b) + "px");
    } else if (el.classList.contains("ux-fade-x")) {
      const l = Math.min(el.scrollLeft, 20), r = Math.min(el.scrollWidth - el.clientWidth - el.scrollLeft, 20);
      el.style.setProperty("--ux-fl", Math.max(0, l) + "px"); el.style.setProperty("--ux-fr", Math.max(0, r) + "px");
    }
  };
  const arm = (root = document) => {
    root.querySelectorAll(".modal:not([data-ux]),.nb-chips:not([data-ux]),.chart-scroll:not([data-ux])").forEach((el) => {
      el.dataset.ux = "1";
      const horizontal = !el.classList.contains("modal");
      if (horizontal && el.scrollWidth <= el.clientWidth + 2) return;
      el.classList.add(horizontal ? "ux-fade-x" : "ux-fade");
      el.addEventListener("scroll", () => fade(el), { passive: true }); fade(el);
    });
  };
  new MutationObserver((ms) => {
    for (const m of ms) {
      if (m.type === "attributes" && m.target.classList?.contains("modal-wrap") && !m.target.classList.contains("hidden")) {
        requestAnimationFrame(() => {
          arm(m.target);
          /* 3. Fuoco in scena: dopo l'ingresso il cursore va al primo campo (non su touch, per non aprire la tastiera) */
          if (!matchMedia("(pointer:coarse)").matches) {
            const f = m.target.querySelector("input:not([type=hidden]):not([type=checkbox]):not([type=radio]),textarea,select");
            if (f && !m.target.contains(document.activeElement)) setTimeout(() => f.focus({ preventScroll: true }), reduce.matches ? 0 : 140);
          }
        });
      }
      for (const n of m.addedNodes) if (n.nodeType === 1 && (n.classList?.contains("modal") || n.querySelector?.(".modal,.nb-chips,.chart-scroll"))) requestAnimationFrame(() => arm(n.parentNode));
    }
  }).observe(document.body, { subtree: true, childList: true, attributes: true, attributeFilter: ["class"] });
  arm();
  /* 4. Chiudi con Esc e trascinando giù il foglio (telefono), con gomma oltre il bordo */
  const closeWrap = (w) => { const b = w.querySelector("[data-close],[data-nb-act=close],[aria-label=Chiudi]"); if (b) b.click(); else w.classList.add("hidden"); };
  let drag = null;
  document.addEventListener("pointerdown", (e) => {
    const top = e.target.closest?.(".modal-top"); if (!top || !matchMedia("(max-width:640px)").matches || e.target.closest("button")) return;
    const modal = top.closest(".modal"); drag = { modal, y0: e.clientY, last: e.clientY, t: performance.now(), v: 0 };
    top.setPointerCapture?.(e.pointerId); modal.style.transition = "none"; modal.style.animation = "none";
  });
  document.addEventListener("pointermove", (e) => {
    if (!drag) return; const dy = e.clientY - drag.y0;
    const y = dy > 0 ? dy : -Math.pow(-dy, .7);               /* oltre il bordo alto: resistenza */
    const now = performance.now(); drag.v = (e.clientY - drag.last) / Math.max(1, now - drag.t); drag.last = e.clientY; drag.t = now;
    drag.modal.style.transform = `translateY(${y}px)`;
  });
  const end = () => {
    if (!drag) return; const { modal, y0, last, v } = drag; drag = null;
    modal.style.transition = "transform 280ms cubic-bezier(.32,.72,0,1)";
    if (last - y0 > 110 || v > .6) { modal.style.transform = "translateY(100%)"; setTimeout(() => { closeWrap(modal.closest(".modal-wrap")); modal.removeAttribute("style"); }, 160); }
    else { modal.style.transform = ""; setTimeout(() => modal.removeAttribute("style"), 300); }
  };
  document.addEventListener("pointerup", end); document.addEventListener("pointercancel", end);
  /* 5. Origine dei popover: dal punto toccato */
  document.addEventListener("pointerdown", (e) => { const b = e.target.closest?.("button"); if (b) { const r = b.getBoundingClientRect(); document.documentElement.style.setProperty("--ux-ox", `${Math.round(e.clientX - r.left)}px 0`); } }, true);
})();
/* Ricerca in Bloom/Nutrizione: un solo render per frame, anche se digiti veloce */
(() => {
  let pending = null;
  document.addEventListener("input", (e) => {
    const q = e.target.closest?.("[data-nb-q]");
    if (!q || e.__ux) return;
    e.stopImmediatePropagation();
    pending = q;
    if (q.__uxRaf) return;
    q.__uxRaf = requestAnimationFrame(() => {
      q.__uxRaf = 0;
      const ev = new Event("input", { bubbles: true }); ev.__ux = true;
      (document.querySelector(`[data-nb-q="${q.dataset.nbQ}"]`) || q).dispatchEvent(ev);
    });
  }, true);
})();
/* "‹ Finanza" nella stessa riga del mese (niente riga con un solo tasto) */
(() => {
  const nav = document.getElementById("finance-tabs"), meta = document.querySelector(".header-meta");
  if (nav && meta && nav.parentElement !== meta) meta.insertBefore(nav, meta.firstChild);
})();
/* Attività: trascina le schede (liste) per cambiarne l'ordine */
(() => {
  let d = null;
  document.addEventListener("pointerdown", (e) => {
    const head = e.target.closest?.("#tasks .t99-head"); if (!head || e.target.closest("button,input,a")) return;
    if (e.pointerType === "mouse" && e.button !== 0) return;
    d = { col: head.closest("[data-t99-col]"), x: e.clientX, y: e.clientY, on: false };
  });
  document.addEventListener("pointermove", (e) => {
    if (!d) return;
    if (!d.on) { if (Math.hypot(e.clientX - d.x, e.clientY - d.y) < 8) return; d.on = true; d.col.classList.add("ux-col-drag"); }
    const at = document.elementFromPoint(e.clientX, e.clientY)?.closest?.("[data-t99-col]");
    if (at && at !== d.col && at.parentElement === d.col.parentElement) {
      const r = at.getBoundingClientRect(), after = (e.clientX - r.left) / r.width > .5 && Math.abs(e.clientY - (r.top + r.height / 2)) < r.height / 2;
      const before = [...d.col.parentElement.children].indexOf(d.col) > [...d.col.parentElement.children].indexOf(at);
      d.col.parentElement.insertBefore(d.col, before ? at : at.nextSibling);
    }
    e.preventDefault();
  }, { passive: false });
  const end = async () => {
    if (!d) return; const x = d; d = null; x.col.classList.remove("ux-col-drag");
    if (!x.on) return;
    const keys = [...x.col.parentElement.querySelectorAll("[data-t99-col]")].map((c) => c.dataset.t99Col);
    try { await osWrite("reorderCategories", { keys }); renderLifeOS(); } catch (_) { renderLifeOS(); }
  };
  document.addEventListener("pointerup", end); document.addEventListener("pointercancel", end);
})();
