import SwiftUI
import HealthKit

// NUTRITION-STATS-103 (Nas 7/12, mockup «Nutrizione in tre schede» approved): Salute has three places only:
// Oggi, Obiettivi (sheet) and Statistiche. Statistiche is one row per chosen value (number left, small chart
// right); a row opens its detail like Apple Health: S / M / 6M / A, average, min and max, swipe to the previous
// period, the month as a coloured calendar, and the foods of the chosen day sorted by that value (the old
// Cronologia). Weight keeps a line, TDEE and the forecast. Micronutrienti and «Obiettivi e statistiche» are gone.

/// One value that can be pinned: weight, calories, a macro, fibre or a tracked micronutrient.
struct NativeStatsMetric: Hashable, Identifiable {
    let id: String

    static let weight = NativeStatsMetric(id: "weight")
    static let calories = NativeStatsMetric(id: "calories")
    static let protein = NativeStatsMetric(id: "protein")
    static let carbohydrate = NativeStatsMetric(id: "carbohydrate")
    static let fat = NativeStatsMetric(id: "fat")
    static let fibre = NativeStatsMetric(id: "fibre")

    static let base: [NativeStatsMetric] = [.weight, .calories, .protein, .carbohydrate, .fat, .fibre]
    static var all: [NativeStatsMetric] { base + NativeTrackedNutrient.tracked.map { NativeStatsMetric(id: $0.rawValue) } }

    var nutrient: NativeTrackedNutrient? { NativeTrackedNutrient(rawValue: id) }
    var isWeight: Bool { id == Self.weight.id }
    var isCalories: Bool { id == Self.calories.id }

    var quantityType: HKQuantityTypeIdentifier? {
        switch id {
        case Self.protein.id: HKQuantityTypeIdentifier.dietaryProtein
        case Self.carbohydrate.id: HKQuantityTypeIdentifier.dietaryCarbohydrates
        case Self.fat.id: HKQuantityTypeIdentifier.dietaryFatTotal
        case Self.fibre.id: HKQuantityTypeIdentifier.dietaryFiber
        default: nil
        }
    }

    var title: String {
        switch id {
        case Self.weight.id: "Peso"
        case Self.calories.id: "Calorie"
        case Self.protein.id: "Proteine"
        case Self.carbohydrate.id: "Carboidrati"
        case Self.fat.id: "Grassi"
        case Self.fibre.id: "Fibre"
        default: nutrient?.title ?? id
        }
    }

    var unit: String {
        switch id {
        case Self.weight.id: "kg"
        case Self.calories.id: "kcal"
        case Self.protein.id, Self.carbohydrate.id, Self.fat.id, Self.fibre.id: "g"
        default: nutrient?.unit ?? ""
        }
    }

    /// The colour that names the value (macro colours, weight violet); micronutrients and calories stay neutral
    /// in the title and colour their bars by the goal instead.
    var tint: Color {
        switch id {
        case Self.weight.id: NativeDesign.healthWeight
        case Self.protein.id: NativeDesign.macroProtein
        case Self.carbohydrate.id: NativeDesign.macroCarbohydrate
        case Self.fat.id: NativeDesign.macroFat
        case Self.fibre.id: NativeDesign.macroFibre
        default: NativeDesign.nutritionFill
        }
    }
    var titleColor: Color { isCalories || nutrient != nil ? NativeDesign.secondary : tint }

    @MainActor func goal(_ targets: NativeNutritionGoals.Targets?) -> Double? {
        switch id {
        case Self.weight.id: nil
        case Self.calories.id: targets?.calories
        case Self.protein.id: targets?.protein
        case Self.carbohydrate.id: targets?.carbohydrate
        case Self.fat.id: targets?.fat
        case Self.fibre.id: NativeHub95.shared.fibreGoal ?? NativeHub95.defaultFibre
        default: nutrient.map { NSDecimalNumber(decimal: $0.dailyReference).doubleValue }
        }
    }

    /// Colour of one day's (or one week's) value against the goal: same rules as Oggi.
    func color(_ value: Double?, goal: Double?) -> Color {
        guard let value else { return NativeDesign.nutritionTrack }
        if isWeight { return tint }
        if isCalories { return value == 0 ? NativeDesign.nutritionUnder : NativeCalorieBand.of(value, goal: goal).color }
        if nutrient != nil {
            guard let goal, goal > 0 else { return NativeDesign.nutritionFill }
            return value >= goal * 0.8 ? NativeDesign.nutritionFill : NativeDesign.nutritionUnder
        }
        return NativeCalorieBand.macroColor(value, goal: goal, base: tint,
                                            limit: id == Self.protein.id ? NativeNutritionLimits.protein : NativeNutritionLimits.macro)
    }

    /// Far above the goal: the only case the number itself turns orange.
    func isOver(_ value: Double?, goal: Double?) -> Bool {
        guard let value, let goal, goal > 0, !isWeight else { return false }
        if isCalories { return NativeCalorieBand.of(value, goal: goal) == .over }
        if nutrient != nil { return false }
        return value > goal * (id == Self.protein.id ? NativeNutritionLimits.protein : NativeNutritionLimits.macro)
    }

    func format(_ value: Double?) -> String {
        guard let value else { return "—" }
        let digits: ClosedRange<Int> = isWeight ? 1...1 : value >= 100 ? 0...0 : value >= 10 ? 0...1 : 0...2
        return value.formatted(.number.precision(.fractionLength(digits)))
    }
}

