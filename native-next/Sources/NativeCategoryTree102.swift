import Foundation

/// CAT-SORT-2026-12-07 (Nas, final list, same as the site ddd7ff0): eight areas, each with short items.
/// The database keeps the historical names (plans and the Worker use them); the app shows the short name.
/// Two-level choice: area, then item. Typing the shop name suggests the item until you pick one yourself.
enum NativeCategoryTree {
    struct Leaf: Equatable { let label: String; let stored: String }
    static var areas: [(area: String, leaves: [Leaf])] {
        guard let doc = NativeFinanceCategories.current else { return defaults }
        return doc.groups.map { group in
            (area: group.name, leaves: group.items.map { Leaf(label: $0, stored: $0) })
        }
    }
    private static let defaults: [(area: String, leaves: [Leaf])] = [
        ("Casa", [Leaf(label: "Affitto", stored: "Affitto"), Leaf(label: "Luce", stored: "Elettricità"), Leaf(label: "Gas", stored: "Gas"),
                  Leaf(label: "Acqua", stored: "Acqua"), Leaf(label: "Condominio", stored: "Condominio"), Leaf(label: "Lavori", stored: "Lavori casa")]),
        ("Cibo", [Leaf(label: "Spesa", stored: "Alimentari"), Leaf(label: "Fuori casa", stored: "Ristorazione")]),
        ("Spostamenti", [Leaf(label: "Benzina", stored: "Benzina"), Leaf(label: "Assicurazione", stored: "Assicurazione"), Leaf(label: "Bollo", stored: "Bollo"),
                         Leaf(label: "Manutenzione e lavaggi", stored: "Manutenzione auto"), Leaf(label: "Pedaggi e parcheggi", stored: "Auto"), Leaf(label: "Trasporti", stored: "Mezzi")]),
        ("Shopping", [Leaf(label: "Vestiti", stored: "Vestiti"), Leaf(label: "Oggetti e tecnologia", stored: "Oggetti e tecnologia")]),
        ("Abbonamenti", [Leaf(label: "Abbonamenti", stored: "Abbonamenti")]),
        ("Salute e cura", [Leaf(label: "Salute", stored: "Salute"), Leaf(label: "Cura e sport", stored: "Cura personale")]),
        ("Tempo libero", [Leaf(label: "Svago", stored: "Svago"), Leaf(label: "Hotel e alloggi", stored: "Viaggi")]),
        ("Altro", [Leaf(label: "Persone", stored: "Persone"), Leaf(label: "Altro", stored: "Altro")]),
    ]
    /// Old and new stored names → short name (lower-cased keys).
    private static let short: [String: String] = {
        let pairs: [(String, String)] = [
            ("Affitto", "Affitto"), ("Elettricità", "Luce"), ("Elettricita", "Luce"), ("Gas", "Gas"), ("Acqua", "Acqua"), ("Condominio", "Condominio"),
            ("Spese condominiali", "Condominio"), ("Utenze", "Bollette"), ("Lavori casa", "Lavori"), ("Arredamento", "Oggetti e tecnologia"),
            ("Arredamento e casa", "Oggetti e tecnologia"), ("Casa", "Lavori"), ("Alimentari", "Spesa"), ("Ristorazione", "Fuori casa"),
            ("Benzina", "Benzina"), ("Assicurazione", "Assicurazione"), ("Bollo", "Bollo"), ("Manutenzione auto", "Manutenzione e lavaggi"),
            ("Auto", "Pedaggi e parcheggi"), ("Pedaggi", "Pedaggi e parcheggi"), ("Treni", "Trasporti"), ("Bus", "Trasporti"), ("Voli", "Trasporti"),
            ("Taxi", "Trasporti"), ("Mezzi", "Trasporti"), ("Vestiti", "Vestiti"), ("Shopping", "Oggetti e tecnologia"),
            ("Oggetti e tecnologia", "Oggetti e tecnologia"), ("Abbonamenti", "Abbonamenti"), ("Salute", "Salute"), ("Dentista", "Salute"),
            ("Farmaci e visite", "Salute"), ("Palestra", "Cura e sport"), ("Cura personale", "Cura e sport"), ("Svago", "Svago"),
            ("Viaggi", "Hotel e alloggi"), ("Persone", "Persone"), ("Famiglia", "Persone"), ("Straordinarie", "Straordinarie"),
            ("Tasse e PagoPA", "Tasse e PagoPA"), ("Risparmio", "Risparmio"), ("Altro", "Altro"), ("Pagamenti non dettagliati", "Altro"), ("Da classificare", "Altro"),
        ]
        return Dictionary(pairs.map { ($0.0.lowercased(), $0.1) }, uniquingKeysWith: { a, _ in a })
    }()
    private static let areaOfLabel: [String: String] = {
        var out: [String: String] = ["Bollette": "Casa", "Straordinarie": "Altro", "Tasse e PagoPA": "Altro", "Risparmio": "Risparmio"]
        for entry in defaults { for leaf in entry.leaves { out[leaf.label] = entry.area } }
        return out
    }()
    static var storedChoices: [String] { areas.flatMap { $0.leaves.map(\.stored) } }

