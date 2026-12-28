import SwiftUI

struct NativeExactPlanPreview: NativeFinanceReport {
    static let route = "plans/quote"
    let clientScope: String
    let manualAllocationWrites: Bool
    let preview: Record

    static func query(_ intent: NativePlanPaymentIntent) throws -> [URLQueryItem] {
        let data = try JSONEncoder().encode(intent.request.command)
        let fields = try JSONDecoder().decode(Record.self, from: data)
        var query = [URLQueryItem(name: "preview", value: "1")]
        for key in fields.keys.sorted() where key != "type" {
            guard let field = fields[key] else { continue }
            let value: String
            if case .string(let text) = field { value = text }
            else { value = String(decoding: try JSONEncoder().encode(field), as: UTF8.self) }
            query.append(URLQueryItem(name: key, value: value))
        }
        return query
    }

    func matches(_ intent: NativePlanPaymentIntent, proof: NativePlanPaymentProof) -> Bool {
        let command = intent.request.command
        guard manualAllocationWrites, clientScope == intent.scope, preview.integer("version") == 1,
              preview.text("destination") == "plan", preview.text("planId") == command.planId,
              preview.text("cashDate") == command.date, preview.integer("cashCents") == command.amountCents,
              preview["catalogRevision"] == .int(intent.request.catalogRevision),
              preview["planRevision"] == .int(intent.request.expectedRevision),
              preview["availableCents"] == .int(command.expectedAvailableCents),
              preview["fromFundCents"] == .int(proof.quote.fromFundCents),
              preview["competenceMonths"] == .int(command.competenceMonths),
              let exact = command.recoveryAllocations ?? command.billBudgetAllocations else { return false }
        let rows: [JSONValue] = exact.map { .object(["month": .string($0.month), "cents": .int($0.cents)]) }
        let total = exact.reduce(0) { $0 + $1.cents }
        return preview["budgetRows"] == .array(rows) && preview["budgetCents"] == .int(total) &&
            preview["fromSavingsCents"] == .int(proof.quote.uncoveredCents - total)
    }
}

struct NativeExactPlanShares: View {
    @EnvironmentObject private var store: NativeStore
    let proof: NativePlanPaymentProof
    let requestID: String
    @Binding var reviewed: NativePlanPaymentIntent?
    @Binding var rows: [NativeFundingDraft.Share]
    @State private var checking = false
    @State private var error: String?

    static func candidate(_ rows: [NativeFundingDraft.Share], proof: NativePlanPaymentProof, requestID: String) throws -> NativePlanPaymentIntent {
        let values = try rows.sorted { $0.month < $1.month }.map { row -> NativePaymentShare in
            guard let cents = Input.cents(row.amount) else { throw Message(text: "Inserisci una quota positiva per ogni mese.") }
            return NativePaymentShare(month: row.month, cents: cents)
        }
        let savings = proof.quote.uncoveredCents - values.reduce(0) { $0 + $1.cents }
        guard savings >= 0 else { throw Message(text: "Le quote superano la differenza.") }
        return try NativePlanPaymentIntent(proof: proof, savingsCents: savings, budgetMonths: values.map(\.month),
                                           requestID: requestID, exact: values)
    }

    var body: some View {
        ForEach($rows) { $row in
            NativeMonthPicker(title: "Budget", selection: $row.month)
            TextField("Quota in euro", text: $row.amount).keyboardType(.decimalPad)
        }.onDelete { rows.remove(atOffsets: $0) }
        Button("Aggiungi mese") {
            let next = rows.last.map { NativePlanRules.adding(1, to: $0.month) } ?? proof.quote.firstOpenMonth
            rows.append(.init(month: next))
        }.disabled(rows.count >= 12)
        Text("La parte non ripartita resta sui risparmi. I mesi del budget sono indipendenti dalla competenza.")
            .font(.footnote)
        if let reviewed, reviewed == (try? Self.candidate(rows, proof: proof, requestID: requestID)) {
            let command = reviewed.request.command
            let savings = command.utilitySavingsCents ?? (proof.quote.uncoveredCents - (command.recoveryAmountCents ?? 0))
            LabeledContent("Risparmi confermati", value: (Double(savings) / 100).euro)
            LabeledContent("Budget confermato", value: (Double(proof.quote.uncoveredCents - savings) / 100).euro)
        } else {
            Button("Verifica quote") { Task { await check() } }.disabled(checking || rows.isEmpty)
                .accessibilityIdentifier("payment-exact-preview")
            if checking { ProgressView() }
            if let error { Text(error) }
        }
    }

    @MainActor private func check() async {
        guard !checking else { return }
        checking = true
        error = nil
        defer { checking = false }
        do {
            let intent = try Self.candidate(rows, proof: proof, requestID: requestID)
            let response = try await store.financeReport(NativeExactPlanPreview.self, query: NativeExactPlanPreview.query(intent))
            guard response.matches(intent, proof: proof),
                  intent == (try? Self.candidate(rows, proof: proof, requestID: requestID)) else {
                throw Message(text: "Il server non ha confermato le quote. Aggiorna l’anteprima.")
            }
            reviewed = intent
        } catch { self.error = (error as? Message)?.localizedDescription ?? "Verifica delle quote non disponibile. Riprova online." }
    }
}
