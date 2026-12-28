import SwiftUI

struct NativeCorrectionLedger: NativeFinanceReport {
    static let route = "movements"
    let clientScope: String
    let revision, version: Int
    let closedBudgetWritesProtected: Bool?
    let rows: [Movement]
    let nextCursor: String?
    struct Availability: Decodable { let archivedAccounts: [String] }
    let accountAvailability: Availability?
    var allowsClosingTransfer: Bool { accountAvailability?.archivedAccounts.contains(NativeLedgerAccount.closing) != true }

    struct Movement: Decodable, Identifiable {
        let row, amountCents: Int
        let date, versionToken: String
        let description: String?
        let historicalWriteBlocked, closedCorrectionEligible: Bool?
        struct Fund: Decodable {
            let planRevision: Int
            let paymentId, planId, planName: String
        }
        struct Utility: Decodable {
            struct Share: Decodable { let month: String; let cents: Int }
            let planRevision, utilitySavingsCents: Int
            let billId, planName: String
            let budgetAllocations: [Share]
        }
        let closedLinkedFundCorrection: Fund?
        let closedLinkedUtilityCorrection: Utility?
        var eligible: Bool {
            historicalWriteBlocked == true && [closedCorrectionEligible == true, closedLinkedFundCorrection != nil,
                                                closedLinkedUtilityCorrection != nil].filter { $0 }.count == 1
        }
        var id: Int { row }

        func draft(revision: Int, amount: Int, month: String?, shares: [String: String], requestID: String,
                   newDate: String? = nil, distribution: [NativeFundingDraft.Share] = []) -> Record? {
            guard eligible,
                  (-100_000_000 ... -1).contains(amountCents), (1...100_000_000).contains(amount),
                  versionToken.count == 64, versionToken.allSatisfy({ $0.isHexDigit }),
                  row > 0, revision >= 0 else { return nil }
            let target = newDate ?? date
            guard CivilDate.day(CivilDate.date(target)) == target, target <= CivilDate.day(),
                  closedLinkedUtilityCorrection == nil || target == date else { return nil }
            var change = (String(target.prefix(7)) < CivilDate.month() ? amount : 0) + amountCents
            var command: Record = ["row": .int(row), "requestId": .string(requestID),
                                   "expectedToken": .string(versionToken), "expectedRevision": .int(revision),
                                   "amountCents": .int(amount), "date": .string(target)]
            guard amount != -amountCents || target != date || closedLinkedUtilityCorrection != nil else { return nil }
            if let fund = closedLinkedFundCorrection {
                command["expectedPaymentId"] = .string(fund.paymentId)
                command["expectedPlanRevision"] = .int(fund.planRevision)
                return command
            }
            if let utility = closedLinkedUtilityCorrection {
                command["expectedBillId"] = .string(utility.billId)
                command["expectedPlanRevision"] = .int(utility.planRevision)
                guard !utility.budgetAllocations.isEmpty, (0..<amount).contains(utility.utilitySavingsCents) else { return nil }
                let multiple = utility.budgetAllocations.count > 1
                var rows: [JSONValue] = []
                var total = utility.utilitySavingsCents
                change = 0
                for share in utility.budgetAllocations {
                    guard (1...100_000_000).contains(share.cents), NativePlanRules.validMonth(share.month) else { return nil }
                    let proposed = multiple ? Input.cents(shares[share.month] ?? "") : amount - utility.utilitySavingsCents
                    guard let proposed else { return nil }
                    total += proposed
                    if share.month < CivilDate.month() { change += proposed - share.cents }
                    rows.append(.object(["month": .string(share.month), "cents": .int(proposed)]))
                }
                guard total == amount else { return nil }
                if multiple { command["billAllocations"] = .array(rows) }
                if change == 0 { command["settlement"] = .null; return command }
            }
            if change == 0 { command["settlement"] = .null; return command }
            var allocations: [JSONValue] = []
            if !distribution.isEmpty {
                guard month != nil, distribution.count <= 12, Set(distribution.map(\.month)).count == distribution.count else { return nil }
                var total = 0
                for item in distribution.sorted(by: { $0.month < $1.month }) {
                    guard NativePlanRules.validMonth(item.month), item.month >= CivilDate.month(),
                          let cents = Input.cents(item.amount) else { return nil }
                    total += cents
                    allocations.append(.object(["month": .string(item.month), "cents": .int(change < 0 ? -cents : cents)]))
                }
                guard total == abs(change) else { return nil }
            } else if let month {
                guard NativePlanRules.validMonth(month), month >= CivilDate.month() else { return nil }
                allocations.append(.object(["month": .string(month), "cents": .int(change)]))
            }
            command["settlement"] = .object(["savingsCents": .int(month == nil ? change : 0),
                                              "allocations": .array(allocations)])
            return command
        }
    }
}

