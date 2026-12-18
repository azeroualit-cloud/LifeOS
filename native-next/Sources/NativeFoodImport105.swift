import SwiftUI
import UIKit

/// FOOD-IMPORT-APP-105 (Nas 13/12): the site's «Importa alimenti» in the app. Copy the text for the AI (with the names already
/// in the database, so it reuses them instead of making duplicates, and generic names without brand or shop unless written),
/// paste its answer, the foods join the personal ones. Same JSON as the site (one object per food, values per 100 g or 100 ml).
enum NativeFoodImport {
    static func prompt(existing: [String]) -> String {
        let families = NativeGenericFood.Family.allCases.map(\.rawValue).joined(separator: ", ")
        let micro = (NativeTrackedNutrient.micronutrients + [.ala, .epa, .dha]).map { ($0 == .folate ? "folate" : $0.rawValue) + " (" + $0.unit + ")" }.joined(separator: ", ")
        let names = Array(Set(existing.map { $0.trimmingCharacters(in: .whitespaces) }.filter { !$0.isEmpty })).sorted { $0.localizedCompare($1) == .orderedAscending }
        return """
        Prepara un file JSON per l'app LifeOS con gli alimenti che scrivo in fondo: possono essere uno o più, come nomi, marche, link o foto delle etichette.
        Rispondi sempre con un array JSON, anche se l'alimento è uno solo: un elemento per alimento, con i valori per 100 g (o 100 ml se "basis" è "ml"):
        [{"name": "Yogurt greco 0%", "family": "dairy", "basis": "g", "kcal": 54, "protein": 10.3, "carbs": 3, "fat": 0, "fibre": 0, "micro": {"calcium": 110}, "aliases": ["greco"]}]
        Nome: generico e facile da cercare (es. "Succo di ananas"), senza marca, negozio o dettagli che non ho scritto io. Marca in "brand" solo se la scrivo io.
        Niente duplicati: se un alimento è già in questo elenco, non rimetterlo; se è lo stesso con un nome diverso, usa il nome dell'elenco.
        Alimenti già presenti: \(names.isEmpty ? "nessuno" : names.joined(separator: "; ")).
        Famiglie ammesse: \(families).
        Micronutrienti ammessi (chiave = unità): \(micro).
        Usa solo dati dell'etichetta o di fonti affidabili; se un valore non è noto, ometti il campo. Se un alimento è ambiguo (variante, crudo o cotto) chiedimelo prima; altrimenti rispondi solo con il JSON, senza testo prima o dopo.

        Alimenti:
        -
        """
    }

    /// The AI answer → foods. Fences and words around the JSON are ignored; one object alone is accepted.
    static func parse(_ text: String) throws -> [Record] {
        var t = text.replacingOccurrences(of: "```json", with: "").replacingOccurrences(of: "```JSON", with: "").replacingOccurrences(of: "```", with: "")
        t = t.trimmingCharacters(in: .whitespacesAndNewlines)
        guard !t.isEmpty else { throw NativeEventTypesError(errorDescription: "Incolla prima la risposta.") }
        func decode(_ s: String) -> JSONValue? { s.data(using: .utf8).flatMap { try? JSONDecoder().decode(JSONValue.self, from: $0) } }
        var value = decode(t)
        if value == nil {
            let starts = [t.firstIndex(of: "["), t.firstIndex(of: "{")].compactMap { $0 }
            let ends = [t.lastIndex(of: "]"), t.lastIndex(of: "}")].compactMap { $0 }
            guard let start = starts.min(), let end = ends.max(), start < end else { throw NativeEventTypesError(errorDescription: "Non trovo JSON nel testo incollato.") }
            value = decode(String(t[start...end]))
        }
        guard let value else { throw NativeEventTypesError(errorDescription: "Il testo non è JSON valido: controlla di aver copiato tutta la risposta.") }
        let object = value.object
        let list: [Record] = !value.array.isEmpty ? value.array.map(\.object)
            : !object.records("foods").isEmpty ? object.records("foods") : !object.records("items").isEmpty ? object.records("items")
            : !object.text("name").isEmpty ? [object] : []
        let foods = list.filter { !$0.text("name").trimmingCharacters(in: .whitespaces).isEmpty }
        guard !foods.isEmpty else { throw NativeEventTypesError(errorDescription: "Non trovo alimenti nel testo.") }
        return foods
    }