/// Pinned values, in order. One list for Statistiche and for the strip in Oggi (micronutrients only there).
enum NativeStatsPins {
    static let storageKey = "lifeos-stats-metrics"

    static func metrics(_ stored: String, favorites: String) -> [NativeStatsMetric] {
        let raw = stored.isEmpty
            ? (["weight", "calories", "protein", "fibre"] + NativeNutrientOrdering.keys(favorites).map(\.rawValue)).joined(separator: ",")
            : stored
        var seen = Set<String>()
        let valid = Set(NativeStatsMetric.all.map(\.id))
        return raw.split(separator: ",").map(String.init).filter { valid.contains($0) && seen.insert($0).inserted }.map(NativeStatsMetric.init(id:))
    }

    static func encode(_ metrics: [NativeStatsMetric]) -> String { metrics.map(\.id).joined(separator: ",") }
}

enum NativeStatsPeriod: String, CaseIterable, Identifiable {
    case week = "S", month = "M", half = "6M", year = "A"
    var id: String { rawValue }

    /// First and last day of the period, `offset` periods back from the current one (0 = current, -1 = previous).
    func interval(offset: Int, now: Date = .now) -> (start: Date, end: Date) {
        let calendar = NativeHealthWeek.calendar
        let today = calendar.startOfDay(for: now)
        let start: Date
        let end: Date
        switch self {
        case .week:
            let monday = NativeHealthWeek.days(containing: today).first ?? today
            start = calendar.date(byAdding: .day, value: offset * 7, to: monday) ?? monday
            end = calendar.date(byAdding: .day, value: 6, to: start) ?? start
        case .month:
            let first = calendar.dateInterval(of: .month, for: today)?.start ?? today
            start = calendar.date(byAdding: .month, value: offset, to: first) ?? first
            end = calendar.date(byAdding: .day, value: -1, to: calendar.date(byAdding: .month, value: 1, to: start) ?? start) ?? start
        case .half:
            let first = calendar.dateInterval(of: .month, for: today)?.start ?? today
            start = calendar.date(byAdding: .month, value: offset * 6 - 5, to: first) ?? first
            end = calendar.date(byAdding: .day, value: -1, to: calendar.date(byAdding: .month, value: 6, to: start) ?? start) ?? start
        case .year:
            let first = calendar.dateInterval(of: .year, for: today)?.start ?? today
            start = calendar.date(byAdding: .year, value: offset, to: first) ?? first
            end = calendar.date(byAdding: .day, value: -1, to: calendar.date(byAdding: .year, value: 1, to: start) ?? start) ?? start
        }
        return (start, end)
    }

    /// How many periods back the one containing `day` is (0 = current), so a detail opened on a past day shows it.
    func offset(containing day: Date, now: Date = .now, allowFuture: Bool = false) -> Int {
        let calendar = NativeHealthWeek.calendar
        let current = interval(offset: 0, now: now).start
        let target = interval(offset: 0, now: day).start
        let count: Int
        switch self {
        case .week: count = (calendar.dateComponents([.day], from: current, to: target).day ?? 0) / 7
        case .month: count = calendar.dateComponents([.month], from: current, to: target).month ?? 0
        case .half: count = (calendar.dateComponents([.month], from: current, to: target).month ?? 0) / 6
        case .year: count = calendar.dateComponents([.year], from: current, to: target).year ?? 0
        }
        return allowFuture ? count : min(count, 0)
    }

    /// Daily points for S and M, weekly averages for 6M and A.
    var weekly: Bool { self == .half || self == .year }
}

/// Production intake comes from the same recorded diary period as the web; weight stays HealthKit-only.
@MainActor struct NativeStatsData {
    let health: NativeHealthStore
    let entries: [NativeNutritionEntry]
    private let byDay: [Date: [NativeNutritionEntry]]
    private let canonical: NativeNutritionPeriodSnapshot?
    let useCanonical: Bool

    init(health: NativeHealthStore, entries: [NativeNutritionEntry], canonical: NativeNutritionPeriodSnapshot? = nil, useCanonical: Bool = false) {
        self.health = health
        self.entries = entries
        self.canonical = canonical; self.useCanonical = useCanonical
        let calendar = NativeHealthWeek.calendar
        byDay = Dictionary(grouping: entries.filter { $0.confirmed && $0.deletionPending != true }) { calendar.startOfDay(for: $0.date) }
    }

    func foods(on day: Date) -> [NativeNutritionEntry] { byDay[NativeHealthWeek.calendar.startOfDay(for: day)] ?? [] }

    func value(_ metric: NativeStatsMetric, on day: Date) -> Double? {
        if metric.isWeight { return health.days.first { NativeHealthWeek.calendar.isDate($0.date, inSameDayAs: day) }?.weight }
        if useCanonical { return canonical?.value(metric, day: day) }
        if metric.isCalories { return health.calories(on: day).flatMap { $0 > 0 ? $0 : nil } }
        if let type = metric.quantityType { return health.nutrients(on: day)[type].flatMap { $0 > 0 ? $0 : nil } }
        guard let nutrient = metric.nutrient else { return nil }
        let values = foods(on: day).compactMap { nutrient.value(in: $0)?.amount }
        guard !values.isEmpty else { return nil }
        return NSDecimalNumber(decimal: values.reduce(Decimal.zero, +)).doubleValue
    }

