import SwiftUI

struct NativeNutrientAmount: Codable, Equatable {
    let amount: Decimal
    let estimateSource: String?
}

// Legacy diary rows store a bare number. Encode all new writes as keyed amounts.
extension NativeNutrientAmount {
    init(from decoder: Decoder) throws {
        if let n = try? decoder.singleValueContainer().decode(Decimal.self) {
            self.init(amount: n, estimateSource: nil)
            return
        }
        let fields = try decoder.container(keyedBy: CodingKeys.self)
        self.init(amount: try fields.decode(Decimal.self, forKey: .amount),
                  estimateSource: try fields.decodeIfPresent(String.self, forKey: .estimateSource))
    }
}

enum NativeTrackedNutrient: String, CaseIterable, Identifiable {
    case vitaminC, zinc, vitaminA, vitaminD, vitaminE, vitaminK, vitaminK1, vitaminK2
    case vitaminB1, vitaminB2, vitaminB3, vitaminB5, vitaminB6, folate, vitaminB12
    case calcium, chloride, copper, iron, iodine, magnesium, manganese
    case phosphorus, potassium, selenium, sodium
    case ala, epaDha, epa, dha

    var id: String { rawValue }
    var title: String {
        switch self {
        case .vitaminC: "Vitamina C"
        case .zinc: "Zinco"
        case .vitaminA: "Vitamina A"
        case .vitaminD: "Vitamina D"
        case .vitaminE: "Vitamina E"
        case .vitaminK: "Vitamina K"
        case .vitaminK1: "Vitamina K1"
        case .vitaminK2: "Vitamina K2"
        case .vitaminB1: "Vitamina B1"
        case .vitaminB2: "Vitamina B2"
        case .vitaminB3: "Vitamina B3"
        case .vitaminB5: "Vitamina B5"
        case .vitaminB6: "Vitamina B6"
        case .folate: "Folati"
        case .vitaminB12: "Vitamina B12"
        case .calcium: "Calcio"
        case .chloride: "Cloruro"
        case .copper: "Rame"
        case .iron: "Ferro"
        case .iodine: "Iodio"
        case .magnesium: "Magnesio"
        case .manganese: "Manganese"
        case .phosphorus: "Fosforo"
        case .potassium: "Potassio"
        case .selenium: "Selenio"
        case .sodium: "Sodio"
        case .ala: "ALA"
        case .epaDha: "Omega-3 (EPA + DHA)"
        case .epa: "EPA"
        case .dha: "DHA"
        }
    }
    var unit: String {
        switch self {
        case .vitaminA, .vitaminD, .vitaminK, .vitaminK1, .vitaminK2, .folate, .vitaminB12, .iodine, .selenium: "µg"
        default: "mg"
        }
    }
    // SINU LARN V, adult men 18–64. EFSA for potassium and EPA + DHA.
    // The B1 reference uses the LARN 0.4 mg/1000 kcal at a 2500 kcal baseline.
    static let goalsKey = "native-micro-goals-1221"

    // A valid settings document without custom goals restores the defaults.
    // Malformed responses cannot clear the last valid cache.
    static func cacheGoalDocument(_ response: Record, in defaults: UserDefaults) {
        guard case .object(let doc)? = response["doc"] else { return }
        guard let field = doc["micro"] else {
            cacheGoals([:], in: defaults)
            return
        }
        guard case .object(let values) = field else { return }
        cacheGoals(values, in: defaults)
    }

    static func cacheGoals(_ values: Record, in defaults: UserDefaults) {
        let goals = values.compactMapValues { value -> Double? in
            guard case .number(let n) = value, n.isFinite, n > 0 else { return nil }
            return n
        }
        defaults.set(goals, forKey: goalsKey)
    }

    var dailyReference: Decimal { reference(in: .standard) }

    func reference(in defaults: UserDefaults) -> Decimal {
        if let value = defaults.dictionary(forKey: Self.goalsKey)?[rawValue] as? NSNumber,
           value.doubleValue.isFinite, value.doubleValue > 0 {
            return value.decimalValue
        }
        return defaultReference
    }

