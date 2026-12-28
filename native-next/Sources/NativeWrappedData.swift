import Foundation

// WRAPPED-109 (Nas 14/12): «Il tuo anno» e «La tua settimana» a storie, come sul sito (web/wrapped109).
// Qui solo i numeri: giorni, somme, storie. Sola lettura dei dati che l'app ha già (server, diario, Salute).

struct NativeWrappedRecordedNutrition: Equatable {
    let calories: Double
    let protein: Double?
    let carbohydrate: Double?
    let fat: Double?
}

struct NativeWrappedDay: Equatable {
    var spend = 0.0, kcal = 0.0, protein = 0.0, carbs = 0.0, fat = 0.0
    var meals = 0, workouts = 0 // meals is legacy-only; connected meal count is not defined by the DTO.
    var steps = 0.0, workoutMinutes = 0.0, weight = 0.0
    var shift = ""
    var recordedNutrition: NativeWrappedRecordedNutrition? = nil
}

struct NativeWrappedPlace: Equatable { let lat: Double, lon: Double, kind: String }

struct NativeWrappedInput {
    var days: [String: NativeWrappedDay] = [:]
    var foods: [String: Int] = [:]
    var categories: [String: Double] = [:]
    var movements = 0
    var places: [NativeWrappedPlace] = []
    var canonicalNutrition = false

    static let healthKinds = [
        "HKQuantityTypeIdentifierStepCount": "steps", "HKWorkoutTypeIdentifier": "workout", "HKQuantityTypeIdentifierBodyMass": "weight",
        "HKQuantityTypeIdentifierDietaryEnergyConsumed": "kcal", "HKQuantityTypeIdentifierDietaryProtein": "protein",
        "HKQuantityTypeIdentifierDietaryCarbohydrates": "carbs", "HKQuantityTypeIdentifierDietaryFatTotal": "fat",
    ]

    /// Connected report projection: exact recorded range, never device diary/HealthKit estimates.
    /// Total entry count does not identify meals or distinguish supplements; food frequency is not in this DTO.
    func applyingCanonicalNutrition(_ snapshot: NativeNutritionPeriodSnapshot?, from: String, to: String) throws -> NativeWrappedInput {
        let requested = Set(NativeWrapped.days(from, to))
        guard let snapshot, !requested.isEmpty, requested.count <= 366,
              Set(snapshot.rows.keys) == requested, Set(days.keys) == requested else { throw URLError(.cannotParseResponse) }
        var result = self
        result.canonicalNutrition = true
        result.foods = [:]
        for day in requested {
            guard var row = result.days[day], let recorded = snapshot.rows[day] else { throw URLError(.cannotParseResponse) }
            row.kcal = 0; row.protein = 0; row.carbs = 0; row.fat = 0; row.meals = 0; row.recordedNutrition = nil
            if recorded.entries > 0, let calories = recorded.macros.calories.amount {
                let intake = NativeWrappedRecordedNutrition(calories: calories, protein: recorded.macros.protein.amount,
                                                           carbohydrate: recorded.macros.carbohydrate.amount, fat: recorded.macros.fat.amount)
                row.recordedNutrition = intake
                row.kcal = intake.calories; row.protein = intake.protein ?? 0; row.carbs = intake.carbohydrate ?? 0; row.fat = intake.fat ?? 0
            }
            result.days[day] = row
        }
        return result
    }

