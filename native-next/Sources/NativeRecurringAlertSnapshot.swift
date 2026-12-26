import Foundation

/// Fresh, validated backend candidates. Missing or malformed data is unavailable, not an empty list.
struct NativeRecurringAlertSnapshot {
    private let catalog: NativeFinanceCategoryDoc
    private let rows: [Record]
    private let confirmedNoMatches: Set<[String]>

    init?(catalog: NativeFinanceCategoryDoc?, response: Record?, month: String, settingsToken: String?) {
        guard let catalog, catalog.catalogVersion == 2, let revision = catalog.catalogRevision, revision >= 0,
              let categories = catalog.categories, let groups = catalog.catalogGroups,
              let response, let settingsToken, !settingsToken.isEmpty,
              response["version"] == .number(2), response["revision"] == .int(revision),
              response["month"] == .string(month), response["settingsToken"] == .string(settingsToken),
              response["notificationWrites"] == .bool(false), case .array(let values)? = response["candidates"] else { return nil }
        var rows: [Record] = [], seen = Set<[String]>()
        for value in values {
            guard case .object(let row) = value else { return nil }
            let id = row.text("categoryId"), name = row.text("name"), ruleId = row.text("ruleId")
            guard !id.isEmpty, !ruleId.isEmpty, !name.isEmpty,
                  categories.contains(where: { category in category.id == id && category.name == name && category.kind == "expense" && !category.archived && groups.contains { $0.id == category.groupId && !$0.archived } }),
                  row["observations"] == .number(2) || row["observations"] == .number(3),
                  Self.wholeNumber(row["actualCents"]), Self.wholeNumber(row["averageCents"]), Self.wholeNumber(row["deltaPercent"]),
                  row.amount("averageCents") > 0, row.amount("actualCents") > row.amount("averageCents"),
                  seen.insert([ruleId, id]).inserted else { return nil }
            rows.append(row)
        }
        self.catalog = catalog; self.rows = rows
        confirmedNoMatches = Self.readNoMatches(response, catalog: catalog, matching: seen)
    }

    /// Missing, old, conflicting or malformed evidence never authorizes cancellation.
    private static func readNoMatches(_ response: Record, catalog: NativeFinanceCategoryDoc, matching: Set<[String]>) -> Set<[String]> {
        guard case .object(let evidence)? = response["reconciliation"], evidence["version"] == .number(1),
              case .array(let values)? = evidence["noMatches"] else { return [] }
        var result = Set<[String]>()
        for value in values {
            guard case .object(let row) = value, case .string(let rule)? = row["ruleId"],
                  case .string(let id)? = row["categoryId"], !rule.isEmpty, !id.isEmpty,
                  (catalog.categories ?? []).contains(where: { category in
                      category.id == id && category.kind == "expense" && !category.archived &&
                      (catalog.catalogGroups ?? []).contains { $0.id == category.groupId && !$0.archived }
                  }), !matching.contains([rule, id]), result.insert([rule, id]).inserted else { return [] }
        }
        return result
    }

    /// Exact owned stable IDs only; an unevaluated category is not a confirmed no-match.
    func obsoleteStablePending(_ identifiers: [String], ruleId: String) -> [String] {
        let obsolete = Set(confirmedNoMatches.filter { $0[0] == ruleId }.map { "financealert-" + ruleId + "-recurring-" + $0[1] })
        return identifiers.filter { obsolete.contains($0) }
    }

    /// Both reads must be confirmed by the server, not recovered from local storage.
    static func fetch(month: String, settingsToken: String?,
                      read: (String, [JSONValue]) async throws -> (value: JSONValue, cached: Bool)) async -> Self? {
        guard let settingsToken, !settingsToken.isEmpty,
              let fresh = try? await read("getSettings", [.string("finance-categories")]), !fresh.cached,
              let data = try? JSONEncoder().encode(JSONValue.object(fresh.value.object.record("doc"))),
              let catalog = try? JSONDecoder().decode(NativeFinanceCategoryDoc.self, from: data), catalog.catalogVersion == 2,
              let remote = try? await read("getFinanceAlertCandidates", []), !remote.cached else { return nil }
        return Self(catalog: catalog, response: remote.value.object, month: month, settingsToken: settingsToken)
    }

    private static func wholeNumber(_ value: JSONValue?) -> Bool {
        guard case .number(let n)? = value else { return false }
        return n.isFinite && n >= 0 && n < Double(Int.max) && n.rounded() == n
    }

    func candidates(ruleId: String) -> [NativeFinanceAlertCandidate] {
        rows.filter { $0.text("ruleId") == ruleId }.map { row in
            let actual = (row.amount("actualCents") / 100).euro, average = (row.amount("averageCents") / 100).euro
            return .init(key: "recurring-" + row.text("categoryId"), title: row.text("name"),
                         body: actual + ", il " + String(row.integer("deltaPercent")) + "% sopra la media di " + String(row.integer("observations")) + " mesi (" + average + ").")
        }
    }

    /// Migrate the latest known name-key timestamp; preserve the old log and never conflate ambiguous aliases.
    func migratedLog(_ log: [String: Date], ruleId: String) -> [String: Date] {
        var result = log
        for category in catalog.categories ?? [] where category.kind == "expense" {
            let key = ruleId + "|recurring-" + category.id
            let old = legacyLabels(category).compactMap { log[ruleId + "|recurring-" + $0] }.max()
            if let old, result[key].map({ $0 < old }) ?? true { result[key] = old }
        }
        return result
    }

    /// Only known old name-based identifiers for this rule, on a confirmed no-candidate result for their stable category.
    func obsoleteLegacyPending(_ identifiers: [String], ruleId: String) -> [String] {
        let active = Set(rows.filter { $0.text("ruleId") == ruleId }.map { $0.text("categoryId") })
        let obsolete = Set((catalog.categories ?? []).filter { $0.kind == "expense" && !active.contains($0.id) }
            .flatMap { legacyLabels($0) }.map { "financealert-" + ruleId + "-recurring-" + $0 })
        return identifiers.filter { obsolete.contains($0) }
    }

    private func legacyLabels(_ category: NativeFinanceCategoryDoc.Identity) -> [String] {
        let categories = catalog.categories ?? []
        let ids = Set(categories.map(\.id))
        func normalized(_ label: String) -> String { label.trimmingCharacters(in: .whitespacesAndNewlines).lowercased() }
        return ([category.name] + category.legacyKeys + category.aliases).filter { label in
            guard !label.isEmpty, !ids.contains(label) else { return false }
            let matches = categories.filter { other in
                other.kind == "expense" && ([other.name] + other.legacyKeys + other.aliases).contains { normalized($0) == normalized(label) }
            }
            return matches.count == 1 && matches[0].id == category.id
        }
    }

    // The existing read-only endpoint evaluates saved rules, not unsaved draft parameters.
    static func previewMessage(ruleType: String) -> String? {
        ruleType == "recurringOver" ? "Anteprima non disponibile per questa bozza: il server valuta le regole salvate sulla media storica." : nil
    }
}