    private var defaultReference: Decimal {
        switch self {
        case .vitaminC: 105
        case .zinc: 12
        case .vitaminA: 750
        case .vitaminD: 15
        case .vitaminE: 13
        case .vitaminK, .vitaminK1, .vitaminK2: 135
        case .vitaminB1: 1
        case .vitaminB2: 1.6
        case .vitaminB3: 18
        case .vitaminB5: 5
        case .vitaminB6: 1.6
        case .folate: 330
        case .vitaminB12: 4
        case .calcium: 950
        case .chloride: 2300
        case .copper: 1.4
        case .iron: 10
        case .iodine: 150
        case .magnesium: 350
        case .manganese: 2.5
        case .phosphorus: 550
        case .potassium: 3500
        case .selenium: 55
        case .sodium: 1500
        case .ala: 1250 // EFSA 0.5% energy, at 2250 kcal / 9 kcal per gram.
        case .epaDha, .epa, .dha: 250
        }
    }

    // LARN average requirements are below the displayed references. A flag
    // describes recorded intake, never predicts that a symptom will occur.
    var lowIntakeRule: (threshold: Decimal, function: String)? {
        switch self {
        case .vitaminC: (75, "Produzione di collagene")
        case .zinc: (10, "Funzione immunitaria")
        case .iron: (7, "Trasporto dell’ossigeno")
        case .calcium: (750, "Mineralizzazione delle ossa")
        case .vitaminB2: (1.3, "Produzione di energia")
        case .vitaminB6: (1.4, "Metabolismo delle proteine")
        default: nil
        }
    }

    static let priorities: [Self] = [.vitaminC, .zinc]
    static let omega: [Self] = [.epaDha, .ala, .epa, .dha]
    // The grouped vitamin K row is for tracking; personal food entry retains K1/K2.
    static let micronutrients = allCases.filter { !omega.contains($0) && $0 != .vitaminK }
    static let tracked = allCases.filter { ![.vitaminK1, .vitaminK2, .epa, .dha].contains($0) }

    func value(in entry: NativeNutritionEntry) -> (amount: Decimal, estimated: Bool)? {
        if self == .epaDha || self == .vitaminK {
            let first: Self = self == .epaDha ? .epa : .vitaminK1
            let second: Self = self == .epaDha ? .dha : .vitaminK2
            guard let a = first.value(in: entry), let b = second.value(in: entry) else { return nil }
            return (a.amount + b.amount, a.estimated || b.estimated)
        }
        let value = entry.nutrientValues?[rawValue] ?? (self == .folate ? entry.nutrientValues?["folateMass"] : nil)
        guard let value else { return nil }
        return (value.amount, value.estimateSource != nil)
    }
}

struct NativeNutrientPeriod {
    let amount: Decimal?
    let daysWithValues: Int
    let daysWithEntries: Int
    let partial: Bool
    let estimated: Bool

    static func recordedDays(_ entries: [NativeNutritionEntry], count: Int, now: Date = .now) -> [[NativeNutritionEntry]] {
        let calendar = CivilDate.calendar
        let today = calendar.startOfDay(for: now)
        let confirmed = entries.filter { $0.confirmed && $0.deletionPending != true }
        let grouped = Dictionary(grouping: confirmed) { calendar.startOfDay(for: $0.date) }
        return (0..<count).compactMap { calendar.date(byAdding: .day, value: -$0, to: today) }
            .map { grouped[$0] ?? [] }
    }

    // A percentage is not capped like the progress bar. Round once, after summing.
    static func percent(_ value: Decimal, of reference: Decimal) -> Int? {
        guard reference > 0, value >= 0 else { return nil }
        var raw = value * 100 / reference
        var rounded = Decimal()
        NSDecimalRound(&rounded, &raw, 0, .plain)
        return NSDecimalNumber(decimal: rounded).intValue
    }

    func percentage(of reference: Decimal) -> Int? {
        amount.flatMap { Self.percent($0, of: reference) }
    }

    func progress(toward reference: Decimal) -> Double {
        guard let amount, reference > 0 else { return 0 }
        return NSDecimalNumber(decimal: min(amount / reference, 1)).doubleValue
    }

    func lowIntakeWarning(for nutrient: NativeTrackedNutrient) -> String? {
        guard daysWithValues == 7, !partial, !estimated, let amount,
              let rule = nutrient.lowIntakeRule, amount < rule.threshold else { return nil }
        return rule.function
    }