    func goal(_ metric: NativeStatsMetric) -> Double? {
        useCanonical ? canonical?.goal(metric) : metric.goal(health.goalTargets)
    }

    /// The share of one food in a day's value (nil when the food does not carry it).
    func value(_ metric: NativeStatsMetric, in entry: NativeNutritionEntry) -> Double? {
        let decimal: Decimal?
        switch metric.id {
        case NativeStatsMetric.calories.id: decimal = entry.calories
        case NativeStatsMetric.protein.id: decimal = entry.protein
        case NativeStatsMetric.carbohydrate.id: decimal = entry.carbohydrate
        case NativeStatsMetric.fat.id: decimal = entry.fat
        case NativeStatsMetric.fibre.id: decimal = entry.fibre
        default: decimal = metric.nutrient.flatMap { $0.value(in: entry)?.amount }
        }
        return decimal.map { NSDecimalNumber(decimal: $0).doubleValue }
    }

    struct Point: Identifiable { let id: Date; let value: Double? }

    /// Days of the period (future diary entries included), or week averages for 6M and A.
    func points(_ metric: NativeStatsMetric, _ period: NativeStatsPeriod, start: Date, end: Date) -> [Point] {
        let calendar = NativeHealthWeek.calendar
        let today = calendar.startOfDay(for: .now)
        var days: [Date] = []
        var day = start
        while day <= end { days.append(day); day = calendar.date(byAdding: .day, value: 1, to: day) ?? end.addingTimeInterval(86_400) }
        let daily = days.map { Point(id: $0, value: metric.isWeight && $0 > today ? nil : value(metric, on: $0)) }
        guard period.weekly else { return daily }
        let weeks = Dictionary(grouping: daily) { NativeHealthWeek.days(containing: $0.id).first ?? $0.id }
        return weeks.keys.sorted().map { monday in
            Point(id: monday, value: NativeHealthMath.mean((weeks[monday] ?? []).compactMap(\.value)))
        }
    }

    struct Summary { let average: Double?; let low: Double?; let high: Double?; let recorded: Int }

    func summary(_ metric: NativeStatsMetric, start: Date, end: Date) -> Summary {
        let values = points(metric, .month, start: start, end: end).compactMap(\.value)
        return Summary(average: NativeHealthMath.mean(values), low: values.min(), high: values.max(), recorded: values.count)
    }

    struct Share: Identifiable { let entry: NativeNutritionEntry; let value: Double; var id: UUID { entry.id } }

    /// Foods of a day that carry this value, largest share first.
    func shares(_ metric: NativeStatsMetric, on day: Date) -> [Share] {
        foods(on: day).map { Share(entry: $0, value: value(metric, in: $0) ?? 0) }.filter { $0.value > 0 }.sorted { $0.value > $1.value }
    }
}

/// Statistiche: one row per pinned value, the number on the left, its small chart on the right.
struct NativeNutritionStatsScreen: View {
    @EnvironmentObject private var store: NativeStore
    @StateObject private var canonical = NativeNutritionPeriodReader()
    @ObservedObject var health: NativeHealthStore
    @ObservedObject private var nutrition = NativeNutritionUIFixture.current
    @AppStorage(NativeStatsPins.storageKey) private var stored = ""
    @AppStorage(NativeNutrientOrdering.storageKey) private var favorites = NativeNutrientOrdering.defaultFavorites
    @State private var period: NativeStatsPeriod = .week
    @State private var opened: NativeStatsMetric?
    @State private var choosing = false

    var body: some View {
        let range = period.interval(offset: 0)
        let request = NativeNutritionPeriodReader.Request(store: store, start: range.start, end: range.end, entries: nutrition.entries)
        let data = NativeStatsData(health: health, entries: nutrition.entries, canonical: canonical.snapshot(for: request), useCanonical: request.enabled)
        let metrics = NativeStatsPins.metrics(stored, favorites: favorites)
        ScrollView {
            VStack(alignment: .leading, spacing: NativeDesign.Space.small) {
                LOSegmented(options: NativeStatsPeriod.allCases.map { (title: $0.rawValue, id: $0.id) },
                            selection: Binding(get: { period.rawValue }, set: { period = NativeStatsPeriod(rawValue: $0) ?? .week }),
                            identifierPrefix: "stats-period-")
                if canonical.unavailable(request) {
                    Text("Dati del diario non disponibili. Scorri verso il basso per aggiornare.").font(.footnote).foregroundStyle(NativeDesign.secondary)
                }
                ForEach(metrics) { metric in
                    NativeStatsRow(metric: metric, data: data, period: period, start: range.start, end: range.end,
                                   goal: data.goal(metric)) { opened = metric }
                }
                Button { choosing = true } label: {
                    Label("Aggiungi un valore", systemImage: "plus")
                        .font(.subheadline).foregroundStyle(NativeDesign.secondary)
                        .frame(maxWidth: .infinity, minHeight: NativeDesign.Layout.touchTarget)
                        .loMetricCard()
                }
                .buttonStyle(NativePressStyle())
                .accessibilityIdentifier("stats-add-metric")
            }
            .padding(.horizontal, NativeDesign.Layout.screenInset)
            .padding(.vertical, NativeDesign.Space.medium)
        }
        .background(NativeDesign.healthCanvas)
        // Same identifier as the Salute page: a pushed screen replaces it, so UI tests keep one scroll.
        .accessibilityIdentifier("health-detail-scroll")
        .task(id: request) { await canonical.load(request, store: store) }
        .refreshable { await canonical.load(request, store: store) }
        .navigationTitle("Statistiche")
        .navigationBarTitleDisplayMode(.inline)
        .toolbar(.visible, for: .navigationBar)
        .toolbar {
            ToolbarItem(placement: .primaryAction) {
                Button("Modifica") { choosing = true }.accessibilityIdentifier("stats-edit-metrics")
            }
        }
        .navigationDestination(item: $opened) { metric in
            NativeStatsDetailScreen(health: health, metric: metric, initialPeriod: period)
        }
        .sheet(isPresented: $choosing) {
            NativeStatsMetricPicker(stored: $stored, favorites: favorites)
        }
    }
}

