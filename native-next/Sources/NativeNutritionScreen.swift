import SwiftUI
import HealthKit

struct NativeNutritionScreen: View {
    @EnvironmentObject private var health: NativeHealthStore
    @EnvironmentObject private var store: NativeStore
    @StateObject private var canonical = NativeNutritionPeriodReader()
    @StateObject private var nutrition = NativeNutritionUIFixture.current
    @State private var protein = ""
    @State private var carbohydrate = ""
    @State private var fat = ""
    @State private var fibre = ""
    @State private var date = Date()
    @State private var draftID = UUID()
    @State private var expectedRevision: Int?
    @State private var editing: UUID?
    @State private var deleting: UUID?
    @State private var notice: String?
    @FocusState private var focusedField: String?
    private var draft: NativeNutritionEntry? {
        guard let p = NativeNutritionEntry.grams(protein), let c = NativeNutritionEntry.grams(carbohydrate), let f = NativeNutritionEntry.grams(fat), let fi = NativeNutritionEntry.grams(fibre) else { return nil }
        return .direct(id: editing ?? draftID, date: date, protein: p, carbohydrate: c, fat: f, fibre: fi, preserving: nutrition.entries.first { $0.id == editing })
    }

    @State private var range: NativeHistoryRange = .month
    @State private var customFrom = Calendar.current.date(byAdding: .day, value: -13, to: .now) ?? .now
    @State private var customTo = Date.now
    @State private var addingMeal = false
    @State private var selectedDay: Date?
    @State private var selectedWeek: String?

    private var localMacros: [Date: NativeMacroDay] {
        var out: [Date: NativeMacroDay] = [:]
        for (day, values) in health.nutrientsByDay {
            out[NativeHealthWeek.calendar.startOfDay(for: day)] = NativeMacroDay(protein: values[.dietaryProtein] ?? 0, carbohydrate: values[.dietaryCarbohydrates] ?? 0, fat: values[.dietaryFatTotal] ?? 0)
        }
        return out
    }
    private func whole(_ value: Double) -> String { value.formatted(.number.precision(.fractionLength(0))) }
    private func key(_ bar: NativeNutritionBar) -> String { String(Int(bar.start.timeIntervalSince1970)) }
    /// Today when it has data, otherwise the most recent day with food or macros.
    private func defaultDay(_ macros: [Date: NativeMacroDay], start: Date, end: Date) -> Date {
        let calendar = NativeHealthWeek.calendar
        let fromMacros = macros.filter { $0.value.hasRecordedValue }.map(\.key)
        let fromFoods = nutrition.entries.filter(\.confirmed).map { calendar.startOfDay(for: $0.date) }
        return Set(fromMacros + fromFoods).filter { $0 >= start && $0 <= end }.max() ?? end
    }