    init(_ nutrient: NativeTrackedNutrient, days: [[NativeNutritionEntry]]) {
        let values = days.map { $0.compactMap { nutrient.value(in: $0) } }
        let known = values.flatMap { $0 }
        daysWithValues = values.filter { !$0.isEmpty }.count
        daysWithEntries = days.filter { !$0.isEmpty }.count
        partial = zip(days, values).contains { $0.0.count != $0.1.count }
        estimated = known.contains { $0.estimated }
        amount = daysWithValues == 0 ? nil : known.reduce(Decimal.zero) { $0 + $1.amount } / Decimal(daysWithValues)
    }
}

struct NativeNutrientOrdering {
    static let storageKey = "lifeos-nutrient-favorites"
    static let defaultFavorites = "vitaminC,zinc"
    static let orderKey = "lifeos-nutrient-order"

    static func keys(_ value: String) -> [NativeTrackedNutrient] {
        var seen = Set<NativeTrackedNutrient>()
        return value.split(separator: ",").compactMap { NativeTrackedNutrient(rawValue: String($0)) }
            .map { [.vitaminK1, .vitaminK2].contains($0) ? .vitaminK : $0 }
            .filter { NativeTrackedNutrient.tracked.contains($0) && seen.insert($0).inserted }
    }

    static func remaining(favorites: [NativeTrackedNutrient], order: String) -> [NativeTrackedNutrient] {
        let sorted = keys(order)
        return (sorted + NativeTrackedNutrient.tracked.filter { !sorted.contains($0) }).filter { !favorites.contains($0) }
    }

    static func encode(_ nutrients: [NativeTrackedNutrient]) -> String {
        nutrients.map(\.rawValue).joined(separator: ",")
    }
}

struct NativeNutrientProgress: View {
    let nutrient: NativeTrackedNutrient
    let period: NativeNutrientPeriod
    var caption: String? = nil
    var warning = false

    var body: some View {
        let target = nutrient.dailyReference
        // Fewer decimals (point 30): whole numbers from 100, one decimal from 10.
        let format: (Decimal) -> String = { amount in
            let size = NSDecimalNumber(decimal: amount).doubleValue
            let digits = size >= 100 ? 0...0 : size >= 10 ? 0...1 : 0...2
            return amount.formatted(Decimal.FormatStyle().precision(.fractionLength(digits)))
        }
        let current = period.amount.map { (period.estimated ? "≈" : "") + format($0) } ?? "—"
        let value = "\(current) / \(format(target)) \(nutrient.unit)"
        VStack(alignment: .leading, spacing: NativeDesign.Space.xxs) {
            ViewThatFits(in: .horizontal) {
                HStack(spacing: NativeDesign.Space.small) {
                    Text(caption ?? nutrient.title).fontWeight(.semibold)
                    Spacer(minLength: 0)
                    Text(value).monospacedDigit().foregroundStyle(.secondary)
                }
                VStack(alignment: .leading, spacing: NativeDesign.Space.xxs) {
                    Text(caption ?? nutrient.title).fontWeight(.semibold)
                    Text(value).monospacedDigit().foregroundStyle(.secondary)
                }
            }.font(.footnote)
            ProgressView(value: period.progress(toward: target))
                .tint(warning ? NativeDesign.financialRed : NativeDesign.nutritionTitle)
                .accessibilityHidden(true)
        }
        .accessibilityElement(children: .ignore)
        .accessibilityLabel(caption ?? nutrient.title)
        .accessibilityValue(value)
    }
}

struct NativePinnedNutrients: View {
    @AppStorage(NativeNutrientOrdering.storageKey) private var favorites = NativeNutrientOrdering.defaultFavorites
    let entries: [NativeNutritionEntry]
    var date = Date()
    @State private var sources: NativeTrackedNutrient?

    var body: some View {
        let days = NativeNutrientPeriod.recordedDays(entries, count: 1, now: date)
        ForEach(NativeNutrientOrdering.keys(favorites)) { nutrient in
            // MICRO-BREAKDOWN-2026-11-24: a tap shows the foods behind the value.
            Button { sources = nutrient } label: {
                NativeNutrientProgress(nutrient: nutrient, period: .init(nutrient, days: days)).contentShape(Rectangle())
            }
            .buttonStyle(NativePressStyle())
            .accessibilityHint("Mostra da quali alimenti arriva")
            .accessibilityIdentifier("health-progress-" + nutrient.rawValue)
        }
        .sheet(item: $sources) { nutrient in NativeNutrientSourcesSheet(nutrient: nutrient, entries: entries, day: date) }
    }
}