/// One row of Statistiche: title, the period's value and a caption on the left; the small chart on the right.
struct NativeStatsRow: View {
    let metric: NativeStatsMetric
    let data: NativeStatsData
    let period: NativeStatsPeriod
    let start: Date
    let end: Date
    let goal: Double?
    let action: () -> Void

    var body: some View {
        let points = data.points(metric, period, start: start, end: end)
        let summary = data.summary(metric, start: start, end: end)
        let latest: Double? = points.last { $0.value != nil }?.value
        let shown: Double? = metric.isWeight ? (latest ?? summary.average) : summary.average
        let spoken: String = metric.title + ", " + metric.format(shown) + " " + metric.unit
        Button(action: action) {
            HStack(spacing: NativeDesign.Space.medium) {
                VStack(alignment: .leading, spacing: NativeDesign.Space.none) {
                    Text(metric.title).font(.footnote.weight(.semibold)).foregroundStyle(metric.titleColor)
                    HStack(alignment: .firstTextBaseline, spacing: NativeDesign.Space.xs) {
                        Text(metric.format(shown)).font(LOReadingStyle.metric.weight(.bold)).monospacedDigit()
                            .foregroundStyle(metric.isOver(shown, goal: goal) ? NativeDesign.overGoal : Color.primary)
                        Text(metric.unit).font(.footnote).foregroundStyle(NativeDesign.secondary)
                    }
                    .lineLimit(1).minimumScaleFactor(0.7)
                    if let goal, !metric.isWeight {
                        Text("obiettivo " + metric.format(goal)).font(LOReadingStyle.detail).foregroundStyle(NativeDesign.secondary).lineLimit(1)
                    }
                }
                .frame(width: NativeDesign.Layout.statsValueColumn, alignment: .leading)
                NativeStatsSpark(metric: metric, points: points, goal: goal)
                    .frame(maxWidth: .infinity)
                    .frame(height: NativeDesign.Layout.statsSparkHeight)
                NativeDisclosureIndicator()
            }
            .padding(.horizontal, NativeDesign.Space.large)
            .padding(.vertical, NativeDesign.Space.medium)
            .frame(maxWidth: .infinity, alignment: .leading)
            .loMetricCard()
            .contentShape(Rectangle())
        }
        .buttonStyle(NativePressStyle())
        .accessibilityElement(children: .ignore)
        .accessibilityLabel(spoken)
        .accessibilityAddTraits(.isButton) // children: .ignore drops the button trait
        .accessibilityIdentifier("health-summary-" + metric.id)
    }
}

/// Small chart of a row: bars coloured by the goal, or a line for weight.
struct NativeStatsSpark: View {
    let metric: NativeStatsMetric
    let points: [NativeStatsData.Point]
    let goal: Double?

    var body: some View {
        if metric.isWeight {
            NativeStatsLine(values: points.map(\.value), color: metric.tint)
        } else {
            NativeStatsBars(metric: metric, points: points, goal: goal, selected: nil, onSelect: nil)
                .allowsHitTesting(false) // the whole row is the button: the small bars must not take the tap
        }
    }
}

/// Bars with the goal as a dashed line. Tapping a bar selects its day when `onSelect` is set.
struct NativeStatsBars: View {
    let metric: NativeStatsMetric
    let points: [NativeStatsData.Point]
    let goal: Double?
    let selected: Date?
    let onSelect: ((Date) -> Void)?
    /// 6M and A: each bar is a week (its average).
    var weekly = false
    /// Only the detail chart takes the finger; the small charts of the overview stay plain (they open the detail).
    var scrubs = false
    /// CHART-SCRUB-107 (Nas 13/12, «come Apple Salute»): hold and drag over the bars; the bar under the finger goes to
    /// `onScrub`, which shows its day (or week) and value in place of the average above the chart, as Apple Health does.
    var onScrub: ((NativeStatsData.Point?) -> Void)? = nil
    @State private var scrub: Int?

