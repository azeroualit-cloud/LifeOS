import SwiftUI

struct NativePlanPaymentEditor: View {
    @EnvironmentObject var store: NativeStore
    @Environment(\.dismiss) private var dismiss
    let plan: Record
    /// Opened from Nuova spesa > Piano > “Già registrato”. This flow keeps the existing attachment RPC.
    let startsWithExisting: Bool
    var onSaved: () -> Void
    @State private var amount = ""
    @State private var date = Date()
    @State private var cycleMonth = CivilDate.month()
    @State private var competenceMonths = 1
    @State private var bill = NativeUtilityPeriodDraft()
    @State private var difference = NativeExpenseSplit()
    @State private var manual = false
    @State private var shares: [NativeFundingDraft.Share] = []
    @State private var reviewed: NativePlanPaymentIntent?
    private var currentReview: NativePlanPaymentIntent? {
        guard manual, let proof, let reviewed,
              let candidate = try? NativeExactPlanShares.candidate(shares, proof: proof, requestID: requestID),
              candidate == reviewed else { return nil }
        return reviewed
    }
    @State private var requestID = UUID().uuidString
    @State private var submitted = false
    @State private var saving = false
    @State private var error: String?
    @State private var usesExisting: Bool
    @State private var movement: Record?
    @State private var quoteState = NativePlanPaymentEditorState()
    @State private var quoteRefresh = 0
    @FocusState private var editing: Bool

    init(plan: Record, startsWithExisting: Bool = false, onSaved: @escaping () -> Void = {}) {
        self.plan = plan; self.startsWithExisting = startsWithExisting; self.onSaved = onSaved
        _usesExisting = State(initialValue: startsWithExisting)
    }
    private var amountCents: Int? { Input.cents(amount) }
    private var expectedCents: Int { plan.text("kind") == "goal" && plan["outstandingCents"] != nil ? plan.integer("outstandingCents") : NativePlanRules.rate(plan, month: CivilDate.month()) }
    private var legacyExtra: Int { max(0, (amountCents ?? 0) - expectedCents) }
    private var connectedDirect: Bool { !store.isDemo && !usesExisting }
    private var pending: Bool { store.state.planPaymentIntent != nil }
    private var livePlan: Record { store.finance.record("plansV2").records("plans").first { $0.text("id") == plan.text("id") } ?? plan }
    private var canonicalUtility: Bool? { NativePlanPaymentEditorState.canonicalUtility(livePlan) }
    private var costFund: Bool { connectedDirect ? canonicalUtility == true : NativeUtilityPeriodDraft.isCostFund(plan) }
    private var directDraft: NativePlanPaymentDraft? {
        guard connectedDirect, !pending, !saving, let utility = canonicalUtility, bill.enabled == utility,
              let cents = amountCents, cents > 0, !plan.text("id").isEmpty else { return nil }
        if utility {
            guard let months = bill.months else { return nil }
            return NativePlanPaymentDraft(planId: plan.text("id"), date: CivilDate.day(date), cycleMonth: CivilDate.month(date),
                amountCents: cents, competenceMonths: months.count, competenceStartMonth: bill.start, competenceEndMonth: bill.end)
        }
        return NativePlanPaymentDraft(planId: plan.text("id"), date: CivilDate.day(date), cycleMonth: cycleMonth,
            amountCents: cents, competenceMonths: competenceMonths, competenceStartMonth: nil, competenceEndMonth: nil)
    }
    private var proof: NativePlanPaymentProof? { quoteState.usable(for: directDraft, pending: pending) }
    private var visibleExtra: Int? { connectedDirect ? proof?.quote.uncoveredCents : legacyExtra }
    private var canConfirm: Bool {
        guard !saving, amountCents != nil else { return false }
        if connectedDirect {
            guard !store.busy, !store.syncing, !store.needsSignIn, store.state.pending.isEmpty,
                  let proof else { return false }
            if manual && proof.quote.uncoveredCents > 0 { return currentReview != nil }
            return NativePlanPaymentEditorState.allocation(quote: proof.quote, split: difference) != nil
        }
        return (!usesExisting || movement != nil) && (!costFund || bill.months != nil)
    }
    var body: some View {
        LOForm {
            if connectedDirect { NativePlanPaymentRecoverySection { result in resolved(result) } }
            amountSection
            allocationSection
            Section {
                Text(plan.text("kind") == "goal" ? "Il piano si chiude e le quote future si annullano. Il denaro non utilizzato rimane nei risparmi." : "Il piano rimane attivo dopo il pagamento. Il fondo residuo e le quote future continuano.").font(.footnote).foregroundStyle(NativeDesign.secondary)
            }.listRowBackground(NativeDesign.surface)
            if let error { Section { NativeInlineMessage(text: error) }.listRowBackground(NativeDesign.surface) }
        }.modifier(NativeListAppearance()).navigationTitle(startsWithExisting ? "Spesa già registrata" : "Registra pagamento").navigationBarTitleDisplayMode(.inline)
            .toolbar {
                ToolbarItem(placement: .cancellationAction) { NativeSheetCancel { dismiss() }.disabled(saving) }
                ToolbarItem(placement: .confirmationAction) { NativeSheetConfirm(title: "Conferma", retry: submitted, saving: saving) { Task { await save() } }.disabled(!canConfirm).accessibilityIdentifier("plan-payment-confirm") }
                ToolbarItemGroup(placement: .keyboard) { Spacer(); Button("Fine") { editing = false } }
            }
            .task { amount = String(format: "%.2f", Double(expectedCents) / 100); competenceMonths = max(1, plan.integer("intervalMonths")); bill.prepare(day: CivilDate.day(date), required: costFund) }
            .task(id: NativePlanQuoteLoadKey(draft: directDraft, refresh: quoteRefresh)) { await loadQuote() }
            .onChange(of: usesExisting) { _, _ in bill.prepare(day: CivilDate.day(date), required: costFund) }
            .onChange(of: canonicalUtility) { _, _ in if connectedDirect { bill.prepare(day: CivilDate.day(date), required: costFund) } }
            .onChange(of: movement) { _, value in
                if let value { amount = String(format: "%.2f", Double(value.integer("amountCents")) / 100); date = CivilDate.date(value.text("date")) }
            }
            .interactiveDismissDisabled(saving)
            .onChange(of: legacyExtra, initial: true) { _, value in if !connectedDirect { difference = NativeExpenseSplit(savings: value) } }
    }
    private var amountSection: some View {
        Section("Importo effettivo") {
            Text(plan.text("name")).font(.headline)
            TextField("Pagato €", text: $amount).keyboardType(.decimalPad).focused($editing).accessibilityIdentifier("plan-payment-amount").disabled(usesExisting)
            Picker("Movimento bancario", selection: $usesExisting) { Text("Da registrare").tag(false); Text("Già registrato").tag(true) }.pickerStyle(.segmented)
            if usesExisting { NativePlanMovementPicker(selection: $movement) }
            else { DatePicker("Giorno del pagamento", selection: $date, in: ...Date(), displayedComponents: .date) }
            if plan.text("kind") == "fixed" && !costFund { NativeMonthPicker(title: "Scadenza pagata", selection: $cycleMonth) }
            if costFund { NativeUtilityPeriodFields(period: $bill, amountCents: amountCents ?? 0) }
            if connectedDirect && !pending { quoteFeedback }
            Text(usesExisting ? "Collega una spesa esistente senza un secondo addebito. Le quote del piano restano distinte dal saldo." : "Un unico movimento dai risparmi. L'intero pagamento non verrà sottratto una seconda volta dal budget.").font(.footnote).foregroundStyle(NativeDesign.secondary)
        }.listRowBackground(NativeDesign.surface).disabled(submitted)
    }