/// MICRO-VIEW-97: micronutrients at a glance as rings (Fitia green when reached, yellow before), four per row;
/// the value and the foods behind it open on tap. Fibre first, then the starred ones.
struct NativeNutrientRing: View {
    let title: String
    let fraction: Double
    let detail: String
    /// IPA-102: fibre keeps its macro colour (violet), like the site.
    var tint: Color? = nil
    var percent: Int? = nil
    var body: some View {
        VStack(spacing: NativeDesign.Space.xxs) {
            ZStack {
                Circle().stroke(NativeDesign.nutritionTrack, lineWidth: NativeDesign.Space.xs)
                Circle().trim(from: 0, to: max(0, min(fraction, 1)))
                    .stroke(tint ?? (fraction >= 0.8 ? NativeDesign.nutritionFill : NativeDesign.nutritionUnder), style: StrokeStyle(lineWidth: NativeDesign.Space.xs, lineCap: .round))
                    .rotationEffect(.degrees(-90))
                Text(String(percent ?? Int((min(fraction, 9.99) * 100).rounded())) + "%").font(.caption2.weight(.semibold)).monospacedDigit()
            }
            .frame(width: NativeDesign.Layout.touchTarget, height: NativeDesign.Layout.touchTarget)
            Text(title).font(.caption2).foregroundStyle(NativeDesign.secondary).lineLimit(1).minimumScaleFactor(0.7)
        }
        .frame(maxWidth: .infinity)
        .accessibilityElement(children: .ignore)
        .accessibilityLabel(title + ", " + detail)
    }
}

struct NativePinnedNutrientRings: View {
    @AppStorage(NativeNutrientOrdering.storageKey) private var favorites = NativeNutrientOrdering.defaultFavorites
    let entries: [NativeNutritionEntry]
    var date = Date()
    let fibre: Double?
    let fibreGoal: Double
    @State private var sources: NativeTrackedNutrient?
    var body: some View {
        let days = NativeNutrientPeriod.recordedDays(entries, count: 1, now: date)
        // One column per ring (at most four): the rings spread over the whole card instead of leaving the right empty (user 28/11).
        let columns = Array(repeating: GridItem(.flexible(), spacing: NativeDesign.Space.small), count: min(4, max(1, NativeNutrientOrdering.keys(favorites).count + 1)))
        LazyVGrid(columns: columns, spacing: NativeDesign.Space.medium) {
            NativeNutrientRing(title: "Fibre", fraction: (fibre ?? 0) / max(1, fibreGoal),
                               detail: (fibre.map { $0.formatted(.number.precision(.fractionLength(0...1))) } ?? "—") + " di " + fibreGoal.formatted(.number.precision(.fractionLength(0))) + " g", tint: NativeDesign.macroFibre)
                .accessibilityIdentifier("health-nutrient-" + "HKQuantityTypeIdentifierDietaryFiber")
            ForEach(NativeNutrientOrdering.keys(favorites)) { nutrient in
                let period = NativeNutrientPeriod(nutrient, days: days)
                Button { sources = nutrient } label: {
                    NativeNutrientRing(title: nutrient.title, fraction: period.progress(toward: nutrient.dailyReference),
                                       detail: (period.amount.map { NSDecimalNumber(decimal: $0).doubleValue.formatted(.number.precision(.fractionLength(0...1))) } ?? "—") + " di " + NSDecimalNumber(decimal: nutrient.dailyReference).stringValue + " " + nutrient.unit,
                                       percent: period.percentage(of: nutrient.dailyReference))
                }
                .buttonStyle(NativePressStyle())
                .accessibilityHint("Mostra da quali alimenti arriva")
                .accessibilityIdentifier("health-progress-" + nutrient.rawValue)
            }
        }
        .sheet(item: $sources) { nutrient in NativeNutrientSourcesSheet(nutrient: nutrient, entries: entries, day: date) }
    }
}

/// MICRO-FULL-NO-LIST-98 (approved mockup MOCKUPS-98B-APPROVED): the full page is a grid of small rings in
/// Vitamine, Minerali and Omega-3, with Oggi / Media 7 giorni, the starred ones on top and the low ones in one card.
/// A tap on a ring opens its detail (week bars and the foods behind it); «Riordina» orders the starred ones.
struct NativeMicronutrientScreen: View {
    @Environment(\.nativeReduceMotion) private var reduceMotion
    @ObservedObject var nutrition: NativeNutritionStore
    var selectedDate = Date()
    @AppStorage(NativeNutrientOrdering.storageKey) private var favorites = NativeNutrientOrdering.defaultFavorites
    @State private var editMode: EditMode = .inactive
    @State private var weekly = false
    @State private var detail: NativeTrackedNutrient?