    /// Legacy/demo projection only: the diary wins on its days, Salute fills the others.
    static func build(from: String, to: String, health: [Record], diary: [NativeNutritionEntry], transactions: [Record], shifts: [Record],
                      bloom: [Record], categoryName: (String) -> String = { $0 }) -> NativeWrappedInput {
        var out = NativeWrappedInput()
        for day in NativeWrapped.days(from, to) { out.days[day] = NativeWrappedDay() }
        var healthFood: [String: [String: Double]] = [:]
        for row in health {
            let day = row.text("day")
            guard out.days[day] != nil, let kind = healthKinds[row.text("type")] else { continue }
            let value = row.amount("sum")
            switch kind {
            case "steps": out.days[day]!.steps += value
            case "workout": out.days[day]!.workouts += max(1, row.integer("count")); out.days[day]!.workoutMinutes += value
            case "weight": out.days[day]!.weight = value / Double(max(1, row.integer("count")))
            default: healthFood[day, default: [:]][kind, default: 0] += value
            }
        }
        for entry in diary where entry.confirmed && entry.deletionPending != true {
            let day = CivilDate.day(entry.date)
            guard out.days[day] != nil else { continue }
            out.days[day]!.meals += 1
            out.days[day]!.kcal += NSDecimalNumber(decimal: entry.calories).doubleValue
            out.days[day]!.protein += NSDecimalNumber(decimal: entry.protein).doubleValue
            out.days[day]!.carbs += NSDecimalNumber(decimal: entry.carbohydrate).doubleValue
            out.days[day]!.fat += NSDecimalNumber(decimal: entry.fat).doubleValue
            if let name = entry.foodName?.trimmingCharacters(in: .whitespaces), !name.isEmpty { out.foods[name, default: 0] += 1 }
        }
        for (day, food) in healthFood where out.days[day]?.meals == 0 && (food["kcal"] ?? 0) > 0 {
            out.days[day]!.kcal = food["kcal"] ?? 0
            out.days[day]!.protein = food["protein"] ?? 0; out.days[day]!.carbs = food["carbs"] ?? 0; out.days[day]!.fat = food["fat"] ?? 0
        }
        for row in transactions {
            let day = String(row.text("date").prefix(10)), amount = row.amount("amount"), type = row.text("type")
            guard out.days[day] != nil, amount < 0, type == "Spesa" else { continue }
            out.days[day]!.spend -= amount
            out.movements += 1
            out.categories[categoryName(row.text("displayCategory", fallback: row.text("category", fallback: "Altro"))), default: 0] -= amount
        }
        for row in shifts where out.days[row.text("day")] != nil { out.days[row.text("day")]!.shift = row.text("kind") }
        var seen = Set<String>()
        for item in bloom where item["trashedAt"].map({ $0 == .null }) ?? true && !item.flag("archived") {
            var place = item.record("place")
            if place.isEmpty, let data = item.text("place").data(using: .utf8), let parsed = try? JSONDecoder().decode(Record.self, from: data) { place = parsed }
            let lat = place.amount("latitude"), lon = place.amount("longitude")
            guard place["latitude"] != nil, abs(lat) <= 90, abs(lon) <= 180, seen.insert(String(format: "%.4f,%.4f", lat, lon)).inserted else { continue }
            out.places.append(NativeWrappedPlace(lat: lat, lon: lon, kind: place.text("kind").trimmingCharacters(in: .whitespaces)))
        }
        return out
    }
}

/// One story. Visuals are data only: the view draws them.
struct NativeWrappedSlide: Identifiable {
    enum Visual {
        case intro(Int)
        case rows([(label: String, value: Double, text: String, color: Int?)])
        case columns([Double])
        case line([Double])
        case weeks([Int])
        case road([Double])
        case pins([(x: Double, y: Double)], chips: [String])
        case art(String)
        case summary([(label: String, value: String, color: Int, art: String?)])
        case none
    }
    let id: String
    var background: Int          // index in NativeWrapped.palette; -1 = near black
    var title: String
    var value: Double? = nil
    var decimals = 0
    var prefix = ""
    var unit = ""
    var caption = ""
    var footnote = ""
    var visual: Visual = .none
    var fullArt = false
    var darkText: Bool { background == NativeWrapped.yellow }
}

enum NativeWrapped {
    /// Site category palette (dataviz, dark), fixed order; turni keep the app colours (LifeOSShiftPalette).
    static let paletteHex: [UInt32] = [0x338ced, 0xe76624, 0x00a888, 0xd28e05, 0xe24d8b, 0x9887ef, 0x0aac23, 0xeb6263]
    static let yellow = 3, black = -1
    static let shiftHex: [String: UInt32] = ["morning": 0x639bcf, "afternoon": 0x6caf7a, "night": 0xadb2bc, "rest": 0xdf986d, "off": 0xdf986d, "holiday": 0xdec34e]
    static let shiftName: [String: String] = ["morning": "mattina", "afternoon": "pomeriggio", "night": "notte", "rest": "riposo", "off": "riposo", "holiday": "ferie"]
    static let worked: Set<String> = ["morning", "afternoon", "night"]
    static let months = ["gennaio", "febbraio", "marzo", "aprile", "maggio", "giugno", "luglio", "agosto", "settembre", "ottobre", "novembre", "dicembre"]
    static let weekdays = ["lunedì", "martedì", "mercoledì", "giovedì", "venerdì", "sabato", "domenica"]
    static let weekdayShort = ["Lun", "Mar", "Mer", "Gio", "Ven", "Sab", "Dom"]

