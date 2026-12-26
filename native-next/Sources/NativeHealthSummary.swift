import SwiftUI
import HealthKit

enum NativeHealthWeek {
    static var calendar: Calendar {
        var calendar = CivilDate.calendar
        calendar.firstWeekday = 2
        return calendar
    }

    static func days(containing date: Date) -> [Date] {
        let calendar = calendar
        guard let start = calendar.dateInterval(of: .weekOfYear, for: date)?.start else { return [] }
        return (0..<7).compactMap { calendar.date(byAdding: .day, value: $0, to: start) }
    }

    /// IPA-102 (Nas 7/12): back goes to the LAST day (Sunday) of the previous week, so on Monday one tap shows yesterday
    /// (to copy it); forward goes to Monday, including future weeks.
    static func moving(_ date: Date, weeks: Int) -> Date? {
        let calendar = calendar
        guard weeks != 0, let shifted = calendar.date(byAdding: .day, value: weeks * 7, to: date) else { return nil }
        let week = days(containing: shifted)
        return weeks < 0 ? week.last : week.first
    }
}

enum NativeHealthMetric: String, CaseIterable, Identifiable {
    case tdee, simulation, weight, calories, weeklyCalories, weeklyProtein
    var id: String { rawValue }
    var title: String {
        switch self { case .tdee: return "TDEE"; case .weight: return "Peso"; case .calories: return "Calorie"; case .simulation: return "Peso previsto"; case .weeklyCalories: return "Media calorie"; case .weeklyProtein: return "Media proteine" }
    }
    var symbol: String {
        switch self {
        case .tdee: return "flame.fill"
        case .weight: return "scalemass.fill" // APPLE-POLISH-109: was "figure", too narrow next to the others
        case .calories: return Self.nutritionSymbol
        case .simulation, .weeklyCalories, .weeklyProtein: return "chart.xyaxis.line"
        }
    }
    private static let nutritionSymbol = "fork.knife" // APPLE-POLISH-109: SF Symbol, was a hand-drawn outline apple
    var color: Color {
        NativeDesign.nutritionTitle // SALUTE-REDESIGN-2026-11-26: one green for all of Salute
    }
    var unit: String {
        switch self { case .weight, .simulation: return "kg"; case .tdee: return "kcal/giorno"; case .calories: return "kcal"; case .weeklyCalories: return "kcal/giorno"; case .weeklyProtein: return "g/giorno" }
    }
}

struct NativeHealthDetail: View {
    @Environment(\.scenePhase) private var scenePhase
    @ObservedObject var health: NativeHealthStore
    @EnvironmentObject private var store: NativeStore
    @Environment(\.nativeReduceMotion) private var reduceMotion
    @State private var pendingCopy: DiaryCopy?
    @State private var diaryWarning = false
    @State private var selectedDate = CivilDate.calendar.startOfDay(for: .now)
    @State private var dailyPresentation = NativeDailyNutritionPresentation()
    @State private var canonicalWeek: NativeCanonicalNutritionPeriod?
    @State private var canonicalOrigin: URL?
    @ObservedObject private var diarySync = NativeOnlineSync.shared
    private var canonicalMode: Bool { !demo && !store.isDemo && store.server != nil }
    private var selectedNutrition: NativeCanonicalNutritionDay? {
        canonicalMode ? dailyPresentation.current(for: nutritionRefresh) : nil
    }
    private var recordedCalories: Double? { canonicalMode ? selectedNutrition?.macros.calories.amount : health.calories(on: selectedDate) }
    private var recordedGoal: Double? { canonicalMode ? selectedNutrition?.macros.calories.goal : health.goalTargets?.calories }
    private var nutritionRefresh: NativeDailyNutritionKey {
        NativeDailyNutritionKey(origin: store.server, day: CivilDate.day(selectedDate), entries: nutrition.entries,
                                lastSync: diarySync.lastSync, active: scenePhase == .active, syncing: store.syncing, signIn: store.needsSignIn,
                                enabled: canonicalMode, diaryLoaded: nutrition.loaded)
    }
    private var canonicalStatusMessage: String? {
        guard canonicalMode else { return nil }
        switch dailyPresentation.status(for: nutritionRefresh) {
        case .current: return nil
        case .pending: return "Totali in aggiornamento."
        case .waitingForDiary: return "Totali in attesa di sincronizzazione del diario."
        case .unavailable: return "Totali non disponibili: verifica la connessione e riprova."
        }
    }
    private func refreshCanonicalNutrition() async {
        let captured = nutritionRefresh
        guard canonicalMode, captured.canRead, let origin = captured.origin else { return }
        let week = NativeHealthWeek.days(containing: selectedDate).map { CivilDate.day($0) }
        guard let from = week.first, let to = week.last else { return }
        if canonicalOrigin != origin { canonicalWeek = nil; canonicalOrigin = origin }
        let request = dailyPresentation.begin(captured)
        async let dayRead = store.readCanonicalNutritionDay(day: captured.day)
        async let weekRead = store.readCanonicalNutritionPeriod(from: from, to: to)
        do {
            let newDay = try await dayRead
            guard !Task.isCancelled, canonicalMode else { return }
            dailyPresentation.accept(newDay, requested: captured, current: nutritionRefresh, request: request)
        } catch {
            if !Task.isCancelled, canonicalMode {
                dailyPresentation.fail(requested: captured, current: nutritionRefresh, request: request)
            }
        }
        if let newWeek = try? await weekRead, !Task.isCancelled, canonicalMode, nutritionRefresh == captured { canonicalWeek = newWeek }
    }