    static let groups: [(String, [NativeTrackedNutrient])] = [
        ("Vitamine", [.vitaminC, .vitaminA, .vitaminD, .vitaminE, .vitaminK, .vitaminB1, .vitaminB2, .vitaminB3, .vitaminB5, .vitaminB6, .folate, .vitaminB12]),
        ("Minerali", [.calcium, .chloride, .copper, .iron, .iodine, .magnesium, .manganese, .phosphorus, .potassium, .selenium, .sodium, .zinc]),
        ("Omega-3", [.ala, .epaDha])
    ]

    var body: some View {
        let pinned = NativeNutrientOrdering.keys(favorites)
        let days = NativeHealthWeek.days(containing: selectedDate)
        let last = days.last ?? selectedDate
        let weekHasEnded = last < CivilDate.calendar.startOfDay(for: .now)
        let weekDays = NativeNutrientPeriod.recordedDays(nutrition.entries, count: 7, now: last)
        let dayDays = NativeNutrientPeriod.recordedDays(nutrition.entries, count: 1, now: selectedDate)
        let periods = Dictionary(uniqueKeysWithValues: NativeTrackedNutrient.tracked.map { ($0, NativeNutrientPeriod($0, days: weekly ? weekDays : dayDays)) })
        let fractions = Dictionary(uniqueKeysWithValues: NativeTrackedNutrient.tracked.map { nutrient -> (NativeTrackedNutrient, Double) in
            guard let amount = periods[nutrient]?.amount, nutrient.dailyReference > 0 else { return (nutrient, 0) }
            return (nutrient, NSDecimalNumber(decimal: amount / nutrient.dailyReference).doubleValue)
        })
        let warnings: [(NativeTrackedNutrient, String)] = weekHasEnded ? NativeTrackedNutrient.tracked.compactMap { nutrient in
            NativeNutrientPeriod(nutrient, days: weekDays).lowIntakeWarning(for: nutrient).map { (nutrient, $0) }
        } : []
        let low = NativeTrackedNutrient.tracked.filter { periods[$0]?.amount != nil && (fractions[$0] ?? 0) < 0.4 }
        let good = NativeTrackedNutrient.tracked.filter { (fractions[$0] ?? 0) >= 0.7 }.count
        Group {
            if editMode.isEditing {
                List {
                    Section {
                        ForEach(pinned) { Text($0.title) }
                            .onMove { offsets, destination in
                                var updated = pinned
                                updated.move(fromOffsets: offsets, toOffset: destination)
                                favorites = NativeNutrientOrdering.encode(updated)
                            }
                    } header: { Text("In evidenza") } footer: { Text("Trascina per cambiare l’ordine. La stella nel dettaglio aggiunge o toglie un nutriente.") }
                }
                .environment(\.editMode, $editMode)
                .listStyle(.insetGrouped)
            } else {
                ScrollView {
                    VStack(alignment: .leading, spacing: NativeDesign.Space.large) {
                        Picker("Periodo", selection: $weekly) {
                            Text("Oggi").tag(false)
                            Text("Media 7 giorni").tag(true)
                        }
                        .pickerStyle(.segmented)
                        .accessibilityIdentifier("micronutrient-period")
                        if !pinned.isEmpty {
                            NativeCard {
                                HStack {
                                    Text("In evidenza").font(.headline).foregroundStyle(NativeDesign.nutritionTitle)
                                    Spacer()
                                    Text("\(good) su \(NativeTrackedNutrient.tracked.count) a buon punto").font(.footnote).foregroundStyle(NativeDesign.secondary)
                                }
                                .padding(.bottom, NativeDesign.Space.xs) // SPACING-SYSTEM-98
                                LazyVGrid(columns: Array(repeating: GridItem(.flexible(), spacing: NativeDesign.Space.small), count: 3), spacing: NativeDesign.Space.medium) {
                                    ForEach(pinned) { nutrient in ring(nutrient, title: nutrient.title, fraction: fractions[nutrient] ?? 0, percent: periods[nutrient]?.percentage(of: nutrient.dailyReference) ?? 0, large: true) }
                                }
                            }
                        }
                        if !low.isEmpty || !warnings.isEmpty {
                            NativeCard {
                                Label { Text("\(max(low.count, warnings.count)) da tenere d’occhio").font(.subheadline.weight(.semibold)) } icon: {
                                    Image(systemName: "exclamationmark.triangle").foregroundStyle(NativeDesign.nutritionUnder)
                                }
                                if !low.isEmpty {
                                    Text(low.map { Self.shortTitle($0) }.joined(separator: " · ")).font(.footnote).foregroundStyle(NativeDesign.secondary)
                                }
                                ForEach(warnings, id: \.0) { item in
                                    VStack(alignment: .leading, spacing: NativeDesign.Space.xxs) {
                                        Text(item.0.title).font(.footnote.weight(.semibold))
                                        Text("Apporto registrato basso · " + item.1).font(.caption2).foregroundStyle(NativeDesign.financialRed)
                                    }
                                }
                            }
                        }
                        ForEach(Self.groups, id: \.0) { group in
                            NativeCard {
                                HStack(alignment: .firstTextBaseline) {
                                    Text(group.0).font(.headline)
                                    Spacer()
                                    Text("\(group.1.count) nutrienti").font(.footnote).foregroundStyle(NativeDesign.secondary)
                                }
                                .padding(.bottom, NativeDesign.Space.xs) // SPACING-SYSTEM-98
                                LazyVGrid(columns: Array(repeating: GridItem(.flexible(), spacing: NativeDesign.Space.xs), count: 4), spacing: NativeDesign.Space.medium) {
                                    ForEach(group.1) { nutrient in ring(nutrient, title: Self.shortTitle(nutrient), fraction: fractions[nutrient] ?? 0, percent: periods[nutrient]?.percentage(of: nutrient.dailyReference) ?? 0, large: false) }
                                }
                            }
                        }
                        Text("Tocca un anello per vedere da quali alimenti arriva e l’andamento della settimana. Riferimenti per uomini adulti; le medie usano i giorni con dati. Vitamina B1 e ALA usano basi energetiche di 2500 e 2250 kcal.")
                            .font(.footnote).foregroundStyle(NativeDesign.secondary)
                    }
                    .padding(.horizontal, NativeDesign.Space.large)
                    .padding(.vertical, NativeDesign.Space.medium)
                }
                .accessibilityIdentifier("micronutrient-scroll")
            }
        }
        .background(NativeDesign.canvas)
        .navigationTitle("Micronutrienti")
        .navigationBarTitleDisplayMode(.inline)
        .sheet(item: $detail) { nutrient in NativeNutrientDetailSheet(nutrient: nutrient, entries: nutrition.entries, day: selectedDate) }
        .toolbar {
            ToolbarItem(placement: .topBarTrailing) {
                Button(editMode.isEditing ? "Fine" : "Riordina") {
                    withAnimation(reduceMotion ? nil : NativeDesign.Motion.layout) { editMode = editMode.isEditing ? .inactive : .active }
                }.accessibilityIdentifier("micronutrient-reorder")
            }
        }
    }