    static func days(_ from: String, _ to: String) -> [String] {
        var out: [String] = [], day = from
        while day <= to, out.count < 800 { out.append(day); day = CivilDate.adding(1, to: day) }
        return out
    }
    static func weekday(_ day: String) -> Int { (CivilDate.calendar.component(.weekday, from: CivilDate.date(day)) + 5) % 7 }
    static func month(_ day: String) -> Int { max(0, (Int(day.dropFirst(5).prefix(2)) ?? 1) - 1) }
    /// The year on show: in December the current one, otherwise the one before.
    // getLifeData covers the previous, selected and following calendar months.
    static func shiftWindows(_ months: [String]) -> [String] {
        stride(from: 0, to: months.count, by: 3).map { months[min($0 + 1, months.count - 1)] }
    }

    static func yearOnShow(today: String = CivilDate.day()) -> Int {
        let year = Int(today.prefix(4)) ?? CivilDate.calendar.component(.year, from: Date())
        return today.dropFirst(5).prefix(2) == "01" ? year - 1 : year
    }
    /// Dashboard banner from 1 December to 31 January.
    static func bannerSeason(today: String = CivilDate.day()) -> Bool { ["12", "01"].contains(String(today.dropFirst(5).prefix(2))) }
    static func lastMonday(today: String = CivilDate.day()) -> String { CivilDate.adding(-weekday(today) - 7, to: today) }

    static func number(_ value: Double, _ decimals: Int = 0) -> String {
        let style = FloatingPointFormatStyle<Double>.number.precision(.fractionLength(decimals)).grouping(.automatic).locale(Locale(identifier: "it_IT"))
        let text = abs(value).formatted(style)
        return (value < 0 && text.contains(where: { $0 != "0" && $0 != "," })) ? "−" + text : text
    }
    static func hash(_ text: String) -> UInt64 { text.utf8.reduce(1469598103934665603) { ($0 ^ UInt64($1)) &* 1099511628211 } }

    private static func observedCalories(_ day: NativeWrappedDay, canonical: Bool) -> Double? {
        if canonical { return day.recordedNutrition?.calories }
        return day.kcal > 300 ? day.kcal : nil
    }

    // MARK: L'anno

