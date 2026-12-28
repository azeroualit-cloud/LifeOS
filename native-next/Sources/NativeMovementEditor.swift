import SwiftUI
import Charts

struct MovementEditor: View {
    @EnvironmentObject var store: NativeStore
    @Environment(\.dismiss) private var dismiss
    let record: Record
    @State private var detail: Record = [:]
    @State private var destination = ""
    @State private var routeReady = false
    @State private var bill = NativeUtilityPeriodDraft()
    @State private var quotedAvailable = 0
    @State private var changingDestination = false
    private enum InputField { case amount, name, note, recovery }
    @FocusState private var editingInput: InputField?
    @State private var name = ""
    @State private var amount = ""
    @State private var type = "Spesa"
    @State private var account = "Trade Republic"
    @State private var category = "Altro"
    /// IPA-102: the shop name suggests the item (as on the site) until you pick a category yourself.
    @State private var categoryTouched = false
    @State private var autoSuggested = false
    @State private var date = Date()
    @State private var note = ""
    @State private var counterpart = "Trade Republic"
    @State private var months = 1
    @State private var treatment = "ordinary"
    @State private var refundDestination = "ordinary"
    private var isRefund: Bool {
        type == "Rimborso" || (type == "Entrata" && ["rimborso", "rimborsi"].contains(category.lowercased()))
    }
    @State private var split = NativeExpenseSplit()
    @ScaledMetric(relativeTo: .largeTitle) private var amountHeroSize = NativeDesign.Layout.budgetAmount
    @State private var recovery = ""
    @State private var recoveryAmount = ""
    /// RECOVERY-EDIT-100: first month and number of months of the recovery plan, always editable from the movement.
    @State private var recStart = ""
    @State private var recCount = 1
    @State private var recOriginal: [String] = []
    @State private var included = false
    @State private var saving = false
    @State private var loaded = false
    @State private var error: String?
    @AppStorage("native-hide-money") private var hideMoney110 = false
    @State private var confirmDelete = false
    @State private var requestID = UUID().uuidString
    private var linkedPayment: Bool { !detail.text("financePlanPaymentId").isEmpty }
    private var transferEditing: Bool { editing && detail.text("movement_type",fallback:record.text("movement_type")) == "Trasferimento" }
    private var restrictedEdit: Bool { editing && !store.isDemo && detail["editable"]?.bool == false }
    private var movementTypes: [String] {
        if transferEditing { return ["Trasferimento"] }
        if editing { return ["Spesa","Entrata","Rimborso","Investimento","Da verificare"] }
        return ["Spesa","Entrata","Rimborso","Trasferimento"]
    }
    private var editing: Bool { record.integer("row") > 0 }
    private var options: [String] {
        NativeCategoryCatalog.choices(type: type, current: category)
    }
    private var snapshotChoice: Bool { NativeValidation.canIncludeInSnapshot(store.summary, account: account, type: type, day: CivilDate.day(date), editing: editing) }
    /// RECOVERY-EDIT-100: a partial refund lowers «Da recuperare»; nothing to link, never above the expense.
    private var recoverySection: some View {
        let spent = Input.cents(amount) ?? 0
        let over = spent > 0 && (Input.cents(recoveryAmount) ?? 0) > spent
        return Section {
            LabeledContent("Da recuperare") {
                TextField("0 €", text: $recoveryAmount).multilineTextAlignment(.trailing).keyboardType(.decimalPad).focused($editingInput, equals: .recovery).accessibilityIdentifier("recovery-amount")
            }
            Stepper("Mesi: \(recCount)", value: $recCount, in: 1...60).accessibilityIdentifier("recovery-months")
            NativeMonthPicker(title: "Primo mese", selection: $recStart)
            Button("Togli il piano", role: .destructive) { treatment = "ordinary"; recovery = ""; recoveryAmount = "" }.accessibilityIdentifier("recovery-off")
        } header: { Text("Piano di recupero") } footer: {
            // The cap applies when saving, never while typing (typing 97 passes through 9).
            Text(over ? "L'importo da recuperare supera la spesa: al salvataggio diventa " + (Double(spent) / 100).euro + "." : "Per un rimborso parziale abbassa l'importo da recuperare: non serve collegare movimenti. Non può superare la spesa.").font(.footnote)
        }
    }
    private static func monthList(from start: String, count: Int) -> [String] {
        var year = Int(start.prefix(4)) ?? 2026, month = Int(start.suffix(2)) ?? 1
        return (0..<max(1, count)).map { _ in
            defer { month += 1; if month > 12 { month = 1; year += 1 } }
            return String(format: "%04d-%02d", year, month)
        }
    }
    private var editorForm: some View {
        LOForm {
            if linkedPayment {
                Section {
                    Text("Questo movimento appartiene a un piano.")
                    NavigationLink("Gestisci pagamento collegato") {
                        NativePlanPaymentDetail(planID: detail.text("financePlanId"), paymentID: detail.text("financePlanPaymentId"), onFinished: { dismiss() })
                    }.accessibilityIdentifier("movement-manage-plan-payment")
                }.listRowBackground(NativeDesign.surface)
            }
            // Cowork preview 93 «Nuova spesa»: the amount large and centred at the top, the description under it.
            Section {
                VStack(spacing: NativeDesign.Space.xs) {
                    TextField("0,00 €", text: $amount)
                        .font(NativeDesign.budgetValue(size: amountHeroSize)).monospacedDigit().multilineTextAlignment(.center)
                        .minimumScaleFactor(0.5).lineLimit(1)
                        .keyboardType(.decimalPad).focused($editingInput, equals: .amount).accessibilityIdentifier("movement-amount")
                        .accessibilityLabel("Importo")
                    TextField("es. Esselunga", text: $name).font(.subheadline).foregroundStyle(NativeDesign.secondary).multilineTextAlignment(.center)
                        .focused($editingInput, equals: .name).accessibilityIdentifier("movement-name")
                        .accessibilityLabel("Descrizione")
                }
                .frame(maxWidth: .infinity)
                .padding(.vertical, NativeDesign.Space.small)
                .listRowBackground(Color.clear)
            }.listRowBackground(NativeDesign.surface).disabled(linkedPayment)
            Section {
                Picker("Tipo", selection: Binding(get: { type }, set: { value in
                    type = value
                    bill = NativeUtilityPeriodDraft()
                    let choices = NativeCategoryCatalog.choices(type:value,current:"")
                    if !editing { categoryTouched = false; autoSuggested = false }
                    if value == "Trasferimento", let doc = NativeFinanceCategories.current, doc.catalogVersion == 2 {
                        let transfers = (doc.categories ?? []).filter { $0.kind=="transfer" && !$0.archived }
                        category = transfers.count==1 ? transfers[0].name : ""
                    } else if !choices.contains(category) { category = NativeFinanceCategories.current?.catalogVersion == 2 ? "" : "Altro" }
                })) {
                    ForEach(movementTypes, id: \.self) { Text($0) }
                }.accessibilityIdentifier("movement-type")
                DatePicker("Data", selection: $date, in: ...Date(), displayedComponents: .date)
                // SINGLE-ACCOUNT-100: only Trade Republic is used, so no «Conto» row; the stored account stays in the data.
                // ACCOUNT-ROW-2026-11-23: a new movement always uses the one account, so no «Conto» row.
                if type == "Trasferimento" {
                    if transferEditing {
                        LabeledContent("Destinazione",value:detail.text("counterparty_account",fallback:"Non registrata"))
                        if detail.flag("pairedTransfer") {Text("Importo e data verranno aggiornati su entrambe le registrazioni.").font(NativeDesign.metadata)}
                        if restrictedEdit {Text("Trasferimento incompleto o collegato: non è possibile modificarlo senza riconciliare il collegamento.").font(NativeDesign.metadata)}
                    } else {Picker("Destinazione",selection:$counterpart){Text("Trade Republic").tag("Trade Republic")}}
                }
                else {
                    // REFERENCE-GAPS-95: two rows like the reference, Categoria (the group) and Voce (the item stored).
                    // Incomes have no groups: each income category is its own «Categoria».
                    let groups = type == "Entrata" ? options.map { (group: $0, items: [$0]) } : NativeExpenseGroups.grouped(options)
                    let currentGroup = type == "Entrata" ? category : NativeExpenseGroups.group(of: category)
                    Menu {
                        ForEach(groups, id: \.group) { entry in
                            Button {
                                categoryTouched = true
                                if entry.group != currentGroup { category = entry.items.first ?? entry.group; bill = NativeUtilityPeriodDraft() }
                            } label: {
                                if entry.group == currentGroup { Label(entry.group, systemImage: "checkmark") } else { Text(entry.group) }
                            }
                        }
                    } label: {
                        LabeledContent("Categoria") {
                            HStack(spacing: NativeDesign.Space.xs) {
                                Text(currentGroup).foregroundStyle(Color.primary)
                                Image(systemName: "chevron.up.chevron.down").font(.caption2.weight(.semibold)).foregroundStyle(NativeDesign.secondary)
                            }
                        }
                    }
                    .accessibilityLabel("Categoria, " + currentGroup)
                    .accessibilityIdentifier("movement-category")
                    if let items = groups.first(where: { $0.group == currentGroup })?.items, items.count > 1 {
                        Menu {
                            ForEach(items, id: \.self) { item in
                                Button { categoryTouched = true; category = item; bill = NativeUtilityPeriodDraft() } label: {
                                    if item == category { Label(NativeCategoryTree.label(item), systemImage: "checkmark") } else { Text(NativeCategoryTree.label(item)) }
                                }
                            }
                        } label: {
                            LabeledContent("Voce") {
                                HStack(spacing: NativeDesign.Space.xs) {
                                    Text(type == "Entrata" ? category : NativeCategoryTree.label(category)).foregroundStyle(Color.primary)
                                    Image(systemName: "chevron.up.chevron.down").font(.caption2.weight(.semibold)).foregroundStyle(NativeDesign.secondary)
                                }
                            }
                        }
                        .accessibilityLabel("Voce, " + NativeCategoryTree.label(category))
                        .accessibilityIdentifier("movement-item")
                    }
                }
            }.listRowBackground(NativeDesign.surface).disabled(linkedPayment)
            if isRefund {
                Section {
                    Picker("Destinazione rimborso", selection: $refundDestination) {
                        Text("Budget mensile").tag("ordinary")
                        Text("Risparmi").tag("savings")
                    }.pickerStyle(.segmented).accessibilityIdentifier("refund-destination")
                } header: {
                    Text("Dove va il rimborso?")
                } footer: {
                    Text(refundDestination == "savings" ? "Il saldo aumenta. Il budget mensile resta invariato." : "Il rimborso aumenta il budget del mese di accredito.")
                }
            }
            if !editing && type == "Spesa" {
                NativeExpenseRouteSection(category: category, day: CivilDate.day(date), amount: Input.cents(amount) ?? 0, selected: $destination, competenceMonths: $months, ready: $routeReady, quotedAvailable: $quotedAvailable, bill: $bill, split: $split, restore110: record["restoreID110"] == nil ? nil : MovementReview110.restoredSplit(record))
                if routeReady, !destination.isEmpty, !hideMoney110, let cents = Input.cents(amount), store.summary["monthlyRemaining"] != nil {
                    let day = CivilDate.day(date)
                    let impact = MovementReview110.impact(cents: cents, available: quotedAvailable, destination: destination, bill: bill.enabled, split: split, day: day, month: store.financeMonth)
                    LabeledContent("Simulazione " + CivilDate.monthTitle(store.financeMonth), value: (store.summary.amount("monthlyRemaining") - Double(impact) / 100).euro)
                }
            }
            if editing && type == "Spesa" && account == "Trade Republic" {
                Section("Destinazione") {
                    Text(detail.text("financePlanId").isEmpty ? "Budget mensile" : "Pagamento collegato a un piano").font(NativeDesign.body)
                    let period = NativeUtilityPeriodDraft(record: detail)
                    if period.enabled, period.months != nil { LabeledContent("Competenza", value: CivilDate.monthTitle(period.start) + " – " + CivilDate.monthTitle(period.end)) }
                    Button(NativeUtilityPeriodDraft.categories.contains(category) || !detail.text("utilityCompetenceStartMonth").isEmpty ? "Modifica periodo o destinazione" : "Cambia destinazione della spesa") { changingDestination = true }.accessibilityIdentifier("movement-change-destination")
                        .disabled(!destinationUnchanged)
                    if !destinationUnchanged { Text("Salva le modifiche al movimento prima di cambiare destinazione.").font(NativeDesign.metadata) }
                }.listRowBackground(NativeDesign.surface)
            }
            if editing && type == "Spesa" && treatment == "recovery" { recoverySection }
            if snapshotChoice {
                Section {
                    Toggle("Già inclusa nel saldo rilevato", isOn: $included)
                    Text("Usa questa opzione solo se la banca aveva già contabilizzato il movimento nella rilevazione. Il server verifica la data.").font(.footnote).foregroundStyle(NativeDesign.secondary)
                }.listRowBackground(NativeDesign.surface)
            }
            Section("Note") { TextField("Note", text: $note, axis: .vertical).focused($editingInput, equals: .note).disabled(linkedPayment) }.listRowBackground(NativeDesign.surface)
            if let error { NativeInlineMessage(text: error) }
            if editing && !linkedPayment && !restrictedEdit && record["expected110"] == nil { Section { Button("Elimina movimento", role: .destructive) { confirmDelete = true }.disabled(saving || store.busy || !loaded) }.listRowBackground(NativeDesign.surface) }
        }
    }
    var body: some View {
        // REVIEW-95C (choice 1): no floating «hide keyboard» key, it covered the form; scrolling the form closes the keyboard.
        editorForm.modifier(NativeListAppearance()).scrollDismissesKeyboard(.immediately)
        .task(id: name + "|" + type) {
            guard !editing, !categoryTouched, type == "Spesa" else { return }
            let value=name
            if store.isDemo || NativeFinanceCategories.current?.catalogVersion != 2 {
                if let hit=NativeCategoryTree.guess(value) {category=hit;bill=NativeUtilityPeriodDraft()}
                return
            }
            try? await Task.sleep(for:.milliseconds(220))
            guard !Task.isCancelled,!categoryTouched,name==value,value.trimmingCharacters(in:.whitespacesAndNewlines).count>=2 else {return}
            guard let result=try? await store.readDetailed("getFinanceCategorySuggestion",args:[.string(value)],useCache:false).value.object,
                  !Task.isCancelled,!categoryTouched,name==value,type=="Spesa",result.integer("revision")==NativeFinanceCategories.current?.catalogRevision else{return}
            let hit=result.record("suggestion")
            if let identity=NativeFinanceCategories.current?.resolve(hit.text("name"),kind:["expense"]),identity.id==hit.text("id"),!identity.archived {
                category=identity.name;autoSuggested=true;bill=NativeUtilityPeriodDraft()
            } else if autoSuggested {category="";autoSuggested=false;bill=NativeUtilityPeriodDraft()}
        }
        .navigationTitle(editing ? "Modifica movimento" : "Nuovo movimento").navigationBarTitleDisplayMode(.inline)
        .toolbar {
            ToolbarItem(placement: .cancellationAction) { NativeSheetCancel { dismiss() }.disabled(saving) }
            ToolbarItem(placement: .confirmationAction) { NativeSheetConfirm(saving: saving) { Task { await save() } }.disabled(linkedPayment || restrictedEdit || saving || store.busy || !loaded || (!editing && type == "Spesa" && (!routeReady || destination.isEmpty)) || (!store.isDemo && NativeFinanceCategories.current?.catalogVersion == 2 && category.isEmpty) || Input.cents(amount) == nil || name.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty) }
        }
        .confirmationDialog(detail.flag("pairedTransfer") ? "Eliminare entrambe le registrazioni del trasferimento?" : "Eliminare il movimento? Eventuali collegamenti finanziari saranno aggiornati dal server.", isPresented: $confirmDelete, titleVisibility: .visible) {
            Button("Elimina", role: .destructive) { Task { do {
                guard !saving else { return }
                saving = true; defer { saving = false }
                if !store.isDemo, !NativeNetworkMonitor.shared.offline {
                    let current = try await store.readDetailed("getMovement", args: [.int(record.integer("row"))], useCache: false).value.object
                    guard current == detail else { throw Message(text: "Movimento cambiato. Ricaricalo prima di eliminarlo.") }
                }
                let proof = NativeLedgerProof.command(detail, requestID: requestID)
                if !store.isDemo && proof == nil { throw Message(text: "Riapri il movimento dopo aver sincronizzato: manca la revisione del server.") }
                let args: [JSONValue] = [.int(record.integer("row"))] + (proof.map { [.object($0)] } ?? [])
                try await store.perform("deleteMovement", ["expected110": .object(detail)], args: args)
                track110([:]); dismiss() } catch { self.error = NativeFailure.message(error, writing: true) } } }
        }
        .sheet(isPresented: $changingDestination) {
            NavigationStack { NativeExpenseDestinationEditor(record: detail) {
                Task { do { if store.isDemo { if let row = store.transactions.first(where: { $0.integer("row") == record.integer("row") }) { populate(row) } } else { let result = try await store.read("getMovement", args: [.int(record.integer("row"))]); populate(result.object) } } catch { self.error = NativeFailure.message(error) } }
            } }
        }
        .onChange(of: snapshotChoice) { _, visible in if !visible { included = false } }
        .task {
            if editing && !store.isDemo {
                do {
                    let r = try await store.readDetailed("getMovement", args: [.int(record.integer("row"))], useCache: record["expected110"] == nil).value.object
                    if let expected = record["expected110"]?.object {
                        guard MovementReview110.matches(r, expected), r.text("financePlanPaymentId").isEmpty else {
                            throw Message(text: "Il movimento risulta cambiato. Controlla il registro prima di procedere.")
                        }
                        populate(record); detail = r
                    } else { populate(r) }
                    loaded = true
                }
                catch { self.error = NativeFailure.message(error) }
            } else {
                if !record.text("restoreID110").isEmpty { requestID = record.text("restoreID110") }
                populate(record); loaded = true
            }
            #if DEBUG
            // Large-text UI test: the long grouped category menu is not what it checks, the bill month controls are.
            if !editing, ProcessInfo.processInfo.arguments.contains("--prefill-water-bill") { category = "Acqua"; bill = NativeUtilityPeriodDraft() }
            #endif
        }
    }
    private var destinationUnchanged: Bool {
        name == detail.text("description", fallback: detail.text("name")) && Input.cents(amount) == Int((abs(detail.amount("amount")) * 100).rounded()) && category == detail.text("category") && CivilDate.day(date) == String(detail.text("actual_date", fallback: detail.text("date")).prefix(10)) && note == detail.text("notes", fallback: detail.text("note"))
    }
    private func track110(_ after: Record) {
        do { try store.logMovement(before: editing ? detail : [:], after: after, replacing: record.text("historyID110")) }
        catch { store.error = "Operazione eseguita, cronologia locale non salvata." }
    }
    private func populate(_ value: Record) {
        var r = value
        if store.isDemo { r = NativeUtilityDemo.enriched(r, state: store.state) }
        if store.isDemo, let payment = store.finance.record("plansV2").records("payments").first(where: { $0.integer("movementId") == r.integer("row") }) {
            r["financePlanId"] = payment["planId"]; r["financePlanPaymentId"] = payment["id"]; r["financePlanCompetenceMonths"] = payment["competenceMonths"]
        }
        included = !editing && r.flag("includedInSnapshot")
        detail = r; bill = NativeUtilityPeriodDraft(record: r); name = r.text("description", fallback: r.text("name")); amount = r.isEmpty ? "" : String(format: "%.2f", abs(r.amount("amount"))).replacingOccurrences(of: ".", with: ",")
        type = r.text("movement_type", fallback: r.text("type", fallback: "Spesa"))
        if r.text("notes").hasPrefix("Rimborso / restituzione:") || (type == "Spesa" && r.amount("amount") > 0) { type = "Rimborso" }
        account = r.text("account", fallback: "Trade Republic"); category = r.text("category", fallback: !editing && NativeFinanceCategories.current?.catalogVersion == 2 ? "" : "Altro")
        date = CivilDate.date(r.text("actual_date", fallback: r.text("date", fallback: CivilDate.day())))
        note = r.text("notes", fallback: r.text("note")); months = NativeExpenseRouting.coveredMonths(r)
        if !r.text("planPreset").isEmpty { destination = r.text("planPreset") } // FINANCE-ENTRY-SIMPLIFY: from «Paga con Nuova spesa»
        let mode = r.text("budgetTreatment", fallback: "auto")
        let legacySavings = type == "Rimborso" && mode == "auto" &&
            ["Assicurazione", "Bollo", "Manutenzione auto", "Dentista", "Straordinarie"].contains(category)
        refundDestination = mode == "savings" || legacySavings ? "savings" : "ordinary"
        treatment = editing ? r.text("budgetTreatment", fallback: "auto") : "ordinary"; recovery = r.text("recoveryMonths")
        recOriginal = recovery.split(separator: ",").map { $0.trimmingCharacters(in: .whitespaces) }.filter { !$0.isEmpty }.sorted()
        recStart = recOriginal.first ?? String(CivilDate.day(CivilDate.date(r.text("actual_date", fallback: r.text("date", fallback: CivilDate.day())))).prefix(7)); recCount = max(1, recOriginal.count)
        let recoverable = r.amount("recoveryAmount"); recoveryAmount = recoverable > 0 ? String(format: "%.2f", recoverable) : String(format: "%.2f", abs(r.amount("amount"))); counterpart = r.text("counterparty_account", fallback: r.text("counterpart", fallback: "Trade Republic"))
    }
    private func save() async {
        guard let cents = Input.cents(amount) else { return }
        if editing && type == "Spesa" && treatment == "recovery" {
            let spendMonth = String(CivilDate.day(date).prefix(7))
            if recStart < spendMonth { error = "Il primo mese non può precedere la spesa."; return }
        }
        if NativeFinanceCategories.current?.catalogVersion == 2 && !(editing && category == detail.text("category") && !detail.text("categoryId").isEmpty) && NativeFinanceCategories.current?.resolve(category,kind:NativeFinanceCategoryDoc.kinds(type)) == nil {
            error = "Scegli una categoria valida dal catalogo.";return
        }
        saving = true; defer { saving = false }
        var payload: Record = ["requestId": .string(requestID), "row": .int(record.integer("row")), "name": .string(name), "amount": .number(Double(cents) / 100), "type": .string(type),
            "account": .string(editing ? account : type == "Trasferimento" ? "Revolut" : "Trade Republic"), "category": .string(category), "date": .string(CivilDate.day(date)), "months": .int(months), "note": .string(note),
            "counterpart": .string(counterpart), "includedInSnapshot": .bool(included), "budgetTreatment": .string(isRefund ? refundDestination : (type == "Spesa" ? treatment : "auto"))]
        if !editing, let catalog=NativeFinanceCategories.current, let revision=catalog.catalogRevision, let identity=catalog.resolve(category,kind:NativeFinanceCategoryDoc.kinds(type)) {
            payload["categoryId"] = .string(identity.id)
            payload["expectedRevision"] = .int(revision)
        }
        if !editing && type == "Spesa" {
            guard routeReady && !destination.isEmpty else { error = "Verifica la destinazione prima di salvare."; return }
            payload.merge(NativeExpenseRouting.destination(destination)) { _, new in new }
            payload["competenceMonths"] = .int(months)
            payload["expectedAvailableCents"] = .int(quotedAvailable)
            payload.merge(bill.payload) { _, value in value }
            // REVIEW-95: savings and budget months chosen by the user (server 'recovery' policy).
            if bill.enabled {
                // BILL-PAST-MONTHS-2026-11-24: the plan pays what it set aside; of the rest, the savings part
                // and the budget months chosen from the current month on. Past months never change.
                let limit = destination == NativeExpenseRouting.ordinary ? cents : max(0, cents - quotedAvailable)
                let part = min(max(0, split.savings), max(0, limit))
                if part > 0 { payload["utilitySavingsCents"] = .int(part) }
                if limit - part > 0 { payload["billBudgetMonths"] = .array(split.chosenMonths(day: NativeExpenseSplit.billDay(CivilDate.day(date))).map { JSONValue.string($0) }) }
            } else if destination == NativeExpenseRouting.ordinary {
                var chosen = split; chosen.change(0, amount: cents)
                if let extra = chosen.payload(amount: cents, day: CivilDate.day(date)) { payload.merge(extra) { _, value in value } }
            } else if destination != NativeExpenseRouting.ordinary && destination != NativeExpenseRouting.savings {
                // Plan payment: the part not covered by the fund (amount − available) may go partly to budget months.
                if let extra = split.planPayload(uncovered: max(0, cents - quotedAvailable), day: CivilDate.day(date)) { payload.merge(extra) { _, value in value } }
            }
        }
        if treatment == "recovery" && type == "Spesa" {
            let unchanged = !recOriginal.isEmpty && recStart == recOriginal.first && recCount == recOriginal.count
            payload["recoveryMonths"] = .string(unchanged ? recOriginal.joined(separator: ", ") : Self.monthList(from: recStart, count: recCount).joined(separator: ", "))
            // The cap applies only now, never while typing.
            if let recover = Input.cents(recoveryAmount), recover > cents { recoveryAmount = String(format: "%.2f", Double(cents) / 100) }
            if !recoveryAmount.isEmpty { guard let recoverCents = Input.cents(recoveryAmount) else { error = "Importo di recupero non valido."; return }; payload["recoveryAmount"] = .number(Double(recoverCents) / 100) }
        }
        do {
            if !store.isDemo, !record.text("restoreID110").isEmpty {
                try await store.checkRestoration110(record, id: requestID)
                if let original = MovementReview110.restoredSplit(record),
                   destination != NativeExpenseRouting.ordinary || original != split {
                    throw Message(text: "Ripristina prima le quote originali. Potrai cambiarle dopo il recupero.")
                }
                if record.text("budgetTreatment") == "savings", (isRefund ? refundDestination != "savings" : destination != NativeExpenseRouting.savings) {
                    throw Message(text: "Seleziona Risparmi per ripristinare questa spesa.")
                }
            }
            if editing, !store.isDemo {
                guard let proof=NativeLedgerProof.command(detail,requestID:requestID),
                      let categoryId=(category == detail.text("category") ? detail.text("categoryId") : NativeFinanceCategories.current?.resolve(category,kind:NativeFinanceCategoryDoc.kinds(type))?.id),
                      !categoryId.isEmpty else { throw Message(text: "Sincronizza il catalogo e riapri il movimento prima di salvare.") }
                payload.merge(proof){_,value in value}
                payload["categoryId"] = .string(categoryId)
                let current = try await store.readDetailed("getMovement", args: [.int(record.integer("row"))], useCache: false).value.object
                guard current == detail else { throw Message(text: "Il movimento risulta modificato. Riaprilo prima di salvare.") }
            }
            try await store.perform(editing ? "editMovement" : type == "Spesa" && bill.enabled ? "saveUtilityBill" : "saveTransaction", payload); track110(payload); dismiss() }
        catch { self.error = NativeFailure.message(error, writing: true) }
    }
}
