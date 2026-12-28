import SwiftUI

struct NativeFundingEditor: View {
    @EnvironmentObject private var store: NativeStore
    @Environment(\.dismiss) private var dismiss
    @Environment(\.scenePhase) private var phase
    @AppStorage("native-hide-money") private var hidden = false
    @State private var draft: NativeFundingDraft
    @State private var catalog: NativePlanCatalog?
    @State private var prepared: Record?
    @State private var quote: Record?
    @State private var error: String?
    @State private var working = false
    @State private var uncertain = false
    @State private var stale = false
    @State private var generation = UUID()

    init(initialKind: NativeFundingKind = .split) {
        _draft = State(initialValue: NativeFundingDraft(kind: initialKind))
    }

    var body: some View {
        Form {
            if hidden || phase != .active { Text("Dettagli nascosti") }
            else if store.needsSignIn || store.server == nil { Text("Accedi dalle Impostazioni.") }
            else {
                if let catalog {
                    Group {
                        fields(catalog)
                        movement
                    }.disabled(working || prepared != nil || stale)
                }
                if let error { Text(error) }
                if working { ProgressView() }
                else if stale || catalog == nil {
                    Button("Ricarica catalogo") { Task { await load() } }
                } else if let prepared {
                    Section("Conferma") {
                        LabeledContent(draft.name, value: euros(prepared.integer("amountCents")))
                        if let quote {
                            LabeledContent("Dal budget", value: euros(quote.integer("budgetCents")))
                            LabeledContent("Dai risparmi", value: euros(quote.integer("fromSavingsCents")))
                            ForEach(quote.records("budgetRows").indices, id: \.self) { i in
                                let row = quote.records("budgetRows")[i]
                                LabeledContent(CivilDate.monthTitle(row.text("month")), value: euros(row.integer("cents")))
                            }
                        }
                        Button(uncertain ? "Riprova lo stesso salvataggio" : "Conferma e salva") { Task { await submit() } }
                            .accessibilityIdentifier("funding-confirm")
                        if !uncertain {
                            Button("Modifica") { self.prepared = nil; quote = nil; error = nil }
                        }
                    }
                } else {
                    Button("Verifica i dati") { Task { await submit() } }.accessibilityIdentifier("funding-review")
                }
            }
        }
        .navigationTitle("Nuova operazione")
        .navigationBarTitleDisplayMode(.inline)
        .navigationBarBackButtonHidden(working)
        .task(id: store.server) { await load() }
        .privacySensitive()
    }

    private func fields(_ catalog: NativePlanCatalog) -> some View {
        Section {
            Picker("Operazione", selection: $draft.kind) {
                ForEach([NativeFundingKind.split, .transfer], id: \.self) { kind in Text(kind.title).tag(kind) }
            }.onChange(of: draft.kind) { _, _ in
                draft.category = ""
            }
            TextField("Nome", text: $draft.name)
            Picker("Categoria", selection: $draft.category) {
                Text("Seleziona").tag("")
                ForEach(catalog.categories(for: draft.kind)) { category in
                    Text(catalog.label(category)).tag(category.id)
                }
            }
            LabeledContent("Importo totale") {
                TextField("Euro", text: $draft.amount).keyboardType(.decimalPad).multilineTextAlignment(.trailing)
            }
        }
    }

    @ViewBuilder private var movement: some View {
        Section {
            DatePicker("Data", selection: $draft.date, in: CivilDate.date(CivilDate.month() + "-01")...Date.now, displayedComponents: .date)
                .environment(\.timeZone, CivilDate.calendar.timeZone)
            if draft.kind == .transfer {
                Text("Dal conto in chiusura al conto principale. Il server registra entrambi i lati del trasferimento.")
            }
        }
        if draft.kind == .split {
            Section {
                ForEach($draft.shares) { $share in
                    NativeMonthPicker(title: "Mese", selection: $share.month)
                    TextField("Quota in euro", text: $share.amount).keyboardType(.decimalPad)
                }.onDelete { draft.shares.remove(atOffsets: $0) }
                Button("Aggiungi quota") {
                    let month = draft.shares.last.map { String(CivilDate.adding(1, to: $0.month + "-01", component: .month).prefix(7)) }
                    draft.shares.append(.init(month: month ?? CivilDate.month()))
                }.disabled(draft.shares.count >= 12)
            } header: { Text("Quote del budget") }
              footer: { Text("La parte non ripartita verrà presa dai risparmi. Verifica gli importi nell’anteprima del server.") }
        }
    }

    private func euros(_ cents: Int) -> String { (Decimal(cents) / 100).formatted(.currency(code: "EUR")) }

    @MainActor private func load() async {
        let token = UUID()
        generation = token
        working = true
        error = nil
        prepared = nil
        quote = nil
        catalog = nil
        draft.category = ""
        stale = false
        uncertain = false
        defer { if token == generation { working = false } }
        do {
            let month = CivilDate.month()
            let data = try await store.financeReport(NativePlanCatalog.self, query: [URLQueryItem(name: "month", value: month)])
            guard data.month == month, data.revision >= 0, data.catalogRevision >= 0 else { throw URLError(.cannotParseResponse) }
            if token == generation { catalog = data }
        } catch {
            if token == generation { self.error = "Catalogo non disponibile. Riprova quando sei online." }
        }
    }

    @MainActor private func submit() async {
        guard let catalog, !working, !hidden, phase == .active else { return }
        let token = generation
        working = true
        error = nil
        defer { if token == generation { working = false } }
        do {
            if let prepared {
                try await store.createFunding(prepared, kind: draft.kind, scope: catalog.clientScope)
                guard token == generation else { return }
                await store.sync(writeTriggered: true, scope: .finance)
                await store.loadFinancePlans()
                dismiss()
                return
            }
            let body = try draft.payload(catalog, requestID: UUID().uuidString)
            if draft.kind == .split {
                let response = try await store.financeReport(NativeFundingQuote.self, query: NativeFundingDraft.previewQuery(body))
                guard response.matches(body, scope: catalog.clientScope) else {
                    throw Message(text: "Quote non confermate dal server. Nessun movimento inviato.")
                }
                quote = response.preview
            } else if draft.kind == .transfer {
                let day = CivilDate.day(draft.date)
                let ledger = try await store.financeReport(NativeCorrectionLedger.self, query: [
                    URLQueryItem(name: "from", value: day), URLQueryItem(name: "to", value: CivilDate.adding(1, to: day))
                ])
                guard ledger.clientScope == catalog.clientScope, ledger.revision == catalog.catalogRevision,
                      ledger.allowsClosingTransfer else {
                    stale = true
                    throw Message(text: "Conto non disponibile o catalogo cambiato. Ricarica prima di riprovare.")
                }
            }
            if token == generation { prepared = body }
        } catch {
            guard token == generation else { return }
            if let issue = error as? Message { self.error = issue.localizedDescription }
            else if let issue = error as? NativeRequestRejected, [400, 403, 409].contains(issue.status) {
                stale = true
                self.error = "Operazione rifiutata. Ricarica e verifica i dati prima di riprovare."
            } else {
                uncertain = prepared != nil
                self.error = uncertain ? "Esito non confermato. Riprova senza cambiare l’operazione." : "Verifica non disponibile. Riprova online."
            }
        }
    }
}