    static func shortTitle(_ nutrient: NativeTrackedNutrient) -> String {
        if nutrient == .epaDha { return "EPA+DHA" }
        let title = nutrient.title
        return title.hasPrefix("Vitamina ") ? String(title.dropFirst(9)) : title
    }

    private func ring(_ nutrient: NativeTrackedNutrient, title: String, fraction: Double, percent: Int, large: Bool) -> some View {
        let width: CGFloat = large ? 7 : 5
        return Button { detail = nutrient } label: {
            VStack(spacing: NativeDesign.Space.xs) {
                ZStack {
                    Circle().stroke(NativeDesign.nutritionTrack, lineWidth: width)
                    Circle().trim(from: 0, to: max(0, min(fraction, 1)))
                        .stroke(fraction < 0.4 ? NativeDesign.nutritionUnder : NativeDesign.nutritionFill, style: StrokeStyle(lineWidth: width, lineCap: .round))
                        .rotationEffect(.degrees(-90))
                    Text(String(percent) + "%")
                        .font(large ? .subheadline.weight(.bold) : .caption2.weight(.bold)).monospacedDigit()
                        .minimumScaleFactor(0.7)
                }
                .frame(width: large ? 68 : 50, height: large ? 68 : 50)
                Text(title).font(large ? .footnote : .caption2).foregroundStyle(large ? NativeDesign.secondary : Color.primary)
                    .lineLimit(1).minimumScaleFactor(0.7)
            }
            .frame(maxWidth: .infinity, minHeight: NativeDesign.Layout.touchTarget)
            .contentShape(Rectangle())
        }
        .buttonStyle(NativePressStyle())
        .accessibilityElement(children: .ignore)
        .accessibilityAddTraits(.isButton) // .ignore drops the button trait; UI tests and VoiceOver need it
        .accessibilityLabel(nutrient.title)
        .accessibilityValue(String(percent) + " per cento")
        .accessibilityHint("Mostra il dettaglio")
        .accessibilityIdentifier("micronutrient-" + nutrient.rawValue)
    }
}