    /// FOOD-DUPLICATE-WARN-105 (Nas 13/12, «un sistema che ti avverte di duplicati prima ancora che lo aggiungi»): names that
    /// look like the same food. Same rule as the site: compare without case, accents and punctuation; equal, one contained in
    /// the other (4+ letters), or the same words in any order ignoring «di, al, alla, con, e…».
    static let stopWords: Set<String> = ["di", "del", "della", "dello", "dei", "delle", "al", "alla", "allo", "ai", "alle", "a", "con", "e", "in", "la", "il", "lo", "le", "i", "gli", "per", "ed", "da", "su", "un", "una", "uno", "degli"]
    static func words(_ name: String) -> [String] {
        key(name).components(separatedBy: CharacterSet.alphanumerics.inverted).filter { !$0.isEmpty && !stopWords.contains($0) }
    }
    static func similar(_ name: String, in names: [String]) -> [String] {
        let mine = words(name), joined = mine.joined(separator: " ")
        guard !mine.isEmpty else { return [] }
        var out: [String] = []
        for other in names {
            let theirs = words(other), their = theirs.joined(separator: " ")
            guard !theirs.isEmpty else { continue }
            let same = Set(mine) == Set(theirs)
            let contained = min(joined.count, their.count) >= 4 && (joined.contains(their) || their.contains(joined))
            if (same || contained), !out.contains(other) { out.append(other) }
        }
        return out
    }
    static func key(_ name: String) -> String { name.folding(options: [.caseInsensitive, .diacriticInsensitive], locale: Locale(identifier: "it_IT")).trimmingCharacters(in: .whitespaces) }

    /// Rows → new personal foods; a name already present (or repeated in the answer) is skipped, never doubled.
    static func foods(_ rows: [Record], existing: [String]) -> (added: [NativeGenericFood], skipped: [String]) {
        var seen = Set(existing.map(key)), added: [NativeGenericFood] = [], skipped: [String] = []
        for row in rows {
            let name = row.text("name").trimmingCharacters(in: .whitespaces)
            guard !seen.contains(key(name)) else { skipped.append(name); continue }
            var r = row
            r["id"] = .string("personal-" + UUID().uuidString)
            var app = row.record("app"); app["detail"] = .string("Personale"); r["app"] = .object(app)
            guard let food = NativeOnlineSync.food(r) else { skipped.append(name); continue }
            seen.insert(key(name)); added.append(food)
        }
        return (added, skipped)
    }
}

struct NativeFoodImportSheet: View {
    @Environment(\.dismiss) private var dismiss
    let existing: [String]
    let onImport: ([NativeGenericFood]) -> Bool
    @State private var pasted = ""
    @State private var message: String?
    @State private var copied = false
    @State private var warned: String?

    var body: some View {
        NavigationStack {
            List {
                Section("1. Testo per l'AI") {
                    Button {
                        UIPasteboard.general.string = NativeFoodImport.prompt(existing: existing); copied = true
                    } label: { Label(copied ? "Copiato" : "Copia il testo", systemImage: copied ? "checkmark" : "doc.on.doc") }
                        .accessibilityIdentifier("food-import-copy")
                    Button {
                        UIPasteboard.general.string = existing.sorted { $0.localizedCompare($1) == .orderedAscending }.joined(separator: "\n")
                    } label: { Label("Copia solo i nomi degli alimenti", systemImage: "list.bullet") }
                        .accessibilityIdentifier("food-import-names")
                }.listRowBackground(NativeDesign.surface)
                Section("2. Risposta dell'AI") {
                    TextField("Incolla qui", text: $pasted, axis: .vertical).lineLimit(6...14)
                        .font(.footnote.monospaced()).autocorrectionDisabled().textInputAutocapitalization(.never)
                        .accessibilityIdentifier("food-import-paste")
                    if let message { NativeInlineMessage(text: message) }
                }.listRowBackground(NativeDesign.surface)
            }
            .modifier(NativeListAppearance(background: NativeDesign.nutritionCanvas))
            .scrollDismissesKeyboard(.interactively)
            .navigationTitle("Importa alimenti").navigationBarTitleDisplayMode(.inline)
            .toolbar {
                ToolbarItem(placement: .cancellationAction) { NativeSheetCancel { dismiss() } }
                ToolbarItem(placement: .confirmationAction) {
                    Button("Importa") { run() }.disabled(pasted.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty)
                        .accessibilityIdentifier("food-import-run")
                }
            }
        }
    }
    private func run() {
        do {
            let result = NativeFoodImport.foods(try NativeFoodImport.parse(pasted), existing: existing)
            // FOOD-DUPLICATE-WARN-105: names close to one already present are shown first; a second «Importa» adds them anyway.
            let close = result.added.compactMap { food -> String? in
                let hits = NativeFoodImport.similar(food.name, in: existing)
                return hits.isEmpty ? nil : food.name + " (simile a " + hits.prefix(3).joined(separator: ", ") + ")"
            }
            if !close.isEmpty, warned != pasted {
                warned = pasted
                message = "Forse doppioni: " + close.joined(separator: "; ") + ". Tocca di nuovo Importa per aggiungerli comunque, o correggi la risposta."
                return
            }
            guard !result.added.isEmpty else { message = "Già presenti: " + result.skipped.joined(separator: ", ") + ". Nessun alimento aggiunto."; return }
            guard onImport(result.added) else { message = "Archivio alimenti non disponibile."; return }
            if result.skipped.isEmpty { dismiss() }
            else { pasted = ""; message = "Aggiunti \(result.added.count). Già presenti, saltati: " + result.skipped.joined(separator: ", ") + "." }
        } catch { message = NativeFailure.message(error) }
    }
}
