import Foundation

@MainActor enum NativeNutritionUIFixture {
    static var current: NativeNutritionStore {
        #if DEBUG
        if ProcessInfo.processInfo.arguments.contains("--nutrition-ui-fixture") || ProcessInfo.processInfo.arguments.contains("--health-week-review") { return fixture }
        #endif
        return .shared
    }
    static func prepareReview() async {
        #if DEBUG
        guard ProcessInfo.processInfo.arguments.contains("--health-week-review"), !didSeedReview else { return }
        didSeedReview = true
        // UI tests only: use a throwaway store and the fake writer below.
        // Move the fixture to today solely for display. Sync tests use the exact instants.
        if ProcessInfo.processInfo.arguments.contains("--visual-test"),
           let json = ProcessInfo.processInfo.environment["LIFEOS_DIARY_FIXTURE_JSON"] {
            guard let response = try? JSONDecoder().decode(JSONValue.self, from: Data(json.utf8)),
                  let row = response.object.records("entries").first,
                  var entry = NativeFoodDiarySync.entry(row) else { return }
            let defaults = UserDefaults.standard
            var arguments = defaults.volatileDomain(forName: UserDefaults.argumentDomain)
            arguments[NativeTrackedNutrient.goalsKey] = ["magnesium": 350, "potassium": 1400]
            defaults.removeVolatileDomain(forName: UserDefaults.argumentDomain)
            defaults.setVolatileDomain(arguments, forName: UserDefaults.argumentDomain)
            entry.date = .now
            _ = await fixture.applyRemote(entry)
            return
        }
        let calendar = Calendar.current
        let today = calendar.startOfDay(for: .now)
        for offset in -14...0 {
            guard let date = calendar.date(byAdding: .day, value: offset, to: today),
                  var item = NativeNutritionEntry.direct(id: UUID(), date: date, protein: 32,
                                                         carbohydrate: 65, fat: 18, fibre: 8) else { continue }
            item.foodName = "Pasto di prova"
            item.portionGrams = 300 // FOOD-LOG-EDIT-2026-11-25: the quantity the edit test changes
            item.nutrientValues = [
                "vitaminC": .init(amount: 25, estimateSource: nil),
                "zinc": .init(amount: 11, estimateSource: nil),
                "potassium": .init(amount: 1800, estimateSource: nil),
                "epa": .init(amount: 90, estimateSource: nil),
                "dha": .init(amount: 110, estimateSource: nil)
            ]
            _ = await fixture.save(item)
        }
        if ProcessInfo.processInfo.arguments.contains("--health-catalog-review") {
            for name in ["Gin Tonic", "Gin Tonic", "Biscotti"] {
                guard let food = NativeGenericFood.matches(name).first,
                      let item = food.portion(id: UUID(), date: today, grams: food.cocktail == nil ? 100 : 1) else { continue }
                _ = await fixture.save(item)
            }
        }
        #endif
    }
    #if DEBUG
    private static var didSeedReview = false
    private static let fixture = NativeNutritionStore(directory: FileManager.default.temporaryDirectory.appendingPathComponent(UUID().uuidString), writer: Writer())
    private final class Writer: NativeNutritionWriting {
        private var attempted = false
        func authorize(includeFibre: Bool) async throws {}
        func write(_ entry: NativeNutritionEntry) async throws {
            if !attempted && ProcessInfo.processInfo.arguments.contains("--nutrition-write-failure") {
                attempted = true; throw Message(text: "Scrittura interrotta. Riprova senza reinserire i valori.")
            }
        }
        func delete(_ entry: NativeNutritionEntry) async throws {}
    }
    #endif
}