    /// «Elettricità» → «Luce»; unknown names stay as they are.
    static func label(_ stored: String) -> String {
        let clean = stored.trimmingCharacters(in: .whitespacesAndNewlines)
        if let doc=NativeFinanceCategories.current, doc.catalogVersion==2 {return doc.resolve(clean)?.name ?? (clean.isEmpty ? "Altro" : clean)}
        if let doc = NativeFinanceCategories.current, doc.groups.contains(where: { $0.items.contains(clean) }) { return clean }
        return short[clean.lowercased()] ?? (clean.isEmpty ? "Altro" : clean)
    }
    /// The area of a stored (or short) name; unknown → «Altro».
    static func area(_ name: String) -> String {
        if let doc = NativeFinanceCategories.current {
            if doc.catalogVersion==2 {return doc.groupName(name) ?? "Altro"}
            return doc.groups.first(where: { $0.items.contains(name) })?.name ?? "Altro"
        }
        return areaOfLabel[label(name)] ?? "Altro"
    }
    /// The leaves of an area, for the second row of the picker.
    static func leaves(of area: String) -> [Leaf] { areas.first { $0.area == area }?.leaves ?? [] }
    /// «Spostamenti · Benzina», or just the item when area and item coincide.
    static func fullLabel(_ stored: String) -> String {
        let item = label(stored), group = area(stored)
        return group == item || group == "Altro" ? item : group + " · " + item
    }

    /// Suggestion from the shop name (same rules as the site): returns the stored name.
    private static let guesses: [(String, String)] = [
        (#"\b(esso|q8|beyfin|eni|enilive|ip|tamoil)\b|carburant"#, "Benzina"),
        (#"\b(coop|esselunga|conad|lidl|carrefour|eurospin|penny|edeka|pam\b|supermerc|macelleria|ipertosano)"#, "Alimentari"),
        (#"\b(bar\b|caff|pizz|ristor|sushi|kebab|mcdonald|burger|deliveroo|glovo|just ?eat|autogrill|pay4vend|distributor)"#, "Ristorazione"),
        (#"\b(hotel|booking|airbnb|b&b)"#, "Viaggi"),
        (#"\b(cinema|museo|museu|zoo|teatro)"#, "Svago"),
        (#"\b(farmaci|medic|visita|dentist)"#, "Salute"),
        (#"\b(barbier|parrucch|palestra|iris|protein|integrator|tretinoin)"#, "Cura personale"),
        (#"\b(primark|zara|h&m|zalando|shein|piazza italia|pull|vinted|bershka|ovs)"#, "Vestiti"),
        (#"\b(amazon|ikea|obi|mediaworld|media world|swappie|brico|decathlon|higo)"#, "Oggetti e tecnologia"),
        (#"\b(netflix|spotify|apple|prime\b|sky\b|disney|claude|chatgpt|unomobile|iliad|vodafone|tim\b)"#, "Abbonamenti"),
        (#"\b(trenitalia|italo|trainline|treno)"#, "Mezzi"),
        (#"\b(flixbus|bus\b|metro\b|tussam|public transport)"#, "Mezzi"),
        (#"\b(bolt|uber\b|taxi|freenow|free now|itaxi)"#, "Mezzi"),
        (#"\b(ryanair|wizz|easyjet|vueling|ita airways|volo)"#, "Mezzi"),
        (#"\b(autolavagg|lavaggio|elefantino|ricambi|gommist|officina|tagliando)"#, "Manutenzione auto"),
        (#"\b(parchegg|telepass|pedagg|autostrad|abaco)"#, "Auto"),
        (#"\baffitto\b"#, "Affitto"),
        (#"\b(bolletta luce|enel|luce)\b"#, "Elettricità"),
        (#"\b(taptap|regalo|bonifico a)"#, "Persone"),
        (#"\b(caldai|idraulic|elettricist|muratore)"#, "Lavori casa"),
    ]
    static func guess(_ shop: String) -> String? {
        let text = shop.trimmingCharacters(in: .whitespacesAndNewlines)
        guard !text.isEmpty else { return nil }
        let choices = Set(storedChoices)
        return guesses.first { choices.contains($0.1) && text.range(of: $0.0, options: [.regularExpression, .caseInsensitive]) != nil }?.1
    }
}