    static func year(_ year: Int, _ input: NativeWrappedInput) -> [NativeWrappedSlide] {
        let rows = input.days.sorted { $0.key < $1.key }
        var slides = [NativeWrappedSlide(id: "intro", background: black, title: "Il tuo anno", caption: "Spese, cibo, corpo, movimento, lavoro e i posti di Bloom.", visual: .intro(year))]
        var tiles: [(label: String, value: String, color: Int, art: String?)] = []

        let spent = rows.reduce(0) { $0 + $1.value.spend }
        if spent > 0 {
            var byMonth = Array(repeating: 0.0, count: 12)
            for (day, row) in rows { byMonth[month(day)] += row.spend }
            let worst = byMonth.firstIndex(of: byMonth.max() ?? 0) ?? 0
            let top = input.categories.sorted { $0.value > $1.value }.prefix(5)
            slides.append(NativeWrappedSlide(id: "spend", background: 0, title: "Nel \(year) hai speso", value: spent, decimals: 2, prefix: "€ ",
                                             caption: "in \(number(Double(input.movements))) movimenti · il mese più caro: \(months[worst])",
                                             visual: .rows(top.map { (label: $0.key, value: $0.value / (top.first?.value ?? 1), text: "€ " + number($0.value, 2), color: Int?.none) })))
            tiles.append((label: "Speso", value: "€ " + number(spent, 2), color: 0, art: nil))
        }
        let fed = rows.compactMap { entry -> (String, Double)? in
            observedCalories(entry.value, canonical: input.canonicalNutrition).map { (entry.key, $0) }
        }
        if fed.count >= 7 {
            let average = fed.reduce(0) { $0 + $1.1 } / Double(fed.count)
            var byMonth = Array(repeating: [Double](), count: 12)
            for (day, amount) in fed { byMonth[month(day)].append(amount) }
            let means = byMonth.map { $0.isEmpty ? 0 : $0.reduce(0, +) / Double($0.count) }
            let low = (means.filter { $0 > 0 }.min() ?? 0) * 0.8, high = means.max() ?? 1
            let food = input.foods.max { $0.value < $1.value }
            let foodNote = input.canonicalNutrition ? "Cibo più frequente: dato non disponibile." : (food.map { $0.value >= 5 ? "Il cibo che torna più spesso: \($0.key), \($0.value) volte." : "" } ?? "")
            slides.append(NativeWrappedSlide(id: "food", background: 1, title: "Hai mangiato in media", value: average.rounded(), unit: "kcal",
                                             caption: "su \(fed.count) giorni tracciati",
                                             footnote: foodNote,
                                             visual: .columns(means.map { $0 > 0 ? max(0.04, ($0 - low) / max(1, high - low)) : 0 })))
            tiles.append((label: "Media giornaliera", value: number(average) + " kcal", color: 1, art: nil))
        }
        let weighed = rows.filter { $0.value.weight > 0 }
        if weighed.count >= 2, let first = weighed.first?.value.weight, let last = weighed.last?.value.weight {
            var byMonth = Array(repeating: [Double](), count: 12)
            for (day, row) in weighed { byMonth[month(day)].append(row.weight) }
            let means = byMonth.compactMap { $0.isEmpty ? nil : $0.reduce(0, +) / Double($0.count) }
            let low = (means.min() ?? 0) - 0.5, high = (means.max() ?? 0) + 0.5
            var drop: (month: Int, value: Double)?
            let indexed = byMonth.enumerated().compactMap { $0.element.isEmpty ? nil : ($0.offset, $0.element.reduce(0, +) / Double($0.element.count)) }
            for i in indexed.indices.dropFirst() { let d = indexed[i].1 - indexed[i - 1].1; if d < (drop?.value ?? -0.3) { drop = (indexed[i].0, d) } }
            let delta = ((last - first) * 10).rounded() / 10
            slides.append(NativeWrappedSlide(id: "weight", background: 2, title: "Il tuo peso", value: delta, decimals: 1, unit: "kg",
                                             caption: "da \(number(first, 1)) a \(number(last, 1)) kg",
                                             footnote: drop.map { "Il calo più netto: \(months[$0.month]), \(number($0.value, 1)) kg" } ?? "",
                                             visual: .line(means.map { (high - $0) / max(0.1, high - low) })))
            tiles.append((label: "Peso", value: (delta > 0 ? "+" : "") + number(delta, 1) + " kg", color: 2, art: nil))
        }
        let trained = rows.filter { $0.value.workouts > 0 }
        if !trained.isEmpty {
            let count = trained.reduce(0) { $0 + $1.value.workouts }, minutes = trained.reduce(0) { $0 + $1.value.workoutMinutes }
            var byDay = Array(repeating: 0, count: 7), weeks = Array(repeating: 0, count: 52)
            let start = CivilDate.date("\(year)-01-01")
            for (day, row) in trained {
                byDay[weekday(day)] += row.workouts
                weeks[min(51, max(0, Int(CivilDate.date(day).timeIntervalSince(start) / 604_800)))] += row.workouts
            }
            slides.append(NativeWrappedSlide(id: "train", background: 5, title: "Ti sei allenato", value: Double(count), unit: count == 1 ? "volta" : "volte",
                                             caption: "\(number(minutes / 60)) ore in tutto · giorno preferito: \(weekdays[byDay.firstIndex(of: byDay.max() ?? 0) ?? 0])",
                                             footnote: "52 settimane, una per quadrato. Più chiaro, più allenamenti.",
                                             visual: .weeks(weeks.map { $0 >= 4 ? 3 : $0 >= 3 ? 2 : $0 > 0 ? 1 : 0 })))
            tiles.append((label: "Allenamenti", value: number(Double(count)), color: 5, art: nil))
        }
        let walked = rows.filter { $0.value.steps > 0 }
        if walked.count >= 7, let best = walked.max(by: { $0.value.steps < $1.value.steps }) {
            let total = walked.reduce(0) { $0 + $1.value.steps }
            var byMonth = Array(repeating: [Double](), count: 12)
            for (day, row) in walked { byMonth[month(day)].append(row.steps) }
            let means = byMonth.compactMap { $0.isEmpty ? nil : $0.reduce(0, +) / Double($0.count) }
            let low = means.min() ?? 0, high = means.max() ?? 1
            slides.append(NativeWrappedSlide(id: "steps", background: yellow, title: "Hai camminato", value: total.rounded(),
                                             caption: "passi, circa \(number(total * 0.75 / 1000)) km",
                                             footnote: "Il giorno record: \(Int(best.key.suffix(2)) ?? 1) \(months[month(best.key)]), \(number(best.value.steps)) passi.",
                                             visual: .road(means.map { ($0 - low) / max(1, high - low) })))
            tiles.append((label: "Passi", value: total >= 1_000_000 ? number(total / 1_000_000, 2) + " mln" : number(total), color: yellow, art: nil))
        }
        var shifts: [String: Int] = [:]
        for (_, row) in rows where !row.shift.isEmpty { shifts[row.shift, default: 0] += 1 }
        let work = shifts.filter { worked.contains($0.key) }.values.reduce(0, +)
        if work > 0 {
            let kinds = shifts.sorted { $0.value > $1.value }
            slides.append(NativeWrappedSlide(id: "shifts", background: 7, title: "Al lavoro", value: Double(work), unit: "turni",
                                             caption: kinds.map { "\($0.value) \(shiftName[$0.key] ?? $0.key)" }.joined(separator: " · "),
                                             visual: .rows(kinds.map { (label: (shiftName[$0.key] ?? $0.key).capitalized, value: Double($0.value) / Double(kinds[0].value), text: String($0.value), color: -2) })))
            tiles.append((label: "Turni", value: number(Double(work)), color: 7, art: nil))
        }
        if !input.places.isEmpty {
            let lat = input.places.map(\.lat).sorted(), lon = input.places.map(\.lon).sorted()
            let q = { (a: [Double], f: Double) in a[Int(Double(a.count - 1) * f)] }
            let (y0, y1, x0, x1) = (q(lat, 0.05), q(lat, 0.95), q(lon, 0.05), q(lon, 0.95))
            let pins = input.places.filter { $0.lat >= y0 && $0.lat <= y1 && $0.lon >= x0 && $0.lon <= x1 }.prefix(120)
                .map { (x: x1 > x0 ? 0.06 + ($0.lon - x0) / (x1 - x0) * 0.88 : 0.5, y: y1 > y0 ? 0.94 - ($0.lat - y0) / (y1 - y0) * 0.88 : 0.5) }
            var kinds: [String: Int] = [:]
            for place in input.places where !place.kind.isEmpty { kinds[place.kind, default: 0] += 1 }
            slides.append(NativeWrappedSlide(id: "places", background: 4, title: "Oggi in Bloom hai", value: Double(input.places.count), unit: input.places.count == 1 ? "posto" : "posti",
                                             caption: "salvati sulla mappa",
                                             visual: .pins(Array(pins), chips: kinds.sorted { $0.value > $1.value }.prefix(4).map { "\($0.key) \($0.value)" })))
            tiles.append((label: "Posti in Bloom", value: number(Double(input.places.count)), color: 4, art: nil))
        }
        slides.append(NativeWrappedSlide(id: "end", background: black, title: "Il tuo \(year)", visual: .summary(Array(tiles.prefix(8)))))
        return slides
    }

