// Relevant functions from site version 30b5bcc7; no personal data.
            const showSplit = () => {
              const b = box.querySelector("[data-split-box]"), choice = f.elements.routingChoice.value, isPlan = !["__ordinary", "__savings"].includes(choice);
              if (b) {
                const uncovered = isPlan ? Math.max(0, (toCents(f.elements.amount.value) || 0) - (rt.available[choice] || 0)) : 0;
                b.hidden = !(choice === "__ordinary" || (isPlan && rt.planSplit && uncovered > 0));
                const monthsBox = b.querySelector(".split-months"); if (monthsBox) monthsBox.hidden = false;
                b.dataset.planUncovered = isPlan ? String(uncovered) : "";
                const lab = b.querySelector("label"); if (lab && lab.firstChild) lab.firstChild.textContent = isPlan ? "Dagli altri risparmi (€)" : "Dai risparmi (€)";
                if (isPlan && f.elements.splitSavings && b.dataset.planFor !== choice) { f.elements.splitSavings.value = rt.isBill ? "0" : String(uncovered / 100); b.dataset.planFor = choice; }
              }
              splitSummary(f);
            };
      function splitPlan(f) {
        const box = f.querySelector("[data-split-box]"), planPart = box?.dataset.planUncovered ? Number(box.dataset.planUncovered) : null;
        const cents = planPart ?? (toCents(f.elements.amount.value) || 0);
        const savings = Math.min(Math.max(0, Math.round(Number(f.elements.splitSavings?.value || 0) * 100)), Math.max(0, planPart !== null || rt.isBill ? cents : cents - 1));
        const months = [...f.querySelectorAll('input[name="splitMonth"]:checked')].map((x) => x.value).sort();
        const budget = cents - savings, n = months.length || 1;
        return { cents, savings, budget, months, shares: months.map((m, i) => ({ month: m, cents: Math.floor(budget / n) + (i < budget % n ? 1 : 0) })) };
      }