    let demo: Bool
    @State private var addingWeight = false
    @State private var showingHistory = false
    @State private var showingNutrition = false
    @State private var deletingFood: UUID?
    @State private var editingFood: NativeNutritionEntry?
    @State private var deleteAfterEdit: UUID?
    @State private var diaryNotice: String?
    @State private var writingDiary = false
    private var diaryBusy: Bool { writingDiary || nutrition.busy }
    @Environment(\.dynamicTypeSize) private var typeSize
    @ObservedObject private var nutrition = NativeNutritionUIFixture.current

    @State private var editingGoals = false
    @State private var showingStats = false
    /// NUTRITION-STATS-103: calories card and micronutrient strip open the detail of their value directly.
    @State private var statsDetail: NativeStatsMetric?
    @AppStorage(NativeStatsPins.storageKey) private var statsPins = ""
    @AppStorage(NativeNutrientOrdering.storageKey) private var favorites = NativeNutrientOrdering.defaultFavorites

    var body: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: NativeDesign.Space.section) {
                // HEALTH-TREND-93-2026-11-21: day first, then the trend over months.
                VStack(alignment: .leading, spacing: NativeDesign.Space.medium) {
                    weekPicker
                    if demo { Text("Dati illustrativi").font(.footnote).foregroundStyle(NativeDesign.secondary) }
                    caloriesCard
                    if let message = canonicalStatusMessage { Text(message).font(.footnote).foregroundStyle(NativeDesign.secondary).accessibilityIdentifier("health-canonical-nutrition-status") }
                    pinnedNutrients
                }
                diary
                // NUTRITION-STATS-103: no «Sezioni» card; Statistiche and Obiettivi sit in the day row.
                if nutrition.entries.contains(where: { !$0.confirmed || $0.deletionPending == true }) {
                    Button { showingHistory = true } label: {
                        Text("Registrazioni LifeOS in sospeso: tocca per completarle.")
                            .font(.footnote).foregroundStyle(NativeDesign.secondary)
                    }
                    .buttonStyle(NativePressStyle())
                    .accessibilityIdentifier("health-nutrition-history")
                }
                if let message = health.nutrientMessage { Text(message).font(.footnote).foregroundStyle(NativeDesign.secondary) }
                if health.loading { ProgressView().accessibilityLabel("Lettura Salute") }
                if let message = health.message { Text(message).font(.footnote).foregroundStyle(NativeDesign.secondary) }
            }.padding(.horizontal, NativeDesign.Layout.screenInset).padding(.bottom, NativeDesign.Space.large) // TITLES-MIXED-97: first row at the same height as the other screens
        }
            .accessibilityIdentifier("health-detail-scroll")
            .overlay(alignment: .top) {
                if let diaryNotice {
                    HStack {
                        if writingDiary {
                            ProgressView()
                        } else {
                            Image(systemName: diaryWarning ? "exclamationmark.triangle" : "checkmark.circle.fill")
                                .accessibilityHidden(true)
                                .transition(reduceMotion ? .identity : .scale.combined(with: .opacity))
                        }
                        Text(diaryNotice).font(.subheadline.weight(.medium))
                            .monospacedDigit()
                            .contentTransition(reduceMotion ? .identity : .numericText())
                    }
                    .padding().modifier(NativeGlass(interactive: false))
                    .padding(.horizontal).allowsHitTesting(false)
                    .accessibilityIdentifier("diary-feedback")
                    .task(id: diaryNotice) {
                        guard !writingDiary else { return }
                        UIAccessibility.post(notification: .announcement, argument: diaryNotice)
                        try? await Task.sleep(nanoseconds: 4_000_000_000)
                        if !Task.isCancelled { self.diaryNotice = nil }
                    }
                }
            }
            .animation(reduceMotion ? nil : .easeOut(duration: 0.18), value: diaryNotice)
            .task { await NativeNutritionUIFixture.prepareReview() }
            .task(id: nutritionRefresh) { await refreshCanonicalNutrition() }
            .refreshable {
                // A manual retry must also deliver pending phone-originated
                // diary edits, not just re-read a server that has not seen them.
                if canonicalMode { await diarySync.run() }
                await health.refresh()
                await refreshCanonicalNutrition()
            }
            .loBottomActions { nutritionActions }
            .navigationDestination(isPresented: $showingHistory) { NativeNutritionScreen() }
            .navigationDestination(isPresented: $showingStats) { NativeNutritionStatsScreen(health: health) }
            .navigationDestination(item: $statsDetail) { metric in
                NativeStatsDetailScreen(health: health, metric: metric, initialPeriod: .week, day: selectedDate)
            }
            .background(NativeDesign.healthCanvas)
            .navigationTitle("Salute")
            .navigationBarTitleDisplayMode(.inline)
            // REVIEW-95: no empty navigation bar above "Oggi"; the history button sits in the day row.
            .toolbar(.hidden, for: .navigationBar)
            .sheet(isPresented: $addingWeight) { NativeAddWeightSheet(health: health).loSheet() }
            .sheet(isPresented: $editingGoals) { NativeNutritionGoalsSheet(health: health) }
            .sheet(isPresented: $showingNutrition) { NativeFoodQuickAddSheet(initialDate: selectedDate).environmentObject(health).loSheet() }
            // FOOD-LOG-EDIT-2026-11-25: quantity and time of a logged food, without deleting it.
            // «Elimina registrazione» asks for confirmation only after the sheet has gone.
            .sheet(item: $editingFood, onDismiss: { if let id = deleteAfterEdit { deleteAfterEdit = nil; deletingFood = id } }) { entry in
                NavigationStack { NativeFoodLogEditSheet(entry: entry) { deleteAfterEdit = entry.id } }.environmentObject(health)
            }
            .loDeleteMeal($deletingFood, entries: nutrition.entries, perform: removeFood)
            .onChange(of: scenePhase) { _, phase in
                if phase == .active { Task { await health.refresh() } }
            }

    }

    private func whole(_ value: Double) -> String { value.formatted(.number.precision(.fractionLength(0))) }

    /// Calories of the selected day (Fitia-like, user request 22/11/2026): centred value over
    /// the goal, an arc with the recommended range, then the three macros in centred columns.
    /// Built from small views so the type checker stays fast.
    private var caloriesCard: some View {
        NativeCard(density: .compact) {
            caloriesHeader
            caloriesMacros
        }
    }
    private var caloriesSpoken: String {
        let calories = recordedCalories
        let kcal: String = calories.map(whole) ?? "—"
        var text: String = "Calorie " + kcal
        if let goal = recordedGoal {
            text += " di " + whole(goal)
            if let calories {
                let remaining: Double = goal - calories
                text += remaining >= 0 ? ", restano " + whole(remaining) : ", oltre di " + whole(-remaining)
            }
        } else if let status = canonicalStatusMessage {
            text += ", " + status
        } else {
            text += ", imposta un obiettivo"
        }
        return text + ". Apri le calorie della settimana"
    }
    private var caloriesHeader: some View {
        let goal: Double? = recordedGoal
        let calories: Double? = recordedCalories
        let kcal: String = calories.map(whole) ?? "—"
        return Button { statsDetail = .calories } label: {
            VStack(spacing: NativeDesign.Space.none) {
                Text("kcal").font(.footnote).foregroundStyle(NativeDesign.secondary)
                HStack(alignment: .firstTextBaseline, spacing: NativeDesign.Space.xs) {
                    Text(kcal).font(.title.weight(.bold)).monospacedDigit()
                        .contentTransition(reduceMotion ? .identity : .numericText())
                        .animation(reduceMotion ? nil : NativeDesign.Motion.layout, value: kcal)
                    if let goal {
                        Text("/ " + whole(goal)).font(.title.weight(.bold))
                            .foregroundStyle(NativeDesign.secondary).monospacedDigit()
                    }
                }
                .lineLimit(1).minimumScaleFactor(0.7)
                NativeCalorieGauge(calories: calories, goal: goal)
            }
            .frame(maxWidth: .infinity, minHeight: NativeDesign.Layout.touchTarget)
            .contentShape(Rectangle())
        }
        .buttonStyle(NativePressStyle())
        .accessibilityElement(children: .ignore)
        .accessibilityLabel(caloriesSpoken)
        .accessibilityAddTraits(.isButton) // children: .ignore drops the button trait
        .accessibilityIdentifier("health-calories-goals")
    }
    private var caloriesMacros: some View {
        let targets = health.goalTargets
        let values = health.nutrients(on: selectedDate)
        let canonical = selectedNutrition?.macros
        let centered: Bool = !typeSize.isAccessibilitySize
        let layout: AnyLayout = typeSize.isAccessibilitySize
            ? AnyLayout(VStackLayout(alignment: .leading, spacing: NativeDesign.Space.small))
            : AnyLayout(HStackLayout(alignment: .top, spacing: NativeDesign.Space.medium))
        return layout {
            macro("Proteine", canonicalMode ? canonical?.protein.amount : values[.dietaryProtein], canonicalMode ? canonical?.protein.goal : targets?.protein, NativeDesign.macroProtein, .dietaryProtein, centered)
            macro("Carboidrati", canonicalMode ? canonical?.carbohydrate.amount : values[.dietaryCarbohydrates], canonicalMode ? canonical?.carbohydrate.goal : targets?.carbohydrate, NativeDesign.macroCarbohydrate, .dietaryCarbohydrates, centered)
            macro("Grassi", canonicalMode ? canonical?.fat.amount : values[.dietaryFatTotal], canonicalMode ? canonical?.fat.goal : targets?.fat, NativeDesign.macroFat, .dietaryFatTotal, centered)
            // NUTRITION-STATS-103 (Nas 7/12): fibre joins the macros as a fourth column.
            macro("Fibre", canonicalMode ? canonical?.fibre.amount : values[.dietaryFiber], canonicalMode ? canonical?.fibre.goal : (NativeHub95.shared.fibreGoal ?? NativeHub95.defaultFibre), NativeDesign.macroFibre, .dietaryFiber, centered)
        }
    }
    private func macro(_ title: String, _ value: Double?, _ goal: Double?, _ fallback: Color,
                       _ type: HKQuantityTypeIdentifier, _ centered: Bool) -> LOMacroValue {
        LOMacroValue(title: title, value: value, goal: goal, unit: "g", color: macroColor(value, goal, fallback, protein: type == .dietaryProtein),
                     identifier: "health-nutrient-" + type.rawValue, centered: centered)
    }

    /// Macro bar colour carries the meaning when there is a goal: green in range, amber under, orange over.
    private func macroColor(_ value: Double?, _ goal: Double?, _ fallback: Color, protein: Bool) -> Color {
        NativeCalorieBand.macroColor(value, goal: goal, base: fallback, limit: protein ? NativeNutritionLimits.protein : NativeNutritionLimits.macro)
    }

    /// Fitia-like week (user request 22/11/2026): no card; the day as title with the week arrows;
    /// weekday letters with the selected one in a filled circle, the date, and a dot per day
    /// coloured by the calorie goal band (grey: nothing logged).
    private var weekPicker: some View {
        let calendar = NativeHealthWeek.calendar
        let today = calendar.startOfDay(for: .now)
        let days = NativeHealthWeek.days(containing: selectedDate)
        let goal = health.goalTargets?.calories
        let isToday = selectedDate == today
        let title = isToday ? "Oggi" : selectedDate.formatted(.dateTime.weekday(.wide).day().month(.abbreviated)).capitalized(with: Locale(identifier: "it_IT"))
        return VStack(spacing: NativeDesign.Space.xs) {
            HStack(spacing: NativeDesign.Space.xs) {
                Button { selectedDate = today } label: {
                    HStack(spacing: NativeDesign.Space.xs) {
                        Text(title).font(.title.bold()).foregroundStyle(.primary).lineLimit(1).minimumScaleFactor(0.7)
                        if !isToday {
                            Image(systemName: "arrow.uturn.backward").font(.footnote.weight(.semibold)).foregroundStyle(NativeDesign.secondary)
                        }
                    }
                    .frame(minHeight: NativeDesign.Layout.touchTarget)
                    .contentShape(Rectangle())
                }
                .buttonStyle(NativePressStyle())
                .disabled(isToday)
                .accessibilityLabel(isToday ? "Oggi" : title + ", torna a oggi")
                .accessibilityAddTraits(.isHeader)
                .accessibilityIdentifier(isToday ? "health-selected-day" : "health-week-today")
                Spacer(minLength: NativeDesign.Space.none)
                // NUTRITION-STATS-103 (Nas 7/12): the two doors of Salute, Statistiche and Obiettivi, next to the week arrows.
                NativeIconButton(symbol: "chart.bar", label: "Statistiche") { showingStats = true }
                    .accessibilityIdentifier("health-open-stats")
                NativeIconButton(symbol: "target", label: "Obiettivi") { editingGoals = true }
                    .accessibilityIdentifier("health-edit-goals")
                NativeIconButton(symbol: "chevron.left", label: "Settimana precedente") { moveWeek(-1) }
                    .accessibilityIdentifier("health-week-previous")
                NativeIconButton(symbol: "chevron.right", label: "Settimana successiva") { moveWeek(1) }
                    .accessibilityIdentifier("health-week-next")
            }
            HStack(spacing: NativeDesign.Space.xxs) {
                ForEach(days, id: \.self) { day in
                    let selection = day == selectedDate
                    let serverDay = canonicalOrigin == store.server && !store.needsSignIn ? canonicalWeek?.days.first { $0.day == CivilDate.day(day) } : nil
                    let serverMacros = selection ? selectedNutrition?.macros : serverDay?.macros
                    let band = NativeCalorieBand.of(canonicalMode ? serverMacros?.calories.amount : health.calories(on: day), goal: canonicalMode ? serverMacros?.calories.goal : goal)
                    Button { selectedDate = day } label: {
                        VStack(spacing: NativeDesign.Space.xxs) {
                            Text(day.formatted(.dateTime.weekday(.narrow))).font(.footnote.weight(.semibold))
                                .foregroundStyle(selection ? Color(uiColor: .systemBackground) : NativeDesign.secondary)
                                .frame(width: NativeDesign.Layout.calendarDayNumber, height: NativeDesign.Layout.calendarDayNumber)
                                .background { if selection { Circle().fill(Color.primary) } }
                            Text(day.formatted(.dateTime.day())).font(.subheadline.weight(.semibold)).monospacedDigit()
                                .foregroundStyle(day == today ? NativeDesign.nutritionTitle : Color.primary)
                                .lineLimit(1).minimumScaleFactor(0.55)
                            Circle().fill(day > today ? Color.clear : band.color)
                                .frame(width: NativeDesign.Space.small - 2, height: NativeDesign.Space.small - 2)
                        }
                        .frame(maxWidth: .infinity, minHeight: NativeDesign.Layout.touchTarget)
                        .contentShape(Rectangle())
                    }
                    .buttonStyle(NativePressStyle())
                    .accessibilityLabel(day.formatted(date: .complete, time: .omitted))
                    .accessibilityIdentifier("health-date-" + CivilDate.day(day))
                    .accessibilityAddTraits(selection ? .isSelected : [])
                }
            }
            .dynamicTypeSize(...DynamicTypeSize.xxxLarge)
            .simultaneousGesture(DragGesture(minimumDistance: 30).onEnded { value in
                let movement = value.translation
                guard abs(movement.width) > abs(movement.height) * 1.3 else { return }
                moveWeek(movement.width < 0 ? 1 : -1)
            })
        }
    }

    private func moveWeek(_ offset: Int) {
        guard let next = NativeHealthWeek.moving(selectedDate, weeks: offset) else { return }
        withAnimation(reduceMotion ? nil : .easeInOut(duration: NativeDesign.Motion.selectionDuration)) { selectedDate = next }
    }

    /// NUTRITION-STATS-103 (Nas 7/12): the pinned micronutrients as a strip that scrolls sideways, each with its bar;
    /// as many as pinned in Statistiche. A tap opens the value's detail.
    private var pinnedNutrients: some View {
        let pinned = NativeStatsPins.metrics(statsPins, favorites: favorites).compactMap(\.nutrient)
        let days = NativeNutrientPeriod.recordedDays(nutrition.entries, count: 1, now: selectedDate)
        return ScrollView(.horizontal, showsIndicators: false) {
            HStack(spacing: NativeDesign.Space.small) {
                ForEach(pinned) { nutrient in
                    NativePinnedNutrientPill(nutrient: nutrient, period: NativeNutrientPeriod(nutrient, days: days), serverMetric: selectedNutrition?.nutrient(nutrient.rawValue), canonicalMode: canonicalMode) {
                        statsDetail = NativeStatsMetric(id: nutrient.rawValue)
                    }
                }
            }
        }
        .scrollClipDisabled()
    }
    /// Liquid Glass actions above the tab bar: Peso left, Alimento right, as in the Dashboard.
    @ViewBuilder private var nutritionActions: some View {
        Button { addingWeight = true } label: {
            LOActionLabel(title: "Peso", systemImage: NativeHealthMetric.weight.symbol, section: .weight) // same as the Dashboard (user 28/11)
        }.buttonStyle(LOGlassButtonStyle(fillsWidth: true)).accessibilityLabel("Aggiungi peso").accessibilityIdentifier("health-add-weight")
        Button { showingNutrition = true } label: {
            LOActionLabel(title: "Alimento", systemImage: NativeHealthMetric.calories.symbol, section: .nutrition)
        }.buttonStyle(LOGlassButtonStyle(fillsWidth: true)).accessibilityLabel("Aggiungi alimento").accessibilityIdentifier("health-add-nutrition")
    }
    /// DIARIO: rows in one grouped card, kcal on the right (preview list).
    private var diary: some View {
        let all = diaryRows
        let rows = all.filter { !$0.isSupplement }
        let supplements = all.filter(\.isSupplement)
        return VStack(alignment: .leading, spacing: NativeDesign.Space.small) {
            LOSectionLabel(title: supplements.isEmpty ? "Diario" : "Diario · cibi", prominent: true)
            LOListCard {
                if rows.isEmpty {
                    LOListRow(isLast: true) {
                        Text(supplements.isEmpty ? "Nessun alimento registrato per questo giorno" : "Nessun cibo registrato per questo giorno").font(.subheadline).foregroundStyle(NativeDesign.secondary)
                    }
                }
                // Freeze the displayed rows and destination until the user decides.
                let yesterday = NativeNutritionHistory.foods(on: CivilDate.calendar.date(byAdding: .day, value: -1, to: selectedDate) ?? selectedDate, entries: nutrition.entries).filter { $0.deletionPending != true }
                if !yesterday.isEmpty {
                    Button { pendingCopy = DiaryCopy(entries: yesterday, target: selectedDate) } label: {
                        LOListRow(isLast: rows.isEmpty) {
                            Label("Copia da ieri · " + DiaryCopy.summary(yesterday), systemImage: "arrow.uturn.forward")
                                .font(.subheadline).foregroundStyle(NativeDesign.nutritionTitle)
                            Spacer(minLength: 0)
                        }.contentShape(Rectangle())
                    }
                    .buttonStyle(NativePressStyle())
                    .disabled(diaryBusy)
                    .accessibilityIdentifier("health-diary-copy-yesterday")
                    .alert(item: $pendingCopy) { copy in
                        Alert(title: Text("Confermi la copia?"),
                              message: Text(copy.message),
                              primaryButton: .default(Text("Copia")) { repeatFoods(copy.entries, on: copy.target) },
                              secondaryButton: .cancel(Text("Annulla")))
                    }
                }
                ForEach(rows) { row in diaryRow(row, isLast: row.id == rows.last?.id) }
            }
            // NUTRITION-STATS-103: the diary card is the last content of Salute (UI tests check it clears the bottom bar).
            .accessibilityElement(children: .contain)
            .accessibilityIdentifier("health-diary")
            if !supplements.isEmpty {
                LOSectionLabel(title: "Diario · integratori", prominent: true)
                LOListCard {
                    ForEach(supplements) { row in diaryRow(row, isLast: row.id == supplements.last?.id) }
                }
                .accessibilityElement(children: .contain)
                .accessibilityIdentifier("health-diary-supplements")
            }
            if let error = nutrition.error { Text(error).font(.footnote).foregroundStyle(NativeDesign.danger) }
        }
    }

    private struct DiaryCopy: Identifiable {
        let id = UUID()
        let entries: [NativeNutritionEntry]
        let target: Date

        static func summary(_ entries: [NativeNutritionEntry]) -> String {
            let supplements = entries.filter(\.isDiarySupplement).count
            let foods = entries.count - supplements
            var parts: [String] = []
            if foods > 0 { parts.append(foods == 1 ? "1 alimento" : "\(foods) alimenti") }
            if supplements > 0 { parts.append(supplements == 1 ? "1 integratore" : "\(supplements) integratori") }
            return parts.joined(separator: " e ")
        }

        var message: String {
            let day = CivilDate.label(CivilDate.day(target))
            return "Aggiungere \(Self.summary(entries)) al diario del \(day)? Le voci già presenti resteranno invariate."
        }
    }

    /// Saves copies one by one (the store accepts one write at a time) and refreshes Apple Health once.
    private func repeatFoods(_ entries: [NativeNutritionEntry], on day: Date? = nil) {
        guard !diaryBusy, !entries.isEmpty else { return }
        let target = day ?? selectedDate
        let destination = CivilDate.day(target) == CivilDate.day() ? "oggi" : CivilDate.label(CivilDate.day(target))
        writingDiary = true
        diaryNotice = "Copia in corso..."
        Task {
            var saved = 0
            for entry in entries.sorted(by: { $0.date < $1.date }) {
                if entries.count > 1 { diaryNotice = "Copia \(saved + 1) di \(entries.count)" }
                await Task.yield()
                guard await nutrition.save(entry.repeated(on: target)) else { break }
                saved += 1
            }
            writingDiary = false
            diaryWarning = saved != entries.count
            if saved == entries.count {
                diaryNotice = (saved == 1 ? "Voce copiata per " : "\(saved) voci copiate per ") + destination
            } else {
                diaryNotice = "Confermati \(saved) di \(entries.count) per \(destination). Controlla il diario prima di riprovare."
            }
            if saved > 0 { await health.refresh() }
        }
    }
    @ViewBuilder private func diaryRow(_ row: DiaryRow, isLast: Bool) -> some View {
                    let editable = row.deletionPending ? nil : row.local
                    // FOOD-DIARY-SWIPE-98: swipe left for Modifica / Elimina, as in the other lists.
                    LOSwipeRow(actions: editable.map { entry in [
                        LOSwipeAction(id: "health-diary-swipe-edit-" + entry.id.uuidString, title: "Modifica", systemImage: "pencil", tint: NativeDesign.swipeEdit) { editingFood = entry },
                        LOSwipeAction(id: "health-diary-swipe-delete-" + entry.id.uuidString, title: "Elimina", systemImage: "trash", tint: NativeDesign.swipeDelete) { deletingFood = entry.id }
                    ] } ?? [], enabled: editable != nil && !diaryBusy) {
                    LOListRow(isLast: isLast) {
                        // FOOD-LOG-EDIT-2026-11-25: tapping the name or the kcal opens Modifica. A tap gesture (not a
                        // Button) keeps the texts visible to VoiceOver and to the UI tests that look them up.
                        HStack(spacing: NativeDesign.Space.small) {
                                VStack(alignment: .leading, spacing: NativeDesign.Space.xxs) {
                                    Text(row.name).font(.subheadline).lineLimit(2).foregroundStyle(.primary)
                                    Text(row.detail).font(.footnote).foregroundStyle(NativeDesign.secondary)
                                    if row.deletionPending {
                                        Text("Eliminazione da completare").font(.footnote).foregroundStyle(NativeDesign.overGoal)
                                    }
                                }
                                Spacer(minLength: NativeDesign.Space.small)
                                Text(row.calories.map { $0.formatted(.number.precision(.fractionLength(0))) + " kcal" } ?? "— kcal")
                                    .font(.subheadline.weight(.semibold)).monospacedDigit().foregroundStyle(.primary)
                        }
                        .frame(minHeight: NativeDesign.Layout.touchTarget).contentShape(Rectangle())
                        .onTapGesture { if let editable, !diaryBusy { editingFood = editable } }
                        .accessibilityElement(children: .contain)
                        .accessibilityAction(named: Text("Modifica quantità e ora")) { if let editable, !diaryBusy { editingFood = editable } }
                        .accessibilityIdentifier("health-diary-edit-" + (row.localID?.uuidString ?? row.id.uuidString))
                        if let entry = editable {
                            NativeIconButton(symbol: "arrow.uturn.forward", label: "Ripeti oggi " + row.name) { repeatFoods([entry], on: .now) }
                                .disabled(diaryBusy)
                                .accessibilityIdentifier("health-diary-repeat-" + entry.id.uuidString)
                        }
                        if let localID = row.localID {
                            NativeIconButton(symbol: row.deletionPending ? "arrow.clockwise" : "trash", label: row.deletionPending ? "Riprova eliminazione di " + row.name : "Elimina " + row.name) {
                                if row.deletionPending { removeFood(localID) }
                                else { deletingFood = localID }
                            }
                            .disabled(diaryBusy)
                            .accessibilityIdentifier("health-diary-delete-" + localID.uuidString)
                        }
                    }
                    }
                    .accessibilityElement(children: .contain)
                    .accessibilityIdentifier("health-diary-entry-" + row.id.uuidString)
    }
    private struct DiaryRow: Identifiable {
        let id: UUID
        let name: String
        let date: Date
        let source: String
        let calories: Double?
        var grams: Decimal? = nil
        var weighedWithBone = false
        var quantity: String? = nil
        var local: NativeNutritionEntry? = nil
        var localID: UUID? { local?.id }
        var deletionPending = false
        var isSupplement = false
        var detail: String {
            let time = date.formatted(.dateTime.hour().minute())
            let portion = grams.map { NSDecimalNumber(decimal: $0).doubleValue.formatted(.number.precision(.fractionLength(0...1))) + (weighedWithBone ? " g con osso" : " g") }
            return [time, quantity ?? portion, source].compactMap { $0 }.joined(separator: " · ")
        }
    }

    private var diaryRows: [DiaryRow] {
        let local = NativeNutritionHistory.foods(on: selectedDate, entries: nutrition.entries)
        let localIDs = Set(local.map(\.id))
        // HEALTH-MIRROR-109: every energy sample in Salute is a row, from any app, named or not (Nas deletes them in Salute).
        let imported = health.foodEntries(on: selectedDate).compactMap { sample -> DiaryRow? in
            if let id = sample.lifeOSID, localIDs.contains(id) { return nil }
            let name = sample.name?.trimmingCharacters(in: .whitespacesAndNewlines) ?? ""
            return DiaryRow(id: sample.id, name: name.isEmpty ? "Energia alimentare" : name, date: sample.date,
                source: sample.lifeOSID == nil ? sample.source : "LifeOS", calories: sample.calories)
        }
        return (imported + local.map {
            DiaryRow(id: $0.id, name: $0.foodName ?? "Energia alimentare", date: $0.date,
                source: "LifeOS", calories: $0.nutritionNotDeclared == true ? nil : NSDecimalNumber(decimal: $0.calories).doubleValue, grams: $0.boneInWeightGrams ?? $0.portionGrams,
                weighedWithBone: $0.boneInWeightGrams != nil, quantity: $0.boneInWeightGrams == nil ? $0.quantityDescription : nil, local: $0, deletionPending: $0.deletionPending == true, isSupplement: $0.isDiarySupplement)
        }).sorted { $0.date > $1.date }
    }

    private func removeFood(_ id: UUID) {
        guard !diaryBusy else { return }
        writingDiary = true
        diaryNotice = "Eliminazione in corso..."
        Task {
            let removed = await nutrition.delete(id)
            writingDiary = false
            diaryWarning = !removed
            diaryNotice = removed ? "Registrazione eliminata da LifeOS e Apple Salute." : nutrition.error ?? "Eliminazione non completata."
            if removed { await health.refresh() }
        }
    }
}

