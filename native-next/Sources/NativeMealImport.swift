import Foundation

/// Wire format of contracts/manual-meal-json.mjs. Only whole-meal totals.
struct NativeMealImport {
    let name, source: String
    let protein, carbohydrate, fat: Double
    let calories, fibre: Double?
    let micro: [String: Double]

    init(_ raw: String) throws {
        let invalid = Message(text: "Incolla un solo oggetto JSON con i totali del pasto.")
        guard raw.utf16.count <= 20000,
              let fields = try? JSONDecoder().decode(Record.self, from: Data(raw.utf8)),
              Set(fields.keys).isSubset(of: ["name", "protein", "fat", "carbs", "carbohydrate", "fibre",
                                            "calories", "kcal", "source", "micro"]),
              fields["carbs"] == nil || fields["carbohydrate"] == nil,
              fields["kcal"] == nil || fields["calories"] == nil else { throw invalid }
        name = fields.text("name").trimmingCharacters(in: .whitespacesAndNewlines)
        guard !name.isEmpty, name.utf16.count <= 160 else { throw Message(text: "Inserisci il nome del pasto, massimo 160 caratteri.") }
        switch fields["source"] ?? .null {
        case .null: source = ""
        case .string(let value): source = value.trimmingCharacters(in: .whitespacesAndNewlines)
        default: throw invalid
        }
        guard source.utf16.count <= 160 else { throw Message(text: "Riduci la fonte a 160 caratteri.") }
        func number(_ value: JSONValue?, max: Double = 10000) throws -> Double? {
            guard let value, value != .null else { return nil }
            guard case .number(let amount) = value, amount.isFinite, (0...max).contains(amount) else {
                throw Message(text: "Controlla i valori numerici e le unità di misura.")
            }
            return (amount * 1000).rounded() / 1000
        }
        guard let p = try number(fields["protein"]), let c = try number(fields["carbs"] ?? fields["carbohydrate"]),
              let f = try number(fields["fat"]) else { throw Message(text: "Servono protein, carbs e fat in grammi.") }
        protein = p
        carbohydrate = c
        fat = f
        calories = try number(fields["kcal"] ?? fields["calories"], max: 100000)
        fibre = try number(fields["fibre"])
        var known = [String: Double]()
        var seen = Set<String>()
        switch fields["micro"] ?? .null {
        case .null: break
        case .object(let values):
            for (key, value) in values {
                let id = key == "folateMass" ? "folate" : key
                guard let nutrient = NativeTrackedNutrient(rawValue: id), nutrient != .vitaminK,
                      nutrient != .epaDha, seen.insert(id).inserted else {
                    throw Message(text: "Micronutriente duplicato o non supportato.")
                }
                known[id] = try number(value, max: 1000000)
            }
        default: throw invalid
        }
        micro = known
    }

    func command(date: Date, id: UUID) -> Record {
        let parts = CivilDate.calendar.dateComponents([.hour, .minute], from: date)
        return [
            "type": .string("create_manual"), "requestId": .string(id.uuidString),
            "day": .string(CivilDate.day(date)), "time": .string(String(format: "%02d:%02d", parts.hour!, parts.minute!)),
            "name": .string(name), "protein": .number(protein), "carbohydrate": .number(carbohydrate),
            "fat": .number(fat), "fibre": fibre.map(JSONValue.number) ?? .null,
            "calories": calories.map(JSONValue.number) ?? .null,
            "mealEstimate": .object(["source": .string(source), "micro": .object(micro.mapValues(JSONValue.number))])
        ]
    }
}

struct NativeMealScope: NativeScopedResponse {
    let clientScope, day: String
}

struct NativeMealAttempt {
    let body: Record
    let scope: String
    let origin: URL
}
