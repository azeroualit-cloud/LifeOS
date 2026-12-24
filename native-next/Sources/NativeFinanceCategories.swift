import Foundation

/// CATEGORY-ADMIN-2026-11-24: the expense groups with their items and the income categories are edited in
/// Admin on the site (setting «finance-categories») and read by the app at every refresh, so a change does
/// not need a new build. Without the setting the built-in list stays (NativeExpenseGroups.builtIn).
struct NativeFinanceCategoryDoc: Codable, Equatable {
    struct Group: Codable, Equatable { var name: String; var items: [String] }
    var groups: [Group]
    var income: [String]?
    struct Identity: Codable, Equatable { let id: String; let groupId: String; let name: String; let kind: String; let archived: Bool; let legacyKeys: [String]; let aliases: [String] }
    struct CatalogGroup: Codable, Equatable { let id:String; let name:String;let archived:Bool }
    var catalogVersion: Int? = nil
    var catalogRevision: Int? = nil
    var catalogGroups: [CatalogGroup]? = nil
    var categories: [Identity]? = nil

    static func kinds(_ type:String) -> Set<String> {
        switch type {case "Entrata": return ["income"]; case "Rimborso":return ["expense","income"];case "Trasferimento":return ["transfer"];case "Investimento","Da verificare":return ["other"];default:return ["expense"]}
    }
    func resolve(_ label: String, kind: Set<String>? = nil) -> Identity? {
        let key = label.trimmingCharacters(in:.whitespacesAndNewlines).lowercased()
        guard !key.isEmpty else {return nil}
        let entries = (categories ?? []).filter{kind?.contains($0.kind) ?? true}
        let direct = entries.filter{$0.name.lowercased()==key}
        if direct.count == 1 {return direct[0]}
        let aliases = entries.filter { ($0.legacyKeys+$0.aliases).contains(where:{$0.lowercased()==key}) }
        return aliases.count == 1 ? aliases[0] : nil
    }
    func choices(type:String) -> [String] {
        let allowed=Self.kinds(type), active=Set((catalogGroups ?? []).filter{!$0.archived}.map(\.id))
        return (categories ?? []).filter{allowed.contains($0.kind) && !$0.archived && active.contains($0.groupId)}.map(\.name)
    }
    func groupName(_ label:String) -> String? {
        guard let entry=resolve(label) else{return nil}
        return catalogGroups?.first{$0.id==entry.groupId}?.name
    }

    /// Only usable groups: a name and at least one item, without blanks or repeated items.
    var cleaned: NativeFinanceCategoryDoc {
        var seen = Set<String>()
        let groups = groups.compactMap { group -> Group? in
            let name = group.name.trimmingCharacters(in: .whitespacesAndNewlines)
            let items = group.items.map { $0.trimmingCharacters(in: .whitespacesAndNewlines) }.filter { !$0.isEmpty && seen.insert($0).inserted }
            return name.isEmpty || items.isEmpty ? nil : Group(name: name, items: items)
        }
        let income = (income ?? []).map { $0.trimmingCharacters(in: .whitespacesAndNewlines) }.filter { !$0.isEmpty }
        return NativeFinanceCategoryDoc(groups: groups, income: catalogVersion == 2 ? income : (income.isEmpty ? nil : income), catalogVersion: catalogVersion, catalogRevision: catalogRevision, catalogGroups: catalogGroups, categories: categories)
    }
}

enum NativeFinanceCategories {
    static let key = "native-finance-categories-95"

    /// The list saved from the site, if any.
    static var current: NativeFinanceCategoryDoc? {
        guard let data = UserDefaults.standard.data(forKey: key),
              let doc = try? JSONDecoder().decode(NativeFinanceCategoryDoc.self, from: data), doc.catalogVersion == 2 || !doc.groups.isEmpty else { return nil }
        return doc
    }
    /// Server doc → local copy; an explicit empty legacy list resets; malformed or missing transport preserves the last valid catalog.
    static func store(_ doc: Record) {
        guard let data = try? JSONEncoder().encode(JSONValue.object(doc)),
              let decoded = try? JSONDecoder().decode(NativeFinanceCategoryDoc.self, from: data) else {
            return // malformed transport must not clear the last valid catalog
        }
        let clean = decoded.cleaned
        if clean.groups.isEmpty && clean.catalogVersion != 2 { UserDefaults.standard.removeObject(forKey: key); return }
        if let encoded = try? JSONEncoder().encode(clean) { UserDefaults.standard.set(encoded, forKey: key) }
    }
    /// Expense items to choose from: the site list, else the built-in contract.
    static var expenseChoices: [String] { NativeCategoryTree.storedChoices }
    static var incomeChoices: [String] { if let doc = current, doc.catalogVersion == 2 {return doc.income ?? []};return current?.income ?? NativePlatformContract.incomeCategories }
}