    @ViewBuilder private var allocationSection: some View {
        if let extra = visibleExtra, extra > 0 && !usesExisting {
            Section("Differenza rispetto al previsto") {
                LabeledContent("In più", value: (Double(extra) / 100).euro)
                if connectedDirect {
                    Toggle("Quote personalizzate", isOn: $manual)
                        .onChange(of: manual) { _, enabled in
                            reviewed = nil
                            if enabled, shares.isEmpty, let proof { shares = [.init(month: proof.quote.firstOpenMonth)] }
                        }
                }
                if connectedDirect && manual, let proof {
                    NativeExactPlanShares(proof: proof, requestID: requestID, reviewed: $reviewed, rows: $shares)
                } else {
                    NativeExpenseSplitRows(split: $difference, amount: extra, day: proof.map { $0.quote.firstOpenMonth + "-01" } ?? CivilDate.day(), allowsAll: true,
                                           showsMonths: !bill.enabled, budgetTitle: bill.enabled && !connectedDirect ? "Sui mesi di competenza" : "Budget")
                    if connectedDirect, bill.enabled, difference.budget(extra) > 0, let proof {
                        LabeledContent("Mese di budget", value: CivilDate.monthTitle(proof.quote.firstOpenMonth))
                        Text("Il periodo di competenza resta distinto dal mese di budget.").font(.footnote).foregroundStyle(NativeDesign.secondary)
                    } else {
                        Text("Quello che resta sui risparmi non pesa sul budget; la parte sul budget si divide sui mesi scelti.").font(.footnote).foregroundStyle(NativeDesign.secondary)
                    }
                }
            }.listRowBackground(NativeDesign.surface).disabled(submitted)
        }
    }