struct NativeCorrectionList: View {
    @EnvironmentObject private var store: NativeStore
    @Environment(\.scenePhase) private var phase
    @AppStorage("native-hide-money") private var hidden = false
    let month: String
    let updated: () -> Void
    @State private var cursor: String?
    @State private var refresh = UUID()
    private var query: [URLQueryItem] {
        var items = [URLQueryItem(name: "from", value: month + "-01"),
                     URLQueryItem(name: "to", value: CivilDate.adding(1, to: month + "-01", component: .month))]
        if let cursor { items.append(URLQueryItem(name: "cursor", value: cursor)) }
        return items
    }
    var body: some View {
        List {
            if hidden || phase != .active { Text("Dettagli nascosti") }
            else if store.needsSignIn || store.server == nil { Text("Accedi dalle Impostazioni.") }
            else {
                NativeReportSection<NativeCorrectionLedger, AnyView>(query: query) { ledger in
                    guard ledger.version == 2, ledger.closedBudgetWritesProtected == true else { return nil }
                    return AnyView(page(ledger))
                }.id(refresh)
            }
        }
        .navigationTitle("Rettifiche")
        .refreshable { cursor = nil; refresh = UUID() }
        .privacySensitive()
    }

    private func page(_ ledger: NativeCorrectionLedger) -> some View {
        let eligible = ledger.rows.filter { $0.eligible && $0.date.hasPrefix(month + "-") }
        return Section(CivilDate.monthTitle(month)) {
            if eligible.isEmpty { Text("Nessuna spesa rettificabile in questa pagina.") }
            ForEach(eligible) { row in
                NavigationLink {
                    NativeCorrectionEditor(row: row, revision: ledger.revision, scope: ledger.clientScope) {
                        cursor = nil
                        refresh = UUID()
                        updated()
                    }
                } label: {
                    LabeledContent(row.description ?? row.date, value: (Double(row.amountCents) / 100).euro)
                }
            }
            if let next = ledger.nextCursor {
                Button("Pagina successiva") { cursor = next; refresh = UUID() }
            }
            if cursor != nil { Button("Prima pagina") { cursor = nil; refresh = UUID() } }
        }
    }
}

private struct NativeCorrectionEditor: View {
    @EnvironmentObject private var store: NativeStore
    @Environment(\.dismiss) private var dismiss
    @Environment(\.scenePhase) private var phase
    @AppStorage("native-hide-money") private var hidden = false
    let row: NativeCorrectionLedger.Movement
    let revision: Int
    let scope: String
    let updated: () -> Void
    @State private var amount = ""
    @State private var changedDate: Date?
    @State private var distribute = false
    @State private var distribution = [NativeFundingDraft.Share(month: CivilDate.month())]
    @State private var savings = false
    @State private var destination = CivilDate.month()
    @State private var shares: [String: String] = [:]
    @State private var preview: Record?
    @State private var frozen: Record?
    @State private var working = false
    @State private var uncertain = false
    @State private var stale = false
    @State private var message: String?

