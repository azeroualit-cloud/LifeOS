import SwiftUI

struct MovementHistory110: View {
    @EnvironmentObject private var store: NativeStore
    @State private var draft: Record?
    @State private var message = ""
    @State private var busy = false
    @State private var trash = false

    private var entries: [Record] {
        store.state.changes110.filter { $0.amount("time") > Date().timeIntervalSince1970 - 30 * 86400 && (!trash || $0.record("after").isEmpty) }
    }
    static func summary(_ row: Record) -> String {
        let amount = abs(row.amount("amount")).euro
        let date = row.text("date", fallback: row.text("actual_date"))
        let name = row.text("description", fallback: row.text("name"))
        return [name, amount, date, row.text("account"), row.text("category"), row.text("notes", fallback: row.text("note")), row.text("budgetTreatment"), row.text("recoveryMonths")].filter { !$0.isEmpty }.joined(separator: " · ")
    }
    var body: some View {
        List {
            Toggle("Solo cestino", isOn: $trash)
            Text("Modifiche ai movimenti da questo dispositivo negli ultimi 30 giorni. Controlla la destinazione prima di confermare il recupero.")
            if !message.isEmpty { Text(message) }
            if entries.isEmpty { Text("Nessuna operazione.") }
            ForEach(entries, id: \.changeID110) { item in
                let before = item.record("before"), after = item.record("after")
                Section(Date(timeIntervalSince1970: item.amount("time")).formatted()) {
                    if !before.isEmpty { Text("Prima · " + Self.summary(before)) }
                    if !after.isEmpty { Text("Dopo · " + Self.summary(after)) }
                    if !before.isEmpty {
                        Button(after.isEmpty ? "Recupera come nuova spesa" : "Rivedi e annulla modifica") { Task { await review(item) } }
                            .disabled(busy || !store.state.pending.isEmpty)
                    } else if store.state.pending.contains(where: { $0.id == after.text("requestId") && !$0.accepted && $0.payload.integer("expenseRoutingVersion") == 1 }) {
                        Button("Annulla invio", role: .destructive) {
                            Task {
                                do { try await store.cancelPendingExpense(after.text("requestId")); message = "Invio annullato." }
                                catch { message = error.localizedDescription }
                            }
                        }
                    } else { Text("Per annullare un inserimento già inviato, verifica il movimento nel registro.") }
                }
            }
        }
        .navigationTitle("Cronologia")
        .navigationDestination(isPresented: Binding(get: { draft != nil }, set: { if !$0 { draft = nil } })) {
            if let draft { MovementEditor(record: draft) }
        }
    }

    private func review(_ item: Record) async {
        busy = true; defer { busy = false }
        let before = item.record("before"), after = item.record("after")
        guard before.text("financePlanPaymentId").isEmpty, before.text("utilityCompetenceStartMonth").isEmpty,
              before.text("movement_type", fallback: before.text("type")) == "Spesa",
              ["auto","ordinary",""].contains(before.text("budgetTreatment")) else {
            message = "Questa voce ha regole speciali. Verifica piano, rate e conto nel registro."; return
        }
        var result = before
        if after.isEmpty {
            guard before.text("account") == "Trade Republic" else { message = "Verifica il conto prima di reinserire il movimento."; return }
            result.removeValue(forKey: "row")
            result["restoreID110"] = .string(item.text("id"))
        } else {
            result["row"] = after["row"]
            result["expected110"] = .object(after)
        }
        result["historyID110"] = .string(item.text("id"))
        draft = result
    }
}

private extension Dictionary where Key == String, Value == JSONValue {
    var changeID110: String { text("id") }
}
