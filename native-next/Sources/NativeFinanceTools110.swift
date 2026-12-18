import SwiftUI
import UniformTypeIdentifiers

struct FinanceCSV110: FileDocument {
    static var readableContentTypes: [UTType] { [.commaSeparatedText] }
    let bytes: Data
    init(configuration: ReadConfiguration) throws { bytes = configuration.file.regularFileContents ?? Data() }
    func fileWrapper(configuration: WriteConfiguration) throws -> FileWrapper { FileWrapper(regularFileWithContents: bytes) }

    static func field(_ value: String) -> String {
        let clean = value.components(separatedBy: .controlCharacters).joined(separator: " ").trimmingCharacters(in: .whitespacesAndNewlines)
        let safe = clean.first.map { "=+-@".contains($0) } == true ? "'" + clean : clean
        return "\"" + safe.replacingOccurrences(of: "\"", with: "\"\"") + "\""
    }
    init(rows: [Record], from: String, to: String) throws {
        var ids = Set<Int>()
        var output = "\u{FEFF}Data;Movimento;Tipo;Categoria;Conto;Importo EUR\r\n"
        for row in rows.sorted(by: { $0.text("date") < $1.text("date") }) {
            let day = row.text("date")
            guard day >= from && day <= to else { continue }
            guard ids.insert(row.integer("row")).inserted else { throw Message(text: "Movimento duplicato. Aggiorna i dati e riprova.") }
            let fields = ["date", "name", "type", "category", "account"].map { Self.field(row.text($0)) }
            output += fields.joined(separator: ";") + ";" + String(format: "%.2f", row.amount("amount")).replacingOccurrences(of: ".", with: ",") + "\r\n"
        }
        guard !ids.isEmpty else { throw Message(text: "Nessun movimento eseguito nel periodo.") }
        bytes = Data(output.utf8)
    }
}

struct Recovery110: Identifiable {
    let month: String
    let cents: Int
    let row: Int
    let name: String
    var id: String { month + "-" + String(row) }