struct NativeNutrientValues: View {
    @ObservedObject var health: NativeHealthStore
    let includesFibre: Bool
    var date = Date()
    @Environment(\.dynamicTypeSize) private var typeSize

    var body: some View {
        let count = includesFibre ? 4 : 3
        let columns = typeSize.isAccessibilitySize ? 1 : typeSize >= .xxxLarge ? 2 : count
        LazyVGrid(columns: Array(repeating: GridItem(.flexible(), spacing: NativeDesign.Space.xs), count: columns),
                  alignment: .leading, spacing: NativeDesign.Space.small) {
            nutrient("Proteine", .dietaryProtein)
            nutrient("Carboidrati", .dietaryCarbohydrates)
            nutrient("Grassi", .dietaryFatTotal)
            if includesFibre { nutrient("Fibre", .dietaryFiber) }
        }
    }

    private func nutrient(_ title: String, _ type: HKQuantityTypeIdentifier) -> some View {
        let failed = health.nutrientFailures.contains(type)
        let value = health.nutrients(on: date)[type].map { $0.formatted(.number.precision(.fractionLength(0...1))) } ?? "—"
        return VStack(alignment: .leading, spacing: NativeDesign.Space.xs) {
            Text(title).font(.footnote).foregroundStyle(.secondary).fixedSize(horizontal: false, vertical: true)
            Text(value == "—" ? value : value + " g").font(.subheadline.weight(.semibold)).monospacedDigit()
        }.frame(maxWidth: .infinity, alignment: .leading)
            .accessibilityElement(children: .ignore)
            .accessibilityLabel(title + ", " + (failed ? "lettura non riuscita" : (value == "—" ? "nessun dato leggibile" : value + " grammi")))
            .accessibilityIdentifier("health-nutrient-" + type.rawValue)
    }
}