    /// HISTORY-REDESIGN-97: interval chips, coloured calendar, selected day with its meals,
    /// averages and one column per week; meals keep edit and delete.
    var body: some View {
        let span = NativeHistoryDays.span(range, from: customFrom, to: customTo)
        let request = NativeNutritionPeriodReader.Request(store: store, start: span.start, end: span.end, entries: nutrition.entries)
        let snapshot = canonical.snapshot(for: request)
        let macros = request.enabled ? snapshot?.macroDays ?? [:] : localMacros
        let targets = HistoryGoals(snapshot: snapshot, canonical: request.enabled, local: health.goalTargets)
        let day = selectedDay.map { min(max($0, span.start), span.end) } ?? defaultDay(macros, start: span.start, end: span.end)
        let dayBar = NativeHistoryDays.average(macros, start: day, end: day, name: NativeHistoryDays.dayName(day))
        let mean = NativeHistoryDays.average(macros, start: span.start, end: span.end, name: "Media al giorno")
        let weeks = NativeHistoryDays.weeks(macros, start: span.start, end: span.end)
        let meals = NativeNutritionHistory.days(nutrition.entries).filter { NativeHealthWeek.calendar.isDate($0.date, inSameDayAs: day) }
        let pending = nutrition.entries.filter { !$0.confirmed && $0.deletionPending != true }
        LOForm {
            Section {
                LOSegmented(options: NativeHistoryRange.allCases.map { (title: $0.title, id: String($0.rawValue)) }, selection: Binding(
                    get: { range.title }, set: { title in range = NativeHistoryRange.allCases.first { $0.title == title } ?? .month; selectedDay = nil; selectedWeek = nil }),
                    identifierPrefix: "nutrition-range-")
                    .listRowBackground(Color.clear)
                    .listRowInsets(EdgeInsets())
            }.listRowBackground(NativeDesign.surface)
            if range == .custom {
                Section {
                    DatePicker("Dal", selection: $customFrom, displayedComponents: .date)
                    DatePicker("Al", selection: $customTo, displayedComponents: .date)
                }.listRowBackground(NativeDesign.surface)
            }
            if canonical.unavailable(request) {
                Section { Text("Dati del diario non disponibili. Scorri verso il basso per aggiornare.").font(.footnote).foregroundStyle(NativeDesign.secondary) }
            }
            Section {
                NativeNutritionCalendar(start: span.start, end: span.end, macros: macros, goal: targets.calories,
                                        selected: Binding(get: { day }, set: { selectedDay = $0 }))
                    .padding(.vertical, NativeDesign.Space.small)
            }.listRowBackground(NativeDesign.surface)
            Section {
                Button("Aggiungi alimento o integratore") {
                    selectedDay = day
                    addingMeal = true
                }
                .accessibilityIdentifier("nutrition-history-add")
                .sheet(isPresented: $addingMeal) {
                    NativeFoodQuickAddSheet(initialDate: day).loSheet()
                }
                detail(dayBar, targets: targets)
                Text(mealCount(meals))
                    .font(.footnote).foregroundStyle(NativeDesign.secondary)
            }.listRowBackground(NativeDesign.surface)
            ForEach(meals) { group in
                Section {
                    ForEach(group.entries) { entry in mealRow(entry) }
                } header: {
                    Text(group.date.formatted(date: .complete, time: .omitted))
                        .accessibilityIdentifier("nutrition-history-day-" + CivilDate.day(group.date))
                }.listRowBackground(NativeDesign.surface)
            }
            Section {
                detail(mean, targets: targets)
                Text("Giorni registrati " + String(mean.days) + " di " + String(NativeHistoryDays.days(span.start, span.end).count))
                    .font(.footnote).foregroundStyle(NativeDesign.secondary)
                    .accessibilityIdentifier("nutrition-range-days")
            }.listRowBackground(NativeDesign.surface)
            Section {
                HStack {
                    Text("Media per settimana").font(.headline)
                    Spacer()
                    legend("P", NativeDesign.macroProtein)
                    legend("C", NativeDesign.macroCarbohydrate)
                    legend("G", NativeDesign.macroFat)
                    if request.enabled { legend("Altra", NativeDesign.secondary) }
                }
                LOStackedColumns(columns: weeks.map(column), goal: targets.calories, selection: $selectedWeek, identifierPrefix: "nutrition-week-")
                    .padding(.vertical, NativeDesign.Space.small)
                if let week = weeks.first(where: { key($0) == selectedWeek }) { detail(week, targets: targets) }
            }.listRowBackground(NativeDesign.surface)
            if !pending.isEmpty {
                Section("Da completare") {
                    ForEach(pending) { entry in
                        HStack(spacing: NativeDesign.Space.medium) {
                            VStack(alignment: .leading, spacing: NativeDesign.Space.xxs) {
                                Text(entry.foodName ?? "Energia alimentare")
                                Text("Registrazione da completare").font(.footnote).foregroundStyle(NativeDesign.overGoal)
                            }
                            Spacer()
                            Button("Riprova") { retry(entry) }
                                .buttonStyle(LOGlassButtonStyle()).disabled(nutrition.busy)
                        }
                        Button("Modifica e riprova") { load(entry) }.disabled(nutrition.busy)
                    }
                }.listRowBackground(NativeDesign.surface)
            }
            if editing != nil {
                Section("Modifica quantità consumate") {
                    field("Proteine", text: $protein)
                    field("Carboidrati", text: $carbohydrate)
                    field("Grassi", text: $fat)
                    field("Fibre", text: $fibre)
                    HStack {
                        Text("Calorie")
                        Spacer()
                        Text(draft.map { NSDecimalNumber(decimal: $0.calories).stringValue + " kcal" } ?? "Valori non validi")
                            .accessibilityIdentifier("nutrition-calories-value")
                    }.accessibilityElement(children: .contain)
                    DatePicker("Data", selection: $date, displayedComponents: .date)
                    Button("Salva modifiche") {
                        guard let value = draft else { return }
                        Task {
                            if await nutrition.save(value, expectedRevision: expectedRevision) {
                                clear(); notice = "Registrazione salvata in Apple Salute."; await health.refresh()
                            }
                        }
                    }.disabled(nutrition.busy || draft == nil || draft?.calories == 0)
                    Button("Annulla modifica", action: clear)
                }.listRowBackground(NativeDesign.surface)
            }
            if nutrition.busy || notice != nil || nutrition.error != nil {
                Section {
                    if nutrition.busy { ProgressView("Salvataggio") }
                    if let notice { Text(notice).foregroundStyle(NativeDesign.secondary) }
                    if let error = nutrition.error { Text(error).foregroundStyle(NativeDesign.danger) }
                }.listRowBackground(NativeDesign.surface)
            }
        }.environment(\.timeZone, CivilDate.calendar.timeZone).modifier(NativeListAppearance()).navigationTitle("Cronologia").navigationBarTitleDisplayMode(.inline)
            .task(id: request) { await canonical.load(request, store: store) }
            .refreshable { await canonical.load(request, store: store) }
            .loDeleteMeal($deleting, entries: nutrition.entries, perform: remove)
            .toolbar { ToolbarItemGroup(placement: .keyboard) { Spacer()
                let fields = ["Proteine", "Carboidrati", "Grassi", "Fibre"]
                if let focusedField, let index = fields.firstIndex(of: focusedField), index + 1 < fields.count {
                    Button("Avanti") { self.focusedField = fields[index + 1] }
                }
                Button("Fine") { focusedField = nil }.accessibilityIdentifier("nutrition-keyboard-done") } }
    }
    private func mealCount(_ meals: [NativeNutritionHistory.Day]) -> String {
        let count = meals.first?.entries.filter(\.confirmed).count ?? 0
        return count == 0 ? "Nessun pasto registrato" : "Pasti " + String(count)
    }
    private func column(_ bar: NativeNutritionBar) -> LOStackedColumn {
        var segments = [LOSegment(id: "p", value: bar.protein * 4, color: NativeDesign.macroProtein),
                        LOSegment(id: "c", value: bar.carbohydrate * 4, color: NativeDesign.macroCarbohydrate),
                        LOSegment(id: "f", value: bar.fat * 9, color: NativeDesign.macroFat)]
        if bar.recordedCalories != nil {
            let energy = segments.map(\.value).reduce(0, +)
            if energy > bar.calories {
                // No exact energy split available: render a neutral declared total, not invented macro shares.
                segments = [LOSegment(id: "declared", value: bar.calories, color: NativeDesign.secondary)]
            } else if energy < bar.calories {
                segments.append(LOSegment(id: "other", value: bar.calories - energy, color: NativeDesign.secondary))
            }
        }
        return LOStackedColumn(id: key(bar), label: bar.label, segments: segments,
            accessibilityLabel: bar.name + ": " + (bar.days == 0 ? "nessun dato" : whole(bar.calories) + " kcal"))
    }
    @ViewBuilder private func mealRow(_ entry: NativeNutritionEntry) -> some View {
        if entry.deletionPending == true {
            VStack(alignment: .leading) {
                Text("Eliminazione da completare")
                Text(entry.date.formatted(date: .abbreviated, time: .omitted)).font(.footnote)
                Button("Riprova eliminazione") { remove(entry.id) }.disabled(nutrition.busy)
            }
        } else if entry.confirmed {
            Button { load(entry) } label: {
                VStack(alignment: .leading) {
                    if let name = entry.foodName { Text(name) }
                    if let quantity = entry.quantityDescription { Text(quantity).font(.footnote).foregroundStyle(.secondary) }
                    Text(entry.nutritionSummary).font(.footnote).foregroundStyle(.secondary)
                }
            }
            .swipeActions(allowsFullSwipe: false) { Button("Elimina") { deleting = entry.id }.tint(NativeDesign.swipeDelete).disabled(nutrition.busy) }
            .contextMenu { Button("Elimina registrazione", role: .destructive) { deleting = entry.id }.tint(NativeDesign.swipeDelete).disabled(nutrition.busy) }
        }
    }
    private func retry(_ entry: NativeNutritionEntry) {
        Task { if await nutrition.save(entry, retry: true) { if editing == entry.id { clear() }; await health.refresh() } }
    }
    private func legend(_ letter: String, _ color: Color) -> some View {
        HStack(spacing: NativeDesign.Space.xs) {
            Circle().fill(color).frame(width: NativeDesign.Space.small, height: NativeDesign.Space.small)
            Text(letter).font(.footnote.weight(.semibold)).foregroundStyle(NativeDesign.secondary)
        }.accessibilityHidden(true)
    }
    private func detail(_ bar: NativeNutritionBar, targets: HistoryGoals) -> some View {
        let over = targets.calories.map { bar.calories > $0 } ?? false
        let empty = bar.days == 0
        return VStack(alignment: .leading, spacing: NativeDesign.Space.small) {
            HStack(alignment: .firstTextBaseline) {
                Text(bar.name).font(.headline)
                Spacer()
                Text(empty ? "—" : whole(bar.calories)).font(.headline.weight(.bold)).monospacedDigit()
                    .foregroundStyle(over ? NativeDesign.overGoal : Color.primary)
                if let goal = targets.calories { Text("/ " + whole(goal) + " kcal").font(.footnote).foregroundStyle(NativeDesign.secondary).monospacedDigit() }
            }
            HStack(alignment: .top, spacing: NativeDesign.Space.medium) {
                LOMacroValue(title: "P", value: empty ? nil : bar.protein, goal: targets.protein, unit: "g", color: NativeDesign.macroProtein, identifier: "nutrition-detail-protein")
                LOMacroValue(title: "C", value: empty ? nil : bar.carbohydrate, goal: targets.carbohydrate, unit: "g", color: NativeDesign.macroCarbohydrate, identifier: "nutrition-detail-carbohydrate")
                LOMacroValue(title: "G", value: empty ? nil : bar.fat, goal: targets.fat, unit: "g", color: NativeDesign.macroFat, identifier: "nutrition-detail-fat")
            }
        }
        .accessibilityElement(children: .contain)
        .accessibilityIdentifier("nutrition-selected-detail")
    }
    private struct HistoryGoals {
        let calories: Double?, protein: Double?, carbohydrate: Double?, fat: Double?
        init(snapshot: NativeNutritionPeriodSnapshot?, canonical: Bool, local: NativeNutritionGoals.Targets?) {
            calories = canonical ? snapshot?.goal(.calories) : local?.calories
            protein = canonical ? snapshot?.goal(.protein) : local?.protein
            carbohydrate = canonical ? snapshot?.goal(.carbohydrate) : local?.carbohydrate
            fat = canonical ? snapshot?.goal(.fat) : local?.fat
        }
    }

