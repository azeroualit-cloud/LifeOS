import Foundation

/// Spending categories in nine ordered groups, each with its items (preview 93 «Nuova spesa - menu
/// categoria»). The stored category stays the item («Benzina»), so the server is unchanged; the
/// group («Auto») is derived for menus, filters and labels.
enum NativeExpenseGroups {
    /// IPA-102 (CAT-SORT-2026-12-07): the final eight areas decided by Nas, the same as the site. The stored item is
    /// still the historical name; menus and rows show the short one (NativeCategoryTree.label).
    static var order: [(group: String, items: [String])] { NativeCategoryTree.areas.map { ($0.area, $0.leaves.map(\.stored)) } }
    static let builtIn: [(group: String, items: [String])] = [
        ("Casa", ["Affitto", "Condominio", "Utenze", "Elettricità", "Gas", "Acqua", "Arredamento e casa", "Casa"]),
        ("Auto", ["Benzina", "Assicurazione", "Bollo", "Manutenzione auto", "Auto"]),
        ("Spesa", ["Alimentari"]),
        ("Mangiare fuori", ["Ristorazione"]),
        ("Abbonamenti", ["Abbonamenti"]),
        ("Salute e sport", ["Palestra", "Dentista", "Farmaci e visite", "Salute"]),
        ("Persona", ["Shopping"]),
        ("Svago", ["Svago", "Viaggi"]),
        ("Altro", ["Altro"]),
    ]
    /// The group of an item; unknown items go to «Altro».
    static func group(of item: String) -> String { NativeCategoryTree.area(item) }
    /// The available choices arranged by area, in the tree order; old names join their new area (e.g. «Palestra» → Salute e cura).
    static func grouped(_ choices: [String]) -> [(group: String, items: [String])] {
        var result: [(group: String, items: [String])] = []
        for entry in order {
            let known = entry.items.filter { choices.contains($0) }
            let extra = choices.filter { !entry.items.contains($0) && NativeCategoryTree.area($0) == entry.group }.sorted()
            if !(known + extra).isEmpty { result.append((entry.group, known + extra)) }
        }
        let placed = Set(result.flatMap(\.items))
        let rest = choices.filter { !placed.contains($0) }
        if !rest.isEmpty {
            if let index = result.firstIndex(where: { $0.group == "Altro" }) { result[index].items += rest } else { result.append(("Altro", rest)) }
        }
        return result
    }
    /// «Auto · Benzina», or just the item when group and item coincide («Abbonamenti»).
    static func label(_ item: String) -> String { NativeCategoryTree.fullLabel(item) }
}