    // MARK: La settimana (grafica generativa: nasce dai numeri)

    struct Week {
        let monday: String
        let rows: [NativeWrappedDay]
        let seed: UInt64
        let backgrounds: [Int]
        var spend: [Double] { rows.map(\.spend) }
        var steps: [Double] { rows.map(\.steps) }
        var minutes: [Double] { rows.map(\.workoutMinutes) }
        var weights: [Double] { rows.map(\.weight) }
        var shifts: [String] { rows.map(\.shift) }
        var maxEnergy: Double { max(1, rows.map(\.kcal).max() ?? 0) }
    }

    static func week(_ monday: String, _ input: NativeWrappedInput) -> (week: Week, slides: [NativeWrappedSlide]) {
        let span = days(monday, CivilDate.adding(6, to: monday)), rows = span.map { input.days[$0] ?? NativeWrappedDay() }
        let seed = hash(monday + rows.map { row in
            let values = [row.spend, row.steps, row.workoutMinutes, row.kcal, row.weight, row.protein, row.carbs, row.fat]
            return values.map { String($0) }.joined(separator: "|") + "|\(row.shift)|\(row.workouts)"
        }.joined(separator: ","))
        let order = (0..<paletteHex.count).sorted { hash("\($0)-\(seed)") < hash("\($1)-\(seed)") }
        let week = Week(monday: monday, rows: rows, seed: seed, backgrounds: [black, order[0], order[1], black, order[2], order[3], black])
        let end = CivilDate.adding(6, to: monday), m0 = month(monday), m1 = month(end)
        let label = m0 == m1 ? "\(Int(monday.suffix(2)) ?? 1) – \(Int(end.suffix(2)) ?? 1) \(months[m1])" : "\(Int(monday.suffix(2)) ?? 1) \(months[m0]) – \(Int(end.suffix(2)) ?? 1) \(months[m1])"
        var slides = [NativeWrappedSlide(id: "cover", background: black, title: "La tua settimana", caption: label, visual: .art("cover"), fullArt: true)]
        var tiles: [(label: String, value: String, color: Int, art: String?)] = []

        let spent = week.spend.reduce(0, +)
        if spent > 0 {
            let before = input.days.filter { $0.key < monday }, weeksBefore = Double(before.count) / 7
            let mean = weeksBefore >= 1 ? before.values.reduce(0) { $0 + $1.spend } / weeksBefore : 0
            let diff = mean > 0 ? Int(((spent - mean) / mean * 100).rounded()) : nil
            let worst = week.spend.firstIndex(of: week.spend.max() ?? 0) ?? 0
            slides.append(NativeWrappedSlide(id: "spend", background: week.backgrounds[1], title: "Hai speso", value: spent, decimals: 2, prefix: "€ ",
                                             caption: (diff.map { "\($0 > 0 ? "+" : $0 < 0 ? "−" : "")\(abs($0))% sulla tua media · " } ?? "") + "giorno più caro: \(weekdays[worst])",
                                             visual: .art("spend")))
            tiles.append((label: "Spese", value: "€ " + number(spent, 2), color: week.backgrounds[1], art: "spend"))
        }
        let fed = rows.compactMap { observedCalories($0, canonical: input.canonicalNutrition) }
        if !fed.isEmpty {
            let average = fed.reduce(0, +) / Double(fed.count)
            slides.append(NativeWrappedSlide(id: "food", background: week.backgrounds[2], title: "Hai mangiato in media", value: average.rounded(), unit: "kcal",
                                             caption: "\(fed.count) giorni su 7 · anelli rispetto al massimo settimanale: proteine, carboidrati, grassi", visual: .art("food")))
            tiles.append((label: "Calorie medie", value: number(average), color: week.backgrounds[2], art: "food"))
        }
        let walked = week.steps.filter { $0 > 0 }, workouts = rows.reduce(0) { $0 + $1.workouts }, minutes = week.minutes.reduce(0, +)
        if !walked.isEmpty || workouts > 0 {
            let best = week.steps.firstIndex(of: week.steps.max() ?? 0) ?? 0
            let parts = [workouts > 0 ? "\(workouts) allenament\(workouts == 1 ? "o" : "i"), \(Int(minutes) / 60) h \(Int(minutes) % 60) min" : "",
                         walked.isEmpty ? "" : "al giorno, il migliore \(weekdays[best])"].filter { !$0.isEmpty }
            slides.append(NativeWrappedSlide(id: "move", background: black, title: "Ti sei mosso",
                                             value: walked.isEmpty ? Double(workouts) : (walked.reduce(0, +) / Double(walked.count)).rounded(),
                                             unit: walked.isEmpty ? "allenamenti" : "passi", caption: parts.joined(separator: " · "), visual: .art("move")))
            if !walked.isEmpty { tiles.append((label: "Passi al giorno", value: number(walked.reduce(0, +) / Double(walked.count)), color: black, art: "move")) }
        }
        let weighed = week.weights.filter { $0 > 0 }
        if let last = weighed.last, let first = weighed.first {
            let delta = last - first
            slides.append(NativeWrappedSlide(id: "weight", background: week.backgrounds[4], title: "Il tuo peso", value: (last * 10).rounded() / 10, decimals: 1, unit: "kg",
                                             caption: weighed.count < 2 ? "una pesata" : abs(delta) < 0.05 ? "stabile in settimana" : "\(delta > 0 ? "+" : "−")\(number(abs(delta), 1)) kg in settimana",
                                             visual: .art("weight")))
            tiles.append((label: "Peso", value: number(last, 1) + " kg", color: week.backgrounds[4], art: "weight"))
        }
        if week.shifts.contains(where: { !$0.isEmpty }) {
            var count: [String: Int] = [:]
            for kind in week.shifts where !kind.isEmpty { count[kind, default: 0] += 1 }
            let work = week.shifts.filter { worked.contains($0) }.count
            slides.append(NativeWrappedSlide(id: "shifts", background: week.backgrounds[5], title: "Al lavoro", value: Double(work), unit: work == 1 ? "turno" : "turni",
                                             caption: count.sorted { $0.value > $1.value }.map { "\($0.value) \(shiftName[$0.key] ?? $0.key)" }.joined(separator: " · "), visual: .art("shifts")))
            tiles.append((label: "Turni", value: String(work), color: week.backgrounds[5], art: "shifts"))
        }
        if workouts > 0 { tiles.append((label: "Allenamenti", value: String(workouts), color: black, art: "cover")) }
        if slides.count == 1 { slides.append(NativeWrappedSlide(id: "empty", background: week.backgrounds[1], title: "Settimana tranquilla", caption: "Nessun dato registrato.", visual: .art("cover"), fullArt: true)) }
        slides.append(NativeWrappedSlide(id: "end", background: black, title: "La tua settimana", caption: label, visual: .summary(Array(tiles.prefix(6)))))
        return (week, slides)
    }