/// Detail of one nutrient (approved mockup): today against the reference, the week as bars, the foods of the day.
struct NativeNutrientDetailSheet: View {
    @Environment(\.dismiss) private var dismiss
    @AppStorage(NativeNutrientOrdering.storageKey) private var favorites = NativeNutrientOrdering.defaultFavorites
    let nutrient: NativeTrackedNutrient
    let entries: [NativeNutritionEntry]
    let day: Date

    private struct Bar: Identifiable { let id: Date; let value: Double?; let percent: Int? }

    var body: some View {
        let reference = nutrient.dailyReference
        let today = NativeNutrientPeriod(nutrient, days: NativeNutrientPeriod.recordedDays(entries, count: 1, now: day))
        let week = NativeNutrientPeriod(nutrient, days: NativeNutrientPeriod.recordedDays(entries, count: 7, now: day))
        let start = CivilDate.calendar.startOfDay(for: day)
        let bars: [Bar] = (0..<7).reversed().compactMap { offset in
            guard let date = CivilDate.calendar.date(byAdding: .day, value: -offset, to: start) else { return nil }
            let period = NativeNutrientPeriod(nutrient, days: NativeNutrientPeriod.recordedDays(entries, count: 1, now: date))
            return Bar(id: date, value: period.amount.map { NSDecimalNumber(decimal: $0 / reference).doubleValue }, percent: period.percentage(of: reference))
        }
        let rows = NativeNutrientSources.rows(nutrient, entries: entries, on: day)
        let fraction = today.amount.map { NSDecimalNumber(decimal: $0 / reference).doubleValue } ?? 0
        let weekText = week.percentage(of: reference).map { String($0) + "%" } ?? "—"
        let pinned = NativeNutrientOrdering.keys(favorites).contains(nutrient)
        return NavigationStack {
            ScrollView {
                VStack(alignment: .leading, spacing: NativeDesign.Space.large) {
                    todayCard(today: today, week: week, reference: reference, fraction: fraction, weekText: weekText)
                    weekCard(bars: bars, reference: reference)
                    sourcesCard(rows: rows)
                }
                .padding(.horizontal, NativeDesign.Space.large)
                .padding(.vertical, NativeDesign.Space.medium)
            }
            .background(NativeDesign.canvas)
            .navigationTitle(nutrient.title).navigationBarTitleDisplayMode(.inline)
            .toolbar {
                ToolbarItem(placement: .topBarLeading) {
                    Button {
                        var current = NativeNutrientOrdering.keys(favorites)
                        if pinned { current.removeAll { $0 == nutrient } } else { current.append(nutrient) }
                        favorites = NativeNutrientOrdering.encode(current)
                    } label: { Image(systemName: pinned ? "star.fill" : "star") }
                    .accessibilityLabel(pinned ? "Rimuovi \(nutrient.title) dai preferiti" : "Metti \(nutrient.title) in evidenza")
                    .accessibilityIdentifier("micronutrient-star-" + nutrient.rawValue)
                }
                ToolbarItem(placement: .confirmationAction) { NativeSheetConfirm(title: "Fine") { dismiss() } }
            }
        }
        .presentationDetents([.large])
        .loSheet()
    }