    var body: some View {
        GeometryReader { proxy in
            let top: Double = max(points.compactMap(\.value).max() ?? 0, (goal ?? 0) * 1.25, 1)
            let gap: CGFloat = points.count > 14 ? NativeDesign.Space.xxs : NativeDesign.Space.xs
            let slot: CGFloat = proxy.size.width / CGFloat(max(points.count, 1))
            let index: (CGFloat) -> Int = { x in min(max(Int(x / max(slot, 1)), 0), max(points.count - 1, 0)) }
            ZStack(alignment: .bottom) {
                if let goal, goal > 0 {
                    Path { path in
                        let y: CGFloat = proxy.size.height * CGFloat(1 - goal / top)
                        path.move(to: CGPoint(x: 0, y: y)); path.addLine(to: CGPoint(x: proxy.size.width, y: y))
                    }
                    .stroke(NativeDesign.secondary, style: StrokeStyle(lineWidth: 1, dash: [3, 3]))
                }
                HStack(alignment: .bottom, spacing: gap) {
                    ForEach(Array(points.enumerated()), id: \.element.id) { number, point in
                        let height: CGFloat = point.value.map { max(proxy.size.height * CGFloat($0 / top), NativeDesign.Space.xxs) } ?? NativeDesign.Space.xxs
                        let picked: Bool = scrub.map { $0 == number } ?? (selected.map { NativeHealthWeek.calendar.isDate($0, inSameDayAs: point.id) } ?? false)
                        RoundedRectangle(cornerRadius: NativeDesign.Space.xxs, style: .continuous)
                            .fill(metric.color(point.value, goal: goal))
                            .opacity(scrub == nil || picked ? 1 : 0.45)
                            .frame(height: height)
                            .frame(maxWidth: .infinity)
                            .overlay {
                                if picked && scrub == nil {
                                    RoundedRectangle(cornerRadius: NativeDesign.Space.xxs, style: .continuous).stroke(Color.primary, lineWidth: 2)
                                }
                            }
                    }
                }
                .frame(maxHeight: .infinity, alignment: .bottom)
                if let scrub, points.indices.contains(scrub) {
                    Rectangle().fill(NativeDesign.secondary).frame(width: 1).frame(maxHeight: .infinity)
                        .position(x: (CGFloat(scrub) + 0.5) * slot, y: proxy.size.height / 2)
                }
                if scrubs {
                    NativeHealthChartInteraction(onSelect: { x in
                        let number = index(x)
                        guard points.indices.contains(number) else { return }
                        if scrub != nil { if scrub != number { scrub = number } }
                        else if !weekly { onSelect?(points[number].id) }
                    }, onScrubbing: { active in
                        // -1: held, bar not known yet (the position arrives right after).
                        if active { scrub = scrub ?? -1 } else { scrub = nil }
                    })
                }
            }
        }
        .sensoryFeedback(.selection, trigger: scrub)
        .onChange(of: scrub) { _, number in onScrub?(number.flatMap { points.indices.contains($0) ? points[$0] : nil }) }
        #if DEBUG
        .onAppear {
            guard scrubs, ProcessInfo.processInfo.arguments.contains("--chart-scrub-demo") else { return }
            scrub = points.lastIndex { $0.value != nil }.map { max($0 - 1, 0) } ?? points.count / 2
        }
        #endif
        .accessibilityHidden(onSelect == nil)
        .zIndex(scrub == nil ? 0 : 1)
    }

}

/// A line through the known values (missing days are skipped), with the last point marked.
struct NativeStatsLine: View {
    let values: [Double?]
    let color: Color

    var body: some View {
        GeometryReader { proxy in
            let known: [(Int, Double)] = values.enumerated().compactMap { item -> (Int, Double)? in item.element.map { (item.offset, $0) } }
            let low: Double = (known.map { $0.1 }.min() ?? 0) - 0.3
            let high: Double = (known.map { $0.1 }.max() ?? 1) + 0.3
            let span: Double = max(high - low, 0.1)
            let step: CGFloat = proxy.size.width / CGFloat(max(values.count - 1, 1))
            let place: ((Int, Double)) -> CGPoint = { item in
                CGPoint(x: CGFloat(item.0) * step, y: proxy.size.height * CGFloat(1 - (item.1 - low) / span))
            }
            ZStack {
                Path { path in
                    for (number, item) in known.enumerated() {
                        if number == 0 { path.move(to: place(item)) } else { path.addLine(to: place(item)) }
                    }
                }
                .stroke(color, style: StrokeStyle(lineWidth: 2, lineCap: .round, lineJoin: .round))
                if let last = known.last {
                    Circle().fill(color).frame(width: NativeDesign.Space.small, height: NativeDesign.Space.small).position(place(last))
                }
            }
        }
        .accessibilityHidden(true)
    }
}

/// «Valori»: search any value and pin it to Statistiche (and to the strip in Oggi for micronutrients).
struct NativeStatsMetricPicker: View {
    @Binding var stored: String
    let favorites: String
    @Environment(\.dismiss) private var dismiss
    @State private var query = ""