    // MARK: Dati finti per il simulatore (--visual-test)

    static func demo(from: String, to: String) -> NativeWrappedInput {
        var input = NativeWrappedInput(), seed: UInt64 = 42, weight = 84.6
        func next() -> Double { seed = seed &* 6364136223846793005 &+ 1442695040888963407; return Double(seed >> 11) / Double(1 << 53) }
        let kinds = ["morning", "afternoon", "night", "rest", "morning", "afternoon", "rest"]
        for (i, day) in days(from, to).enumerated() {
            var row = NativeWrappedDay()
            row.steps = 3000 + next() * 12000
            if next() < 0.45 { row.workouts = 1; row.workoutMinutes = 40 + next() * 50 }
            if next() < 0.5 { weight -= 0.013 + (next() - 0.5) * 0.05; row.weight = weight }
            if next() < 0.85 { row.kcal = 1900 + next() * 800; row.protein = 150; row.carbs = 250; row.fat = 70 }
            row.spend = (day.hasSuffix("-01") ? 650 : 0) + (next() < 0.6 ? 3 + next() * 45 : 0)
            row.shift = kinds[i % 7]
            input.days[day] = row
        }
        input.movements = input.days.count
        input.categories = ["Affitto": 7800, "Spesa": 3140, "Fuori casa": 1980, "Benzina": 1410, "Svago": 1260]
        input.foods = ["Yogurt greco": 212]
        input.places = (0..<37).map { i in NativeWrappedPlace(lat: 45.40 + next() * 0.15, lon: 9.10 + next() * 0.2, kind: ["Ristorante", "Bar", "Viaggio", "Museo"][i % 4]) }
        return input
    }
}