    // Split out of body so the compiler type-checks each card on its own.
    @ViewBuilder private func todayCard(today: NativeNutrientPeriod, week: NativeNutrientPeriod, reference: Decimal, fraction: Double, weekText: String) -> some View {
        NativeCard {
            HStack(spacing: NativeDesign.Space.xLarge) {
                ZStack {
                    Circle().stroke(NativeDesign.nutritionTrack, lineWidth: 9)
                    Circle().trim(from: 0, to: max(0, min(fraction, 1)))
                        .stroke(Self.barColor(fraction), style: StrokeStyle(lineWidth: 9, lineCap: .round))
                        .rotationEffect(.degrees(-90))
                    VStack(spacing: NativeDesign.Space.none) {
                        Text(String(today.percentage(of: reference) ?? 0) + "%").font(.title.weight(.bold)).monospacedDigit()
                        Text("oggi").font(.caption2).foregroundStyle(NativeDesign.secondary)
                    }
                }
                .frame(width: 96, height: 96)
                .accessibilityHidden(true)
                VStack(alignment: .leading, spacing: NativeDesign.Space.xs) {
                    HStack(alignment: .firstTextBaseline, spacing: NativeDesign.Space.xxs) {
                        Text(today.amount.map { (today.estimated ? "≈" : "") + Self.format($0) } ?? "—").font(.title.weight(.bold)).monospacedDigit()
                        Text("/ " + Self.format(reference) + " " + nutrient.unit).font(.subheadline).foregroundStyle(NativeDesign.secondary).monospacedDigit()
                    }
                    Text("Media 7 giorni: " + weekText + " · \(week.daysWithValues)/7 giorni con dati")
                        .font(.footnote).foregroundStyle(NativeDesign.secondary)
                }
            }
        }
    }

    @ViewBuilder private func weekCard(bars: [Bar], reference: Decimal) -> some View {
        NativeCard {
            Text("Settimana").font(.headline).foregroundStyle(NativeDesign.nutritionTitle).padding(.bottom, NativeDesign.Space.xs)
            HStack(alignment: .bottom, spacing: NativeDesign.Space.small) {
                ForEach(bars) { bar in
                    VStack(spacing: NativeDesign.Space.xs) {
                        Capsule()
                            .fill(Self.barColor(bar.value))
                            .frame(height: max(4, CGFloat(min(bar.value ?? 0, 1.3)) * 90))
                        Text(bar.id.formatted(.dateTime.weekday(.narrow))).font(.caption2).foregroundStyle(NativeDesign.secondary)
                    }
                    .frame(maxWidth: .infinity)
                    .accessibilityElement(children: .ignore)
                    .accessibilityLabel(bar.id.formatted(.dateTime.weekday(.wide)))
                    .accessibilityValue(bar.percent.map { String($0) + " per cento" } ?? "nessun dato")
                }
            }
            .frame(height: 124, alignment: .bottom)
            Text("Riferimento giornaliero: " + Self.format(reference) + " " + nutrient.unit + ".").font(.caption2).foregroundStyle(NativeDesign.secondary)
        }
    }

    @ViewBuilder private func sourcesCard(rows: [NativeNutrientSources.Row]) -> some View {
        NativeCard {
            Text("Da dove arriva oggi").font(.headline).foregroundStyle(NativeDesign.nutritionTitle).padding(.bottom, NativeDesign.Space.xs)
            if rows.isEmpty { Text("Nessun alimento del giorno contiene questo nutriente.").font(.subheadline).foregroundStyle(NativeDesign.secondary) }
            ForEach(rows) { row in
                HStack(spacing: NativeDesign.Space.medium) {
                    Text(row.name).font(.subheadline).lineLimit(2)
                    Spacer(minLength: NativeDesign.Space.small)
                    ProgressView(value: row.share).tint(NativeDesign.nutritionFill).frame(width: 72).accessibilityHidden(true)
                    Text((row.estimated ? "≈" : "") + Self.format(row.amount) + " " + nutrient.unit).font(.subheadline.weight(.semibold)).monospacedDigit()
                        .frame(minWidth: 64, alignment: .trailing)
                }
                .accessibilityElement(children: .combine)
                .accessibilityIdentifier("nutrient-source-" + row.id.uuidString)
            }
        }
    }

    private static func barColor(_ value: Double?) -> Color {
        guard let value else { return NativeDesign.nutritionTrack }
        return value < 0.4 ? NativeDesign.nutritionUnder : NativeDesign.nutritionFill
    }

    static func format(_ amount: Decimal) -> String {
        amount.formatted(Decimal.FormatStyle().precision(.fractionLength(0...1)))
    }
}