    @ViewBuilder private var quoteFeedback: some View {
        if canonicalUtility == nil {
            NativeInlineMessage(text: "Aggiorna i piani per verificare il tipo di fondo prima di pagare.")
            Button("Aggiorna piani") { Task { await store.loadFinancePlans(); quoteRefresh += 1 } }
        } else if let proof {
            LabeledContent("Disponibile nel fondo", value: (Double(proof.quote.availableCents) / 100).euro)
        } else if let failure = quoteState.failure {
            NativeInlineMessage(text: failure)
            Button("Riprova anteprima") { Task { await store.loadFinancePlans(); quoteRefresh += 1 } }.accessibilityIdentifier("plan-payment-quote-retry")
        } else if directDraft != nil {
            if quoteState.loading { ProgressView("Verifico la disponibilità del fondo…") }
            else { Button("Aggiorna anteprima") { quoteRefresh += 1 } }
        }
    }
    private func loadQuote() async {
        let requested = directDraft, token = quoteState.begin(requested)
        guard let requested else { return }
        do {
            // Avoid a request for every digit while the user is still editing the amount.
            try await Task.sleep(nanoseconds: 250_000_000)
            let response = try await store.readPlanPaymentQuote(requested)
            guard !Task.isCancelled, response.quote.utilityCostFund == canonicalUtility,
                  let selection = quoteState.accept(response, for: directDraft, token: token, pending: pending, split: difference) else {
                if !Task.isCancelled, directDraft == requested { quoteState.reject("Il tipo di fondo è cambiato. Aggiorna i piani.", token: token) }
                return
            }
            if selection.resetMonths { difference = NativeExpenseSplit(savings: selection.savings) }
            else { difference.savings = selection.savings }
            if selection.changed { error = "Disponibilità aggiornata. Ricontrolla la ripartizione prima di confermare." }
        } catch is CancellationError {} catch {
            guard !Task.isCancelled, directDraft == requested else { return }
            quoteState.reject("Anteprima non confermata. Riprova prima di registrare il pagamento.", token: token)
        }
    }
    private func save() async {
        if connectedDirect { await saveConnected() }
        else { await saveLegacyOrDemo() }
    }
    private func saveConnected() async {
        guard canConfirm, let proof else { return }
        let exact = currentReview
        let allocation: (savings: Int, months: [String])
        if let command = exact?.request.command, let values = command.billBudgetAllocations ?? command.recoveryAllocations {
            allocation = (proof.quote.uncoveredCents - values.reduce(0) { $0 + $1.cents }, values.map(\.month))
        } else if let standard = NativePlanPaymentEditorState.allocation(quote: proof.quote, split: difference) {
            allocation = standard
        } else { return }
        saving = true; editing = false; submitted = true; error = nil
        defer { saving = false }
        do {
            let result = try await store.sendPlanPayment(proof, savingsCents: allocation.savings, budgetMonths: allocation.months, requestID: requestID, reviewed: exact)
            if case .applied(let receipt) = result { await store.refreshAfterPlanPayment(receipt) }
            resolved(result)
        } catch {
            submitted = pending
            self.error = pending ? "Esito non confermato. Verifica la stessa registrazione; non crearne una nuova." : NativeFailure.message(error, writing: false)
        }
    }
    private func resolved(_ result: NativeCanonicalPlanResult) {
        switch result {
        case .applied: onSaved(); dismiss()
        case .stale:
            submitted = false; requestID = UUID().uuidString
            error = "I dati sono cambiati. Ricontrolla l’anteprima e la ripartizione prima di confermare."
            quoteRefresh += 1
        }
    }

    private func saveLegacyOrDemo() async {
        guard store.isDemo || usesExisting, let cents = amountCents else { return }
        saving = true; editing = false; defer { saving = false }
        do {
            var payload: Record = ["requestId": .string(requestID), "planId": .string(plan.text("id")), "amountCents": .int(cents), "date": .string(CivilDate.day(date)), "cycleMonth": .string(cycleMonth), "competenceMonths": .int(competenceMonths)]
            if bill.enabled {
                guard bill.months != nil else { throw Message(text: "Verifica il periodo della bolletta.") }
                payload.merge(bill.payload) { _, value in value }
                payload["cycleMonth"] = .string(CivilDate.month(date))
            }

            if usesExisting {
                guard let movement else { throw Message(text: "Scegli il movimento già registrato.") }
                payload["movementId"] = movement["row"]
            }
            submitted = true
            if store.isDemo && !usesExisting {
                try store.recordDemoDirectPlanPayment(payload, difference: difference, uncovered: legacyExtra)
            } else {
                // Existing movement attachment: preserve the original RPC and payload, no new cash entry.
                try await store.perform(bill.enabled ? "recordUtilityPlanPayment" : "recordFinancePlanPayment", payload)
            }
            await store.loadFinancePlans()
            defer { onSaved() }
            dismiss()
        } catch { self.error = NativeFailure.message(error, writing: true) }
    }
}