    var body: some View {
        Form {
            if hidden || phase != .active { Text("Dettagli nascosti") }
            else if store.needsSignIn || store.server == nil { Text("Accedi dalle Impostazioni.") }
            else if stale {
                Text("Movimento o sessione cambiati. Ricarica il registro e verifica la spesa.")
                Button("Ricarica registro") { dismiss(); updated() }
            }
            else {
                Section(row.description ?? "Spesa") {
                    LabeledContent(row.date, value: (Double(row.amountCents) / 100).euro)
                    if let frozen {
                        LabeledContent("Nuovo importo", value: (Double(frozen.integer("amountCents")) / 100).euro)
                    } else {
                        TextField("Nuovo importo in euro", text: $amount).keyboardType(.decimalPad)
                    }
                    if row.closedLinkedUtilityCorrection == nil {
                        DatePicker("Data corretta", selection: Binding(
                            get: { changedDate ?? CivilDate.date(row.date) }, set: { changedDate = $0 }
                        ), in: ...Date.now, displayedComponents: .date)
                            .environment(\.timeZone, CivilDate.calendar.timeZone)
                    }
                    if let fund = row.closedLinkedFundCorrection {
                        Text(fund.planName)
                    } else {
                        if let utility = row.closedLinkedUtilityCorrection {
                            Text(utility.planName)
                            LabeledContent("Risparmi già utilizzati", value: (Double(utility.utilitySavingsCents) / 100).euro)
                            if utility.budgetAllocations.count > 1 {
                                Text("Indica le nuove quote di budget, esclusi i risparmi.")
                                ForEach(utility.budgetAllocations, id: \.month) { share in
                                    TextField(CivilDate.monthTitle(share.month), text: Binding(
                                        get: { shares[share.month] ?? "" }, set: { shares[share.month] = $0 }
                                    )).keyboardType(.decimalPad)
                                }
                            }
                        }
                        Toggle("Usa i risparmi per la differenza sui mesi chiusi", isOn: $savings)
                        if !savings {
                            Toggle("Ripartisci la differenza", isOn: $distribute)
                            if distribute {
                                ForEach($distribution) { $item in
                                    NativeMonthPicker(title: "Mese", selection: $item.month)
                                    TextField("Quota positiva in euro", text: $item.amount).keyboardType(.decimalPad)
                                }.onDelete { distribution.remove(atOffsets: $0) }
                                Button("Aggiungi mese") {
                                    let next = distribution.last.map { NativePlanRules.adding(1, to: $0.month) }
                                    distribution.append(.init(month: next ?? CivilDate.month()))
                                }.disabled(distribution.count >= 12)
                            } else { NativeMonthPicker(title: "Budget", selection: $destination) }
                        }
                    }
                }.disabled(working || preview != nil)
                if let preview {
                    Section("Anteprima") {
                        LabeledContent("Differenza sui mesi chiusi", value: (Double(preview.integer("deltaCents")) / 100).euro)
                        if row.closedLinkedFundCorrection != nil {
                            let plan = preview.record("plan")
                            LabeledContent("Fondo dopo la rettifica", value: (Double(plan.integer("fundAfterCents")) / 100).euro)
                            LabeledContent("Risparmi dopo la rettifica", value: (Double(plan.integer("savingsAfterCents")) / 100).euro)
                        }
                        if row.closedLinkedUtilityCorrection != nil {
                            LabeledContent("Nuova stima", value: (Double(preview.integer("nextEstimateCents")) / 100).euro)
                        }
                        changes("Variazione storica", rows: preview.records("closed"))
                        changes("Mese aperto", rows: preview.records("openChanges"))
                        changes("Ripartizione", rows: preview.record("settlement").records("allocations"))
                        changes("Previsione", rows: preview.records("forecastChanges"))
                        Text("Il budget chiuso resta invariato. Si corregge la spesa originale.")
                        Button(uncertain ? "Riprova la stessa rettifica" : "Conferma rettifica") {
                            Task { await submit() }
                        }
                        if !uncertain {
                            Button("Modifica") { self.preview = nil; frozen = nil; message = nil }
                        }
                    }.disabled(working)
                } else {
                    Button("Verifica rettifica") { Task { await submit() } }
                        .disabled(working || Input.cents(amount) == nil)
                }
                if working { ProgressView() }
                if let message { Text(message) }
            }
        }
        .navigationTitle("Rettifica")
        .navigationBarBackButtonHidden(working)
        .privacySensitive()
    }

    private func changes(_ label: String, rows: [Record]) -> some View {
        ForEach(rows.indices, id: \.self) { index in
            let change = rows[index]
            LabeledContent(label + " · " + change.text("month"), value: (Double(change.integer("cents")) / 100).euro)
        }
    }

    @MainActor private func submit() async {
        guard !working, !hidden, phase == .active else { return }
        working = true
        message = nil
        defer { working = false }
        do {
            if let preview, let frozen {
                _ = try await store.sendCorrection(frozen, scope: scope, previewToken: preview.text("token"))
                await store.sync(writeTriggered: true)
                dismiss()
                updated()
            } else {
                let portions = distribute && !savings ? distribution : []
                guard (!distribute || savings || !portions.isEmpty), let cents = Input.cents(amount),
                      let draft = row.draft(revision: revision, amount: cents,
                                            month: savings ? nil : destination, shares: shares,
                                            requestID: UUID().uuidString, newDate: changedDate.map { CivilDate.day($0) },
                                            distribution: portions) else {
                    message = "Verifica importo, data e quote. La somma deve corrispondere alla differenza sui mesi chiusi."
                    return
                }
                let quote = try await store.sendCorrection(draft, scope: scope, previewToken: nil)
                guard quote["previousAmountCents"] == .int(-row.amountCents),
                      quote["deltaCents"] != nil,
                      quote["settlement"] == (draft["settlement"] ?? .null) else { throw URLError(.cannotParseResponse) }
                if let fund = row.closedLinkedFundCorrection {
                    let plan = quote.record("plan")
                    guard plan.text("planId") == fund.planId, plan.text("paymentId") == fund.paymentId,
                          plan["fundAfterCents"] != nil, plan["savingsAfterCents"] != nil,
                          quote["deltaCents"] == .int(0) else { throw URLError(.cannotParseResponse) }
                } else if let utility = row.closedLinkedUtilityCorrection {
                    guard quote["utilitySavingsCents"] == .int(utility.utilitySavingsCents),
                          quote["nextEstimateCents"] != nil else { throw URLError(.cannotParseResponse) }
                } else {
                    let closed = String(draft.text("date").prefix(7)) < CivilDate.month()
                    guard quote["deltaCents"] == .int((closed ? cents : 0) + row.amountCents) else { throw URLError(.cannotParseResponse) }
                }
                frozen = draft
                preview = quote
            }
        } catch let rejection as NativeRequestRejected where [403, 409].contains(rejection.status) {
            stale = true
        } catch {
            uncertain = preview != nil
            message = uncertain ? "Esito non confermato. Verifica il registro prima di un nuovo inserimento." :
                "Anteprima non disponibile. Aggiorna il registro e riprova."
        }
    }
}