    private func load(_ entry: NativeNutritionEntry) {
        editing = entry.id; expectedRevision = entry.revision
        protein = NSDecimalNumber(decimal: entry.protein).stringValue
        carbohydrate = NSDecimalNumber(decimal: entry.carbohydrate).stringValue
        fat = NSDecimalNumber(decimal: entry.fat).stringValue
        fibre = NSDecimalNumber(decimal: entry.fibre ?? 0).stringValue
        date = entry.date; notice = nil
    }

    private func remove(_ id: UUID) {
        Task {
            if await nutrition.delete(id) {
                if editing == id { clear() }
                notice = "Registrazione eliminata da LifeOS e Apple Salute."
                await health.refresh()
            }
        }
    }
    private func field(_ title: String, text: Binding<String>, unit: String = "g") -> some View {
        HStack { Text(title); TextField("0", text: text).focused($focusedField, equals: title).keyboardType(.decimalPad).multilineTextAlignment(.trailing).accessibilityLabel(title + (unit == "g" ? " in grammi" : " in kcal")).accessibilityIdentifier("nutrition-" + title); Text(unit).foregroundStyle(.secondary) }
    }
    private func clear() { draftID = UUID(); expectedRevision = nil; editing = nil; protein = ""; carbohydrate = ""; fat = ""; fibre = ""; date = Date() }
}