    static func read(_ policies: [Record]) -> (items: [Self], issues: [String]) {
        var items: [Self] = [], issues: [String] = []
        for p in policies where p.text("treatment") == "recovery" && p.text("status") == "Eseguito" {
            let parts = (try? NativeFastJSON.parse(Data(p.text("recovery_json").utf8)))?.array.map(\.object) ?? []
            let months = parts.map { $0.text("month") }
            let total = parts.reduce(0) { $0 + $1.integer("amount_cents") }
            let name = p.text("description")
            guard !parts.isEmpty, Set(months).count == parts.count, parts.count <= 60,
                  months.allSatisfy({ $0.range(of: #"^20\d\d-(0[1-9]|1[0-2])$"#, options: .regularExpression) != nil && $0 >= String(p.text("actual_date").prefix(7)) }),
                  total > 0, total <= Int((abs(p.amount("amount")) * 100).rounded()),
                  parts.allSatisfy({ $0.integer("amount_cents") >= 0 }) else { issues.append(name); continue }
            let sorted = parts.sorted { $0.text("month") < $1.text("month") }
            if sorted.map({ $0.integer("amount_cents") }) != NativeValidation.shares(cents: total, months: parts.count) { issues.append(name) }
            for part in sorted {
                items.append(Self(month: part.text("month"), cents: part.integer("amount_cents"), row: p.integer("movement_source_row"), name: name))
            }
        }
        return (items.sorted { $0.month < $1.month }, issues)
    }
}

struct NativeFinanceTools110: View {
    @EnvironmentObject private var store: NativeStore
    @Environment(\.dismiss) private var dismiss
    @State private var from = CivilDate.date(CivilDate.month() + "-01")
    @State private var to = Date()
    @State private var document: FinanceCSV110?
    @State private var exporting = false
    @State private var running = false
    @State private var message = ""
    @State private var selection: Record?
    @State private var job: Task<Void, Never>?

    var body: some View {
        NavigationStack {
            List {
                NavigationLink("Cronologia e cestino") { MovementHistory110() }.accessibilityIdentifier("finance-history-110")
                budget
                calendar
                Section("Esporta movimenti eseguiti") {
                    DatePicker("Dal", selection: $from, in: ...to, displayedComponents: .date)
                    DatePicker("Al", selection: $to, in: from..., displayedComponents: .date)
                    if running {
                        Button("Interrompi") { job?.cancel() }
                    } else {
                        Button("Esporta CSV · estremi inclusi") { job = Task { await export() } }
                    }
                    if !message.isEmpty { Text(message).font(.footnote) }
                }
            }
            .navigationTitle("Dettagli e strumenti")
            .toolbar { ToolbarItem(placement: .cancellationAction) { Button("Chiudi") { dismiss() } } }
            .navigationDestination(isPresented: Binding(get: { selection != nil }, set: { if !$0 { selection = nil } })) {
                if let selection { MovementEditor(record: selection) }
            }
        }
        .onDisappear { job?.cancel() }
        .fileExporter(isPresented: $exporting, document: document, contentType: .commaSeparatedText, defaultFilename: "LifeOS-movimenti") { result in
            if case .failure = result { message = "Esportazione non completata." }
            document = nil
        }
    }

    private func movement(_ r: Record) -> some View {
        Button { selection = r } label: { LabeledContent(r.text("name"), value: r.amount("amount").euro) }
    }
    private var budget: some View {
        let plans = store.finance.record("plansV2")
        let flow = NativeBudgetFlow(summary: store.summary, plans: plans.records("plans"), month: store.financeMonth)
        return Section(CivilDate.monthTitle(store.financeMonth)) {
            DisclosureGroup("Stipendio di riferimento · " + (Double(flow.salaryCents)/100).euro) {
                Text("Accrediti del mese. La base del budget può essere una media storica.")
                ForEach(store.transactions.filter { $0.amount("amount") > 0 }, id: \.self110) { movement($0) }
            }
            ForEach(flow.rows) { row in
                DisclosureGroup(row.name + " · " + (Double(row.amountCents)/100).euro) {
                    let matched = matches(row, plans: plans)
                    let recoveries = Recovery110.read(store.finance.record("extraPlan").records("budgetPolicies")).items.filter {
                        $0.month == store.financeMonth && "Recupero \u{b7} " + $0.name == row.name && $0.cents == row.amountCents
                    }
                    ForEach(recoveries) { item in
                        Button("Apri movimento " + item.name) { selection = ["row": .int(item.row)] }
                    }
                    if matched.isEmpty && recoveries.isEmpty { Text("Nessun movimento diretto identificato. Può essere una quota accantonata.") }
                    ForEach(matched, id: \.self110) { movement($0) }
                    Text("Residuo progressivo " + (Double(row.remainingCents)/100).euro)
                }
            }
            DisclosureGroup("Speso · " + (Double(flow.spentCents)/100).euro) {
                Text("Uscite del mese, incluse quelle coperte da piani e risparmi.")
                ForEach(store.transactions.filter { $0.amount("amount") < 0 }, id: \.self110) { movement($0) }
            }
            LabeledContent("Residuo", value: (Double(flow.remainingCents)/100).euro)
            ForEach(plans.records("plans").filter { $0.text("status") != "active" && $0.integer("contributionCents") != 0 }, id: \.planKey110) { p in
                Text("Verifica la quota del fondo non attivo " + p.text("name"))
            }
        }
    }
    private func matches(_ row: NativeBudgetFlow.Row, plans: Record) -> [Record] {
        let ids = plans.records("payments").filter { $0.text("planId") == row.planID && $0.text("status") != "deleted" }
            .flatMap { [$0.integer("movementId"), $0.integer("existingMovementId")] }.filter { $0 > 0 }
        return store.transactions.filter { ids.contains($0.integer("row")) || (row.planID == nil && [$0.text("category"), $0.text("displayCategory")].contains(row.name)) }
    }
    private var calendar: some View {
        let plan = store.finance.record("extraPlan")
        let schedule = Recovery110.read(plan.records("budgetPolicies"))
        let upcoming = schedule.items.filter { $0.month >= store.financeMonth }
        return Section("Rate dal mese selezionato") {
            if plan["budgetPolicies"] == nil { Text("Calendario non disponibile in questa copia.") }
            else if upcoming.isEmpty { Text("Nessuna rata registrata nel periodo.") }
            ForEach(upcoming) { part in
                Button { selection = ["row": .int(part.row)] } label: {
                    LabeledContent(CivilDate.monthTitle(part.month) + " · " + part.name, value: (Double(part.cents)/100).euro)
                }
            }
            ForEach(schedule.issues.indices, id: \.self) { i in Text("Quote da verificare · " + schedule.issues[i]) }
        }
    }
    private func export() async {
        running = true; defer { running = false }
        let start = CivilDate.day(from), end = CivilDate.day(to), origin = store.server
        var rows: [Record] = []
        do {
            var month = String(start.prefix(7))
            while month <= String(end.prefix(7)) {
                try Task.checkCancellation()
                guard origin == store.server, store.financialPending.isEmpty else { throw Message(text: "Sincronizza i movimenti prima di esportare.") }
                message = CivilDate.monthTitle(month)
                if store.isDemo {
                    if month == store.financeMonth { rows += store.transactions }
                } else {
                    let args: [JSONValue] = [.int(Int(month.prefix(4)) ?? 0), .int(Int(month.suffix(2)) ?? 0)]
                    let answer = try await store.readDetailed("getFinanceData", args: args, useCache: false)
                    let data = try NativeValidation.financeResponse(answer.value)
                    guard data.text("key") == month else { throw Message(text: "Mese non confermato.") }
                    rows += data.records("transactions")
                }
                month = String(CivilDate.adding(1, to: month + "-01", component: .month).prefix(7))
            }
            try Task.checkCancellation()
            document = try FinanceCSV110(rows: rows, from: start, to: end)
            message = ""; exporting = true
        } catch { message = Task.isCancelled ? "Esportazione interrotta." : NativeFailure.message(error) }
    }
}

private extension Dictionary where Key == String, Value == JSONValue {
    var self110: Int { integer("row") }
    var planKey110: String { text("id") }
}