    var body: some View {
        let pinned = NativeStatsPins.metrics(stored, favorites: favorites)
        let found = NativeStatsMetric.all.filter { query.isEmpty || $0.title.localizedCaseInsensitiveContains(query) }
        let ordered = pinned.filter { found.contains($0) } + found.filter { !pinned.contains($0) }
        NavigationStack {
            List {
                ForEach(ordered) { metric in
                    let isPinned = pinned.contains(metric)
                    Button { toggle(metric, pinned: pinned) } label: {
                        HStack(spacing: NativeDesign.Space.medium) {
                            Circle().fill(metric.isCalories || metric.nutrient != nil ? NativeDesign.nutritionTrack : metric.tint)
                                .frame(width: NativeDesign.Space.small, height: NativeDesign.Space.small)
                            Text(metric.title).foregroundStyle(.primary)
                            Spacer(minLength: NativeDesign.Space.small)
                            Image(systemName: isPinned ? "pin.fill" : "pin")
                                .foregroundStyle(isPinned ? Color.primary : NativeDesign.secondary)
                        }
                        .frame(minHeight: NativeDesign.Layout.rowHeight)
                        .contentShape(Rectangle())
                    }
                    .buttonStyle(NativePressStyle())
                    .accessibilityAddTraits(isPinned ? .isSelected : [])
                    .accessibilityIdentifier("stats-pick-" + metric.id)
                }
                .onMove { from, to in
                    guard query.isEmpty else { return }
                    var list = pinned
                    let moving = from.filter { $0 < list.count }
                    guard !moving.isEmpty else { return }
                    list.move(fromOffsets: IndexSet(moving), toOffset: min(to, list.count))
                    stored = NativeStatsPins.encode(list)
                }
                .listRowBackground(NativeDesign.surface)
            }
            .modifier(NativeListAppearance())
            .searchable(text: $query, prompt: "Cerca un valore")
            .navigationTitle("Valori")
            .navigationBarTitleDisplayMode(.inline)
            .toolbar {
                ToolbarItem(placement: .confirmationAction) { Button("Fine") { dismiss() }.accessibilityIdentifier("stats-pick-done") }
            }
            .loSheet()
        }
        .presentationDetents([.large])
    }

    private func toggle(_ metric: NativeStatsMetric, pinned: [NativeStatsMetric]) {
        var list = pinned
        if let index = list.firstIndex(of: metric) { list.remove(at: index) } else { list.append(metric) }
        stored = NativeStatsPins.encode(list)
    }
}

/// Detail of one value, Apple Health style: S / M / 6M / A, average, min and max, swipe to the previous period;
/// M is a calendar coloured by the goal; tapping a day lists its foods sorted by that value.
struct NativeStatsDetailScreen: View {
    @EnvironmentObject private var store: NativeStore
    @StateObject private var canonical = NativeNutritionPeriodReader()
    @ObservedObject var health: NativeHealthStore
    @ObservedObject private var nutrition = NativeNutritionUIFixture.current
    @Environment(\.nativeReduceMotion) private var reduceMotion
    let metric: NativeStatsMetric
    @State private var period: NativeStatsPeriod
    @State private var offset = 0
    @State private var selectedDay: Date?
    /// CHART-SCRUB-107: the bar under the finger, shown in the header while it is held.
    @State private var scrubbed: NativeStatsData.Point?
    @State private var openedTDEE = false
    @State private var openedSimulation = false

    init(health: NativeHealthStore, metric: NativeStatsMetric, initialPeriod: NativeStatsPeriod = .week, day: Date? = nil) {
        _health = ObservedObject(wrappedValue: health)
        self.metric = metric
        _period = State(initialValue: initialPeriod)
        _offset = State(initialValue: day.map { initialPeriod.offset(containing: $0, allowFuture: !metric.isWeight) } ?? 0)
        _selectedDay = State(initialValue: day)
    }

    var body: some View {
        let range = period.interval(offset: offset)
        let request = NativeNutritionPeriodReader.Request(store: store, start: range.start, end: range.end, entries: nutrition.entries, enabled: !metric.isWeight)
        let data = NativeStatsData(health: health, entries: nutrition.entries, canonical: canonical.snapshot(for: request), useCanonical: request.enabled)
        let goal = data.goal(metric)
        let points = data.points(metric, period, start: range.start, end: range.end)
        let summary = data.summary(metric, start: range.start, end: range.end)
        let day = selectedDay ?? defaultDay(points)
        ScrollView {
            VStack(alignment: .leading, spacing: NativeDesign.Space.medium) {
                NativeCard {
                    LOSegmented(options: NativeStatsPeriod.allCases.map { (title: $0.rawValue, id: $0.id) },
                                selection: Binding(get: { period.rawValue }, set: { period = NativeStatsPeriod(rawValue: $0) ?? .week; offset = 0; selectedDay = nil }),
                                identifierPrefix: "stats-detail-period-")
                    if canonical.unavailable(request) {
                        Text("Dati del diario non disponibili. Scorri verso il basso per aggiornare.").font(.footnote).foregroundStyle(NativeDesign.secondary)
                    }
                    header(summary, range: range, goal: goal)
                    chart(points, goal: goal, day: day)
                        .frame(height: period == .month && !metric.isWeight ? nil : NativeDesign.Layout.statsChartHeight)
                        .contentShape(Rectangle())
                        .gesture(DragGesture(minimumDistance: 30).onEnded { value in
                            guard abs(value.translation.width) > abs(value.translation.height) * 1.3 else { return }
                            move(value.translation.width > 0 ? -1 : 1)
                        })
                        .accessibilityElement(children: .contain)
                        .accessibilityIdentifier(metric.isWeight ? "health-weight-chart" : "stats-detail-chart")
                        .accessibilityAction(named: Text("Periodo precedente")) { move(-1) }
                        .accessibilityAction(named: Text("Periodo successivo")) { move(1) }
                }
                if metric.isWeight {
                    weightExtras
                } else if let day {
                    foods(data, day: day)
                }
            }
            .padding(.horizontal, NativeDesign.Layout.screenInset)
            .padding(.vertical, NativeDesign.Space.medium)
        }
        .background(NativeDesign.healthCanvas)
        .accessibilityIdentifier("health-detail-scroll")
        .task(id: request) { await canonical.load(request, store: store) }
        .refreshable { await canonical.load(request, store: store) }
        .navigationTitle(metric.title)
        .navigationBarTitleDisplayMode(.inline)
        .toolbar(.visible, for: .navigationBar)
        .navigationDestination(isPresented: $openedTDEE) { NativeTDEEScreen(health: health) }
        .navigationDestination(isPresented: $openedSimulation) { NativeWeightSimulationScreen(health: health) }
    }