private struct NativeHealthSummaryRow: View {
    let metric: NativeHealthMetric
    let value: String
    let contextLabel: String

    var body: some View {
        VStack(alignment: .leading, spacing: NativeDesign.Space.xs) {
            Text(metric.title).font(.footnote.weight(.semibold)).foregroundStyle(metric.color)
                .fixedSize(horizontal: false, vertical: true)
            ViewThatFits(in: .horizontal) {
                HStack(alignment: .firstTextBaseline, spacing: NativeDesign.Space.xs) { amountText; unitText }.fixedSize()
                VStack(alignment: .leading, spacing: NativeDesign.Space.xs) { amountText; unitText }
            }
        }.padding(.horizontal, NativeDesign.Layout.compactCardInset).padding(.vertical, NativeDesign.Layout.cardInsetVertical)
            .frame(maxWidth: .infinity, minHeight: NativeDesign.Layout.touchTarget, maxHeight: .infinity, alignment: .topLeading)
            .background(NativeDesign.healthSurface, in: RoundedRectangle(cornerRadius: NativeDesign.controlRadius))
            .contentShape(Rectangle())
            .accessibilityElement(children: .ignore)
            .accessibilityLabel(metric.title + ", " + value + " " + metric.unit + ", " + contextLabel)
            .accessibilityHint(metric == .weeklyCalories || metric == .weeklyProtein ? "" : "Apre il dettaglio")
    }
    private var amountText: some View {
        Text(value).font(.title.weight(.bold)).foregroundStyle(.primary).monospacedDigit()
    }
    private var unitText: some View {
        Text(metric.unit).font(.footnote).foregroundStyle(.secondary)
    }
}

