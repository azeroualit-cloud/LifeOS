function isRefund(type, category) {
        return type === "Rimborso" || (type === "Entrata" && /^rimbors[oi]$/i.test(category.trim()));
      }

      function mountRefund(mode) {
        const f = document.getElementById("entry-form"), fields = f.elements;
        const label = document.createElement("label");
        label.className = "full";
        label.innerHTML = 'Dove va il rimborso?<select name="refundDestination"><option value="ordinary">Budget mensile</option><option value="savings">Risparmi</option></select><span class="hint"></span>';
        fields.category.closest("label").after(label);
        const choice = fields.refundDestination;
        const legacySavings = mode === "auto" && fields.type.value === "Rimborso" &&
          ["Assicurazione","Bollo","Manutenzione auto","Dentista","Straordinarie"].includes(fields.category.value);
        choice.value = mode === "savings" || legacySavings ? "savings" : "ordinary";
        function sync() {
          choice.disabled = !isRefund(fields.type.value, fields.category.value);
          label.classList.toggle("hidden", choice.disabled);
          label.querySelector(".hint").textContent = choice.value === "savings"
            ? "Il saldo aumenta. Il budget mensile resta invariato."
            : "Il rimborso aumenta il budget del mese di accredito.";
        }
        f.addEventListener("change", sync);
        sync();
      }

      function submitRefund(f, d) {
        if (!f.elements.refundDestination) return;
        if (isRefund(d.type, d.category || "")) {
          d.budgetTreatment = f.elements.refundDestination.value;
          delete d.routingChoice;
        }
        delete d.refundDestination;
      }