    private func move(_ step: Int) {
        let next = offset + step
        guard !metric.isWeight || next <= 0 else { return }
        withAnimation(reduceMotion ? nil : .easeInOut(duration: NativeDesign.Motion.selectionDuration)) {
            offset = next
            selectedDay = nil
        }
    }

    /// The selected day defaults to today in the current period, otherwise the last day with a value.
    private func defaultDay(_ points: [NativeStatsData.Point]) -> Date? {
        guard !period.weekly else { return nil }
        let today = NativeHealthWeek.calendar.startOfDay(for: .now)
        if offset == 0, points.contains(where: { $0.id == today }) { return today }
        return points.last { $0.value != nil }?.id
    }

    private func rangeText(_ range: (start: Date, end: Date)) -> String {
        let style = Date.FormatStyle.dateTime.day().month(.abbreviated)
        switch period {
        case .month: return range.start.formatted(.dateTime.month(.wide).year())
        case .year: return range.start.formatted(.dateTime.year())
        default: return range.start.formatted(style) + " – " + range.end.formatted(style)
        }
    }

    private func rangeLine(_ summary: NativeStatsData.Summary, range: (start: Date, end: Date)) -> String {
        let low: String = "Min " + metric.format(summary.low)
        let high: String = "Max " + metric.format(summary.high)
        return [low, high, rangeText(range)].joined(separator: " · ")
    }

    /// «Ven 11 dic» for a day, «Settimana dal 7 dic» for a week of 6M and A.
    private func scrubTitle(_ point: NativeStatsData.Point) -> String {
        if period.weekly { return "Settimana dal " + point.id.formatted(.dateTime.day().month(.abbreviated)) }
        let text = point.id.formatted(.dateTime.weekday(.abbreviated).day().month(.abbreviated))
        return text.prefix(1).uppercased() + text.dropFirst()
    }

    @ViewBuilder private func header(_ summary: NativeStatsData.Summary, range: (start: Date, end: Date), goal: Double?) -> some View {
        VStack(alignment: .leading, spacing: NativeDesign.Space.none) {
            Text(scrubbed.map(scrubTitle) ?? (metric.isWeight ? "Media" : "Media al giorno")).font(.footnote).foregroundStyle(NativeDesign.secondary)
                .accessibilityIdentifier(scrubbed == nil ? "stats-detail-average-title" : "stats-scrub-day")
            HStack(alignment: .firstTextBaseline, spacing: NativeDesign.Space.xs) {
                Text(metric.format(scrubbed.map { $0.value } ?? summary.average)).font(LOReadingStyle.total.weight(.bold)).monospacedDigit()
                    .accessibilityIdentifier("stats-detail-average")
                Text(metric.unit).font(.subheadline).foregroundStyle(NativeDesign.secondary)
                if let goal, !metric.isWeight {
                    Text("· obiettivo " + metric.format(goal)).font(.subheadline).foregroundStyle(NativeDesign.secondary).lineLimit(1)
                }
            }
            .lineLimit(1).minimumScaleFactor(0.7)
            Text(rangeLine(summary, range: range))
                .font(.footnote).foregroundStyle(NativeDesign.secondary).monospacedDigit()
                .accessibilityIdentifier("stats-detail-range")
        }
    }

    @ViewBuilder private func chart(_ points: [NativeStatsData.Point], goal: Double?, day: Date?) -> some View {
        if metric.isWeight {
            NativeStatsLine(values: points.map(\.value), color: metric.tint)
        } else if period == .month {
            NativeStatsMonth(metric: metric, points: points, goal: goal, selected: day) { selectedDay = $0 }
        } else {
            VStack(spacing: NativeDesign.Space.xs) {
                NativeStatsBars(metric: metric, points: points, goal: goal, selected: period.weekly ? nil : day,
                                onSelect: period.weekly ? nil : { selectedDay = $0 }, weekly: period.weekly, scrubs: true,
                                onScrub: { scrubbed = $0 })
                if period == .week {
                    HStack(spacing: NativeDesign.Space.xs) {
                        ForEach(points) { point in
                            Text(point.id.formatted(.dateTime.weekday(.narrow))).font(.caption2).foregroundStyle(NativeDesign.secondary)
                                .frame(maxWidth: .infinity)
                        }
                    }
                }
            }
        }
    }

