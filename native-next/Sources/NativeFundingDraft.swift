import Foundation

// Stored wire identifiers required by normalizeCreate, never presentation labels.
enum NativeLedgerAccount {
    static let primary = "Trade Republic"
    static let closing = "Revolut"
}

struct NativePlanCatalog: NativeFinanceReport {
    static let route = "plans"
    let month, clientScope: String
    let revision, catalogRevision: Int
    let catalog: Catalog
    let purposeFilter: Filter?
    struct Catalog: Decodable {
        let categories: [Category]
        let groups: [Group]
        struct Group: Decodable { let id: String; let archived: Bool }
    }
    struct Category: Decodable, Identifiable {
        let id, name, groupId, kind: String
        let archived: Bool
    }
    struct Filter: Decodable {
        let leaves: [Leaf]
        struct Leaf: Decodable { let name: String; let sourceIds: [String] }
    }

    func categories(for kind: NativeFundingKind) -> [Category] {
        let groups = Set(catalog.groups.filter { !$0.archived }.map(\.id))
        let allowed = purposeFilter.map { Set($0.leaves.flatMap(\.sourceIds)) }
        return catalog.categories.filter {
            !$0.archived && groups.contains($0.groupId) &&
            (kind == .transfer ? $0.kind == "transfer" :
                $0.kind == "expense" && (kind == .split || allowed?.contains($0.id) != false))
        }
    }

    func label(_ category: Category) -> String {
        guard let purpose = purposeFilter?.leaves.first(where: { $0.sourceIds.contains(category.id) }),
              purpose.name != category.name else { return category.name }
        return purpose.name + " · " + category.name
    }
}

enum NativeFundingKind: String, CaseIterable {
    case fund, estimated, advance, split, transfer
    var isPlan: Bool { self != .split && self != .transfer }
    var title: String {
        switch self {
        case .fund: return "Impegno flessibile"
        case .estimated: return "Spesa ricorrente stimata"
        case .advance: return "Anticipo da ripartire"
        case .split: return "Spesa con quote personalizzate"
        case .transfer: return "Trasferimento"
        }
    }
}

struct NativeFundingDraft {
    struct Share: Identifiable {
        let id = UUID()
        var month: String
        var amount = ""
    }
    var kind: NativeFundingKind = .fund
    var name = ""
    var category = ""
    var amount = ""
    var date = Date()
    var start = CivilDate.month()
    var end = CivilDate.month()
    var beneficiary = CivilDate.month()
    var limited = false
    var shares = [Share(month: CivilDate.month())]

    func payload(_ catalog: NativePlanCatalog, requestID: String) throws -> Record {
        let title = name.trimmingCharacters(in: .whitespacesAndNewlines)
        guard !title.isEmpty, title.utf16.count <= 120, let cents = Input.cents(amount),
              catalog.categories(for: kind).contains(where: { $0.id == category }) else {
            throw Message(text: "Controlla nome, importo e categoria.")
        }
        let current = CivilDate.month()
        var body: Record = ["requestId": .string(requestID)]
        var fields: Record = ["name": .string(title), "amountCents": .int(cents), "categoryId": .string(category)]
        if kind.isPlan {
            guard NativePlanRules.validMonth(start), start >= current else {
                throw Message(text: "Scegli un primo mese aperto valido.")
            }
            fields["type"] = .string("create")
            fields["kind"] = .string(kind.rawValue)
            fields["startMonth"] = .string(start)
            fields["intervalMonths"] = .int(1)
            if kind == .advance || (kind == .fund && limited) {
                guard NativePlanRules.validMonth(end), end >= start else { throw Message(text: "Controlla il mese finale.") }
                fields["endMonth"] = .string(end)
            }
            if kind == .advance {
                guard NativePlanRules.validMonth(beneficiary), beneficiary >= current, beneficiary < start else {
                    throw Message(text: "Il mese beneficiario deve precedere il recupero.")
                }
                fields["beneficiaryMonth"] = .string(beneficiary)
            }
            body["command"] = .object(fields)
            body["expectedRevision"] = .int(catalog.revision)
            body["catalogRevision"] = .int(catalog.catalogRevision)
            return body
        }
        let day = CivilDate.day(date)
        guard day <= CivilDate.day(), CivilDate.month(date) == current else {
            throw Message(text: "Scegli un giorno del mese aperto, fino a oggi.")
        }
        body.merge(fields) { _, value in value }
        body["expectedRevision"] = .int(catalog.catalogRevision)
        body["date"] = .string(day)
        if kind == .transfer {
            body["type"] = .string("Trasferimento")
            body["account"] = .string(NativeLedgerAccount.closing)
            body["counterpart"] = .string(NativeLedgerAccount.primary)
            return body
        }
        guard (1...12).contains(shares.count), Set(shares.map(\.month)).count == shares.count else {
            throw Message(text: "Usa da 1 a 12 mesi diversi.")
        }
        var rows: [JSONValue] = [], months: [JSONValue] = []
        var total = 0
        for share in shares.sorted(by: { $0.month < $1.month }) {
            guard NativePlanRules.validMonth(share.month), share.month >= current, share.month <= "2039-12",
                  let value = Input.cents(share.amount) else { throw Message(text: "Verifica mesi e importi delle quote.") }
            total += value
            rows.append(.object(["month": .string(share.month), "cents": .int(value)]))
            months.append(.string(share.month))
        }
        guard total <= cents else { throw Message(text: "Le quote superano la spesa.") }
        body["type"] = .string("Spesa")
        body["account"] = .string(NativeLedgerAccount.primary)
        body["months"] = .int(1)
        body["note"] = .string("")
        body["includedInSnapshot"] = .bool(false)
        body["expenseRoutingVersion"] = .int(1)
        body["expenseDestination"] = .string("ordinary")
        body["budgetTreatment"] = .string("recovery")
        body["recoveryAllocations"] = .array(rows)
        body["recoveryMonths"] = .array(months)
        body["recoveryAmountCents"] = .int(total)
        return body
    }

    static func previewQuery(_ body: Record) throws -> [URLQueryItem] {
        var query = [URLQueryItem(name: "preview", value: "1"), URLQueryItem(name: "competenceMonths", value: "1")]
        for key in ["categoryId", "date", "amountCents", "expectedRevision", "expenseDestination", "budgetTreatment",
                    "recoveryAmountCents", "recoveryAllocations", "recoveryMonths"] {
            guard let field = body[key] else { throw URLError(.badURL) }
            let value: String
            if case .string(let text) = field { value = text }
            else { value = String(decoding: try JSONEncoder().encode(field), as: UTF8.self) }
            query.append(URLQueryItem(name: key, value: value))
        }
        return query
    }
}

struct NativeFundingQuote: NativeFinanceReport {
    static let route = "expense-routing"
    let clientScope, categoryId: String
    let manualAllocationWrites: Bool
    let preview: Record
    func matches(_ body: Record, scope: String) -> Bool {
        manualAllocationWrites && scope == clientScope && categoryId == body.text("categoryId") &&
        preview.integer("version") == 1 && preview.text("destination") == "ordinary" &&
        preview.text("budgetTreatment") == "recovery" && preview["cashDate"] == body["date"] &&
        preview["cashCents"] == body["amountCents"] && preview["catalogRevision"] == body["expectedRevision"] &&
        preview["budgetRows"] == body["recoveryAllocations"] && preview["budgetCents"] == body["recoveryAmountCents"] &&
        preview["fromSavingsCents"] == .int(body.integer("amountCents") - body.integer("recoveryAmountCents"))
    }
}