/// NUTRITION-STATS-103: one pinned micronutrient in the strip of Oggi: title, percent of the daily reference, bar.
struct NativePinnedNutrientPill: View {
    let nutrient: NativeTrackedNutrient
    let period: NativeNutrientPeriod
    var serverMetric: NativeCanonicalMicronutrient? = nil
    var canonicalMode = false
    let action: () -> Void

    private var fraction: Double {
        if canonicalMode { return serverMetric.flatMap { m in m.amount.map { min($0 / m.goal, 1) } } ?? 0 }
        return period.progress(toward: nutrient.dailyReference)
    }
    private var percent: Int? { canonicalMode ? serverMetric?.percent : period.percentage(of: nutrient.dailyReference) }

    var body: some View {
        let label: String = percent.map { String($0) + "%" } ?? "—"
        let spoken: String = nutrient.title + ", " + (percent.map { String($0) + " per cento" } ?? "nessun dato")
        let tint: Color = fraction >= 0.8 ? NativeDesign.nutritionFill : NativeDesign.nutritionUnder
        return Button(action: action) {
            VStack(alignment: .leading, spacing: NativeDesign.Space.xs) {
                Text(nutrient.title).font(LOReadingStyle.detail).foregroundStyle(NativeDesign.secondary).lineLimit(1)
                Text(label).font(.subheadline.weight(.semibold)).monospacedDigit()
                ProgressView(value: fraction).tint(tint)
            }
            .padding(.horizontal, NativeDesign.Space.medium)
            .padding(.vertical, NativeDesign.Space.small)
            .frame(width: NativeDesign.Layout.statsPillWidth, alignment: .leading)
            .loMetricCard()
        }
        .buttonStyle(NativePressStyle())
        .accessibilityElement(children: .ignore)
        .accessibilityLabel(spoken)
        .accessibilityAddTraits(.isButton)
        .accessibilityIdentifier("health-progress-" + nutrient.rawValue)
    }
}