    /// Foods of the chosen day, sorted by their share of this value: what the Cronologia showed.
    @ViewBuilder private func foods(_ data: NativeStatsData, day: Date) -> some View {
        let rows = data.shares(metric, on: day)
        let top = rows.first?.value ?? 1
        let total = data.value(metric, on: day)
        let dayName: String = day.formatted(.dateTime.weekday(.abbreviated).day().month(.abbreviated))
        let dayTitle: String = dayName + " · " + metric.format(total) + " " + metric.unit
        VStack(alignment: .leading, spacing: NativeDesign.Space.small) {
            LOSectionLabel(title: dayTitle)
                .accessibilityIdentifier("stats-detail-day")
            if data.useCanonical {
                Text("Dettaglio alimenti sincronizzati sul dispositivo").font(.footnote).foregroundStyle(NativeDesign.secondary)
            }
            LOListCard {
                if rows.isEmpty {
                    LOListRow(isLast: true) {
                        Text("Nessun alimento registrato").font(.subheadline).foregroundStyle(NativeDesign.secondary)
                    }
                }
                ForEach(rows) { row in
                    LOListRow(isLast: row.id == rows.last?.id) {
                        VStack(alignment: .leading, spacing: NativeDesign.Space.xxs) {
                            HStack(alignment: .firstTextBaseline, spacing: NativeDesign.Space.xs) {
                                Text(row.entry.foodName ?? "Alimento").font(.subheadline).lineLimit(1)
                                if let quantity = row.entry.quantityDescription {
                                    Text(quantity).font(LOReadingStyle.detail).foregroundStyle(NativeDesign.secondary).lineLimit(1)
                                }
                            }
                            GeometryReader { proxy in
                                Capsule().fill(metric.isCalories || metric.nutrient != nil ? NativeDesign.nutritionFill : metric.tint)
                                    .frame(width: proxy.size.width * CGFloat(row.value / max(top, 0.001)))
                            }
                            .frame(height: NativeDesign.Space.xs)
                        }
                        Spacer(minLength: NativeDesign.Space.small)
                        Text(metric.format(row.value)).font(.subheadline.weight(.semibold)).monospacedDigit()
                    }
                    .accessibilityElement(children: .combine)
                }
            }
        }
    }

    /// Weight: estimated TDEE and the forecast from the existing simulation, each opening its screen.
    private var weightExtras: some View {
        let tdee = health.estimate.map { $0.tdee.formatted(.number.precision(.fractionLength(0))) } ?? "—"
        let forecast = health.estimate.flatMap { estimate in
            NativeHealthMath.forecast(estimate, intake: health.goalTargets?.calories ?? estimate.averageIntake, weeks: 8).last
        }
        let expected = forecast.map { $0.value.formatted(.number.precision(.fractionLength(1))) } ?? "—"
        return HStack(spacing: NativeDesign.Space.small) {
            LOStatCard(title: "TDEE", value: tdee, unit: "kcal", caption: health.estimate.map { "ultimi \($0.days) giorni" },
                       color: NativeDesign.nutritionTitle, identifier: "health-summary-tdee", action: { openedTDEE = true })
            LOStatCard(title: "Previsione", value: expected, unit: "kg",
                       caption: forecast.map { $0.date.formatted(.dateTime.day().month(.abbreviated)) },
                       color: NativeDesign.healthWeight, identifier: "health-summary-simulation", action: { openedSimulation = true })
        }
    }
}

/// Month as a calendar: each day coloured by its value against the goal, the value under the date.
struct NativeStatsMonth: View {
    let metric: NativeStatsMetric
    let points: [NativeStatsData.Point]
    let goal: Double?
    let selected: Date?
    let onSelect: (Date) -> Void

    var body: some View {
        let calendar = NativeHealthWeek.calendar
        let lead: Int = points.first.map { (calendar.component(.weekday, from: $0.id) + 5) % 7 } ?? 0
        let columns = Array(repeating: GridItem(.flexible(), spacing: NativeDesign.Space.xxs), count: 7)
        let today = calendar.startOfDay(for: .now)
        LazyVGrid(columns: columns, spacing: NativeDesign.Space.xxs) {
            ForEach(0..<lead, id: \.self) { _ in Color.clear.frame(height: NativeDesign.Layout.statsDayCell) }
            ForEach(points) { point in
                let isSelected: Bool = selected.map { calendar.isDate($0, inSameDayAs: point.id) } ?? false
                let fill: Color = point.value == nil ? NativeDesign.nutritionTrack.opacity(0.35) : metric.color(point.value, goal: goal).opacity(0.85)
                let spoken: String = point.id.formatted(date: .complete, time: .omitted) + ", " + metric.format(point.value) + " " + metric.unit
                Button { onSelect(point.id) } label: {
                    VStack(spacing: NativeDesign.Space.none) {
                        Text(point.id.formatted(.dateTime.day())).font(LOReadingStyle.detail.weight(.semibold))
                        Text(point.value.map { metric.format($0) } ?? " ").font(.caption2).lineLimit(1).minimumScaleFactor(0.6)
                    }
                    .foregroundStyle(point.value == nil ? NativeDesign.secondary : Color.primary)
                    .frame(maxWidth: .infinity, minHeight: NativeDesign.Layout.statsDayCell)
                    .loChartCell(fill)
                    .overlay {
                        if isSelected { RoundedRectangle(cornerRadius: NativeDesign.Space.small, style: .continuous).stroke(Color.primary, lineWidth: 2) }
                    }
                }
                .buttonStyle(NativePressStyle())
                .disabled(metric.isWeight && point.id > today)
                .accessibilityLabel(spoken)
                .accessibilityAddTraits(isSelected ? .isSelected : [])
            }
        }
    }
}
