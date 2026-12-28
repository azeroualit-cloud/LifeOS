import SwiftUI
import HealthKit

/// DASHBOARD-A-110: the parent places a separate add button above the card.
struct NativeNutritionQuickEntry: View {
    @EnvironmentObject private var health: NativeHealthStore
    @EnvironmentObject private var router: NativeRouter
    @ObservedObject private var nutrition = NativeNutritionUIFixture.current
    @EnvironmentObject private var store: NativeStore
    @Environment(\.scenePhase) private var scenePhase
    @State private var dailyPresentation = NativeDailyNutritionPresentation()
    @ObservedObject private var diarySync = NativeOnlineSync.shared
    private var canonicalMode: Bool { !store.isDemo && !NativeHealthLaunchPolicy.simulated && store.server != nil }
    private var currentSummary: NativeCanonicalNutritionDay? {
        canonicalMode ? dailyPresentation.current(for: refreshKey) : nil
    }
    private var refreshKey: NativeDailyNutritionKey {
        NativeDailyNutritionKey(origin: store.server, day: CivilDate.day(), entries: nutrition.entries, lastSync: diarySync.lastSync,
                                active: scenePhase == .active, syncing: store.syncing, signIn: store.needsSignIn,
                                enabled: canonicalMode, diaryLoaded: nutrition.loaded)
    }
    private var summaryStatus: String {
        guard canonicalMode else { return "kcal oggi" }
        switch dailyPresentation.status(for: refreshKey) {
        case .current: return "kcal oggi"
        case .pending: return "kcal in aggiornamento"
        case .waitingForDiary: return "kcal in attesa del diario"
        case .unavailable: return "kcal non disponibili"
        }
    }
    private func refreshSummary() async {
        let captured = refreshKey
        guard canonicalMode, captured.canRead else { return }
        let request = dailyPresentation.begin(captured)
        do {
            let result = try await store.readCanonicalNutritionDay(day: captured.day)
            guard !Task.isCancelled, canonicalMode else { return }
            dailyPresentation.accept(result, requested: captured, current: refreshKey, request: request)
        } catch {
            if !Task.isCancelled, canonicalMode {
                dailyPresentation.fail(requested: captured, current: refreshKey, request: request)
            }
        }
    }

    var body: some View {
        // NUTRITION-GOALS-93-2026-11-21: today's totals against the goals.
        let targets = health.goalTargets
        let kcal = canonicalMode ? currentSummary?.macros.calories.amount : health.todayCalories
        let goal = canonicalMode ? currentSummary?.macros.calories.goal : targets?.calories
        let kcalText = kcal.map { $0.formatted(.number.precision(.fractionLength(0))) } ?? "—"
        let goalText = goal.map { $0.formatted(.number.precision(.fractionLength(0))) }
        Button { router.tab = .health } label: {
            VStack(alignment: .leading, spacing: NativeDesign.Space.small) {
                DashboardTitle110(title: "Nutrizione", tint: NativeDesign.nutritionTitle)
                VStack(alignment: .leading, spacing: NativeDesign.Space.xs) {
                    Text(kcalText).font(.title.bold()).monospacedDigit().foregroundStyle(.primary)
                        .lineLimit(1).minimumScaleFactor(0.7)
                        .accessibilityIdentifier("home-nutrition-value")
                    Text(summaryStatus).font(.subheadline).foregroundStyle(NativeDesign.secondary)
                }
                Spacer(minLength: NativeDesign.Space.none)
                // CALORIE-CARD-FITIA-97: same Fitia colours as Salute (green reached, yellow still below).
                LOProgressBar(value: kcal ?? 0, total: goal, color: NativeCalorieBand.of(kcal, goal: goal).color, warnAbove: NativeNutritionLimits.calories)
                if let goalText {
                    Text("su " + goalText + " kcal").font(.footnote).foregroundStyle(NativeDesign.secondary).monospacedDigit().lineLimit(1).minimumScaleFactor(0.8)
                }
            }
            .padding(.horizontal, NativeDesign.Layout.cardInset).padding(.vertical, NativeDesign.Layout.cardInsetVertical)
            .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .topLeading)
            .modifier(NativeSurface())
            .contentShape(Rectangle())
        }
        .buttonStyle(NativePressStyle())
        .accessibilityAddTraits(.isButton)
        .accessibilityLabel("Nutrizione, calorie di oggi " + (kcal == nil ? (canonicalMode ? summaryStatus : "nessun dato") : kcalText) + (goalText.map { " di " + $0 } ?? ""))
        .accessibilityIdentifier("home-nutrition")
        .task { await NativeGenericFood.preload() }
        .task(id: refreshKey) { await refreshSummary() }
    }
}

/// One identity survives write failure/retry; dismissal happens only after confirmation.
struct NativeNutritionQuickSheet: View {
    @Environment(\.dismiss) private var dismiss
    @Environment(\.dynamicTypeSize) private var typeSize
    @EnvironmentObject private var health: NativeHealthStore
    @ObservedObject private var nutrition = NativeNutritionUIFixture.current
    var onSaved: () -> Void = {}
    @State private var id = UUID()
    @State private var protein = ""
    @State private var carbohydrate = ""
    @State private var fat = ""
    @State private var fibre = ""
    @State private var date: Date
    @State private var dateSelection: Date
    @State private var showingHistory = false
    @State private var showingDate = false
    @State private var showingCatalog = false
    @State private var selectedFood: NativeGenericFood?
    @State private var portionGrams = "100"
    @State private var weighedWithBone = false
    /// Selected natural unit; nil means grams/ml (FOOD-CATALOG-92).
    @State private var pieceName: String?
    @FocusState private var focus: Field?
    init(initialDate: Date = .now, initialFood: NativeGenericFood? = nil, onSaved: @escaping () -> Void = {}) {
        let calendar = CivilDate.calendar
        let now = Date()
        let date = calendar.isDate(initialDate, inSameDayAs: now) ? now : initialDate
        self._date = State(initialValue: date)
        self._dateSelection = State(initialValue: date)
        self.onSaved = onSaved
        if let food = initialFood {
            // Same defaults as choosing the food from the catalog.
            let piece = food.family == .supplement ? nil : food.servingChoices?.first?.name
            self._selectedFood = State(initialValue: food)
            self._pieceName = State(initialValue: piece)
            self._portionGrams = State(initialValue: piece != nil ? "1" : food.defaultQuantity.map { NSDecimalNumber(decimal: $0).stringValue } ?? (food.cocktail == nil && food.family != .supplement ? "100" : "1"))
        }
    }

    private enum Field: Hashable { case protein, carbohydrate, fat, fibre, portion }
    private var selectedPiece: NativeGenericFood.Piece? {
        guard let pieceName else { return nil }
        return selectedFood?.servingChoices?.first { $0.name == pieceName }
    }
    private var pending: NativeNutritionEntry? { nutrition.entries.first { $0.id == id && !$0.confirmed } }
    private var blocked: Bool { nutrition.entries.contains { ($0.id != id && !$0.confirmed) || $0.deletionPending == true } }
    private var draft: NativeNutritionEntry? {
        if let selectedFood {
            guard let quantity = NativeNutritionEntry.grams(portionGrams), quantity <= 9999 else { return nil }
            if let piece = selectedPiece {
                guard quantity <= 99 else { return nil }
                return selectedFood.portion(id: id, date: date, grams: quantity * piece.grams)
            }
            return selectedFood.portion(id: id, date: date, grams: quantity, weighedWithBone: weighedWithBone)
        }
        guard let p = NativeNutritionEntry.grams(protein), let c = NativeNutritionEntry.grams(carbohydrate), let f = NativeNutritionEntry.grams(fat), let fi = NativeNutritionEntry.grams(fibre) else { return nil }
        return .direct(id: id, date: date, protein: p, carbohydrate: c, fat: f, fibre: fi)
    }
    var body: some View {
        VStack(spacing: NativeDesign.Space.none) {
            HStack(alignment: typeSize.isAccessibilitySize ? .top : .center) {
                Text(selectedFood?.name ?? "Aggiungi nutrienti").font(.title.bold()).lineLimit(2).accessibilityAddTraits(.isHeader)
                    .onTapGesture { focus = nil }
                    .accessibilityAction(named: Text("Nascondi tastiera")) { focus = nil }
                Spacer(minLength: NativeDesign.Space.small)
                Button { dismiss() } label: {
                    Image(systemName: "xmark").frame(width: NativeDesign.Layout.touchTarget, height: NativeDesign.Layout.touchTarget)
                        .background(NativeDesign.nutritionInput, in: Circle())
                }.buttonStyle(NativePressStyle()).disabled(nutrition.busy).accessibilityLabel("Chiudi").accessibilityIdentifier("quick-nutrition-close")
            }.padding(.horizontal, NativeDesign.Layout.screenInset).padding(.top, typeSize.isAccessibilitySize ? NativeDesign.Space.small : NativeDesign.Space.large)
            if !typeSize.isAccessibilitySize && selectedFood == nil {
                catalogButton
                    .padding(.horizontal, NativeDesign.Layout.screenInset)
                    .padding(.top, NativeDesign.Space.small)
            }
            ScrollView {
                VStack(alignment: .leading, spacing: NativeDesign.Space.medium) {
                    if typeSize.isAccessibilitySize && selectedFood == nil { catalogButton }
                    if let selectedFood {
                        VStack(alignment: .leading, spacing: NativeDesign.Space.xs) {
                            HStack {
                                if let detail = selectedFood.displayDetail {
                                    Text(detail).font(.subheadline).foregroundStyle(.secondary)
                                    Spacer(minLength: NativeDesign.Space.small)
                                }
                                Button { focus = nil; showingCatalog = true } label: { Text("Cambia alimento").font(.subheadline.weight(.semibold)) }
                                    .disabled(nutrition.busy || pending != nil).accessibilityIdentifier("quick-nutrition-catalog")
                            }
                            if let note = selectedFood.dataNote { Text(note).font(.footnote).foregroundStyle(.secondary) }
                            if let source = selectedFood.sourceURL, let url = URL(string: source), url.scheme == "https" {
                                Link(selectedFood.isCommunitySourced ? "Open Food Facts · scheda prodotto" : "Scheda prodotto", destination: url).font(.footnote).accessibilityIdentifier("nutrition-product-source")
                            }
                            if selectedFood.isCommunitySourced, let license = URL(string: "https://opendatacommons.org/licenses/odbl/1.0/") {
                                Link("Database Open Food Facts · licenza ODbL", destination: license).font(.footnote).accessibilityIdentifier("nutrition-source-license")
                            }
                        }
                        // FOOD-DB-RESET-2026-11-25: cooking and skin as visible choices, then bone weighing.
                        let siblings = NativeFoodVariants.siblings(of: selectedFood, in: NativeFoodVariants.pool())
                        ForEach(NativeFoodVariants.axes(siblings)) { axis in
                            Picker(axis.name, selection: Binding(get: { selectedFood.variant?[axis.name] ?? "" }, set: { value in
                                guard let next = NativeFoodVariants.pick(siblings, from: selectedFood, axis: axis.name, value: value) else { return }
                                self.selectedFood = next
                                if next.boneInEdiblePercent == nil { weighedWithBone = false }
                            })) {
                                ForEach(axis.values, id: \.self) { Text($0).tag($0) }
                            }
                            .pickerStyle(.segmented)
                            .accessibilityIdentifier("quick-nutrition-variant-" + axis.name)
                            .disabled(nutrition.busy || pending != nil)
                        }
                        if selectedFood.boneInEdiblePercent != nil {
                            Picker("Pesatura", selection: $weighedWithBone) {
                                Text("Senza osso").tag(false)
                                Text("Con osso").tag(true)
                            }
                            .pickerStyle(.segmented)
                            .accessibilityIdentifier("quick-nutrition-weighing")
                            .disabled(nutrition.busy || pending != nil)
                        }
                        if let pieces = selectedFood.servingChoices, !pieces.isEmpty, selectedFood.family != .supplement {
                            Picker("Unità", selection: Binding(get: { pieceName }, set: { name in
                                if name == nil, let piece = selectedPiece, let count = NativeNutritionEntry.grams(portionGrams) {
                                    portionGrams = NSDecimalNumber(decimal: count * piece.grams).stringValue
                                } else if pieceName == nil {
                                    portionGrams = "1"
                                }
                                pieceName = name
                                weighedWithBone = false
                            })) {
                                Text(selectedFood.quantityUnit == .millilitre ? "Millilitri" : "Grammi").tag(String?.none)
                                ForEach(pieces) { piece in
                                    Text(piece.name.prefix(1).uppercased() + piece.name.dropFirst() + " (" + NSDecimalNumber(decimal: piece.grams).stringValue + " g)").tag(Optional(piece.name))
                                }
                            }
                            .pickerStyle(.menu)
                            .accessibilityIdentifier("quick-nutrition-unit")
                            .disabled(nutrition.busy || pending != nil)
                        }
                        if let piece = selectedPiece {
                            if let total = draft?.portionGrams {
                                Text("Parte commestibile stimata: \(NSDecimalNumber(decimal: total).stringValue) g")
                                    .font(.footnote).foregroundStyle(.secondary)
                            }
                            grams("Pezzi", text: $portionGrams, field: .portion, unit: piece.name)
                                .disabled(nutrition.busy || pending != nil)
                        } else {
                            grams(selectedFood.family == .supplement ? selectedFood.quantityUnit.quantityTitle : selectedFood.cocktail == nil ? "Porzione" : "Bicchieri", text: $portionGrams,
                                  field: .portion, unit: selectedFood.cocktail == nil && (selectedFood.family != .supplement || selectedFood.quantityUnit.isMassOrVolume) ? (selectedFood.quantityUnit == .millilitre ? "ml" : "g") : nil)
                                .disabled(nutrition.busy || pending != nil)
                            if selectedFood.cocktail == nil && selectedFood.family != .supplement {
                                HStack(spacing: NativeDesign.Space.xs) {
                                    ForEach(["50", "100", "150", "200"], id: \.self) { value in
                                        Button { portionGrams = value } label: {
                                            Text(value).font(.subheadline).frame(maxWidth: .infinity, minHeight: NativeDesign.Layout.touchTarget)
                                                .loNutritionField()
                                                .overlay(RoundedRectangle(cornerRadius: NativeDesign.controlRadius).stroke(portionGrams == value ? NativeDesign.nutritionFill : .clear, lineWidth: 1.5))
                                        }.buttonStyle(NativePressStyle()).disabled(nutrition.busy || pending != nil)
                                            .accessibilityLabel(value + (selectedFood.quantityUnit == .millilitre ? " millilitri" : " grammi"))
                                    }
                                }
                            }
                        }
                        if let draft {
                            if let recipe = selectedFood.cocktail, let alcohol = draft.alcoholGrams, let units = draft.standardDrinks {
                                let precision = Decimal.FormatStyle().precision(.fractionLength(0...1))
                                Text("≈ \(alcohol.formatted(precision)) g di alcol · \(units.formatted(precision)) UA")
                                    .font(.subheadline.weight(.semibold))
                                    .accessibilityIdentifier("quick-nutrition-alcohol")
                                Text("Bicchiere da circa \(recipe.volumeML) ml · 1 UA = 12 g")
                                    .font(.footnote).foregroundStyle(.secondary)
                            }
                            if weighedWithBone, let edible = draft.portionGrams {
                                Text("Parte edibile stimata: \(NSDecimalNumber(decimal: edible).doubleValue.formatted(.number.precision(.fractionLength(0)))) g")
                                    .font(.footnote).foregroundStyle(.secondary)
                            }
                            DisclosureGroup("Micronutrienti") { activeNutrients(draft).padding(.top, NativeDesign.Space.xs) }
                                .accessibilityIdentifier("quick-nutrition-micronutrients")
                            if let caffeine = draft.nutrientValues?["caffeine"]?.amount {
                                Text("Caffeina: \(NSDecimalNumber(decimal: caffeine)) mg").font(.subheadline)
                            }
                            if draft.nutritionNotDeclared == true {
                                Text("Energia e macronutrienti non dichiarati: non inviati ad Apple Salute").font(.footnote).foregroundStyle(.secondary)
                            } else {
                                LazyVGrid(columns: Array(repeating: GridItem(.flexible(), spacing: NativeDesign.Space.xs), count: typeSize.isAccessibilitySize ? 2 : 4), spacing: NativeDesign.Space.xs) {
                                    macroTile("Proteine", NSDecimalNumber(decimal: draft.protein).doubleValue)
                                    macroTile("Carboidrati", NSDecimalNumber(decimal: draft.carbohydrate).doubleValue)
                                    macroTile("Grassi", NSDecimalNumber(decimal: draft.fat).doubleValue)
                                    macroTile("Fibre", draft.fibre.map { NSDecimalNumber(decimal: $0).doubleValue })
                                }.accessibilityElement(children: .contain)
                            }
                        }
                        Button("Inserisci nutrienti a mano") { self.selectedFood = nil; focus = nil }
                            .frame(minHeight: NativeDesign.Layout.touchTarget)
                            .disabled(nutrition.busy || pending != nil)
                    } else {
                        Text("Quantità consumate").font(.subheadline).foregroundStyle(.secondary)
                        LazyVGrid(columns: Array(repeating: GridItem(.flexible(), spacing: NativeDesign.Space.medium), count: typeSize.isAccessibilitySize ? 1 : 2), spacing: NativeDesign.Space.medium) {
                            grams("Proteine", text: $protein, field: .protein)
                            grams("Carboidrati", text: $carbohydrate, field: .carbohydrate)
                            grams("Grassi", text: $fat, field: .fat)
                            grams("Fibre", text: $fibre, field: .fibre)
                        }.disabled(nutrition.busy || pending != nil)
                    }
                    HStack(alignment: .firstTextBaseline) {
                        VStack(alignment: .leading, spacing: NativeDesign.Space.xs) {
                            Text("Calorie").font(.headline)
                            Text(selectedFood == nil ? "Calcolate automaticamente" : "Dalla porzione selezionata").font(.footnote).foregroundStyle(.secondary)
                        }
                        Spacer(minLength: NativeDesign.Space.small)
                        Text(draft.map { $0.nutritionNotDeclared == true ? "Non dichiarate" : NSDecimalNumber(decimal: $0.calories).doubleValue.formatted(.number.precision(.fractionLength(0...1))) + " kcal" } ?? (allZero ? "0 kcal" : "Valori non validi"))
                            .font(.title.bold()).monospacedDigit().accessibilityIdentifier("quick-nutrition-calories")
                    }.accessibilityElement(children: .contain).accessibilityIdentifier("quick-nutrition-calorie-summary")
                    Divider()
                    HStack {
                        Text("Data")
                        Spacer()
                        Button {
                            focus = nil
                            dateSelection = date
                            showingDate = true
                        } label: {
                            Label(CivilDate.calendar.isDateInToday(date) ? "Oggi" : CivilDate.diaryDate(date), systemImage: "calendar")
                                .padding(.horizontal, NativeDesign.Space.medium).frame(minHeight: NativeDesign.Layout.touchTarget)
                                .loNutritionField()
                        }.buttonStyle(NativePressStyle()).disabled(nutrition.busy || pending != nil)
                            .accessibilityLabel("Data").accessibilityValue(CivilDate.diaryDate(date))
                            .accessibilityIdentifier("quick-nutrition-date")
                    }
                    if blocked {
                        Button("Completa la registrazione in sospeso dalla cronologia") { focus = nil; showingHistory = true }
                            .frame(minHeight: NativeDesign.Layout.touchTarget)
                    }
                }.padding(.horizontal, NativeDesign.Layout.screenInset).padding(.vertical, NativeDesign.Space.medium)
            }.clipped().scrollDismissesKeyboard(.interactively).accessibilityIdentifier("quick-nutrition-scroll")
        }
        .toolbar(.hidden, for: .navigationBar)
        .background(NativeDesign.nutritionCanvas)
        .safeAreaInset(edge: .bottom, spacing: NativeDesign.Space.none) {
            VStack(alignment: .leading, spacing: NativeDesign.Space.small) {
                if let error = nutrition.error {
                    Text(error).font(.subheadline).foregroundStyle(.red).accessibilityIdentifier("quick-nutrition-error")
                }
                Button(action: save) {
                    HStack {
                        if nutrition.busy { ProgressView().accessibilityLabel("Salvataggio") }
                        Text(pending != nil ? "Riprova" : (selectedFood != nil ? draft.flatMap { $0.nutritionNotDeclared == true ? nil : "Aggiungi · " + NSDecimalNumber(decimal: $0.calories).doubleValue.formatted(.number.precision(.fractionLength(0))) + " kcal" } ?? "Aggiungi" : "Aggiungi")).font(.headline)
                    // The sheet draws this a few percent smaller than its layout (42 pt measured for 44,
                    // candidate 94): keep a margin so the save button stays at least 44 pt.
                    }.frame(maxWidth: .infinity, minHeight: NativeDesign.Layout.touchTarget + NativeDesign.Space.small)
                }.buttonStyle(NativeCompactPrimaryButtonStyle(readableDisabled: true))
                    .disabled(nutrition.busy || blocked || (pending ?? draft) == nil)
                    .accessibilityIdentifier("quick-nutrition-save")
            }
            .padding(.horizontal, NativeDesign.Layout.screenInset).padding(.vertical, NativeDesign.Space.small)
            .background(NativeDesign.nutritionCanvas)
            .accessibilityElement(children: .contain).accessibilityIdentifier("quick-nutrition-footer")
        }
        .sheet(isPresented: $showingDate) {
            dateSheet
        }
        // REVIEW-95B «Macro a mano»: opened without a food, the number pad is ready on Proteine (2×2 grid).
        .task {
            guard !typeSize.isAccessibilitySize else { return }
            try? await Task.sleep(nanoseconds: 450_000_000)
            // Alimento già scelto (tap su +): tastiera subito sulla quantità.
            focus = selectedFood == nil ? .protein : .portion
        }
        .onChange(of: showingCatalog) { _, open in
            // Scelto un alimento dal catalogo: tastiera sulla quantità appena si richiude il catalogo.
            guard !open, selectedFood != nil, !typeSize.isAccessibilitySize else { return }
            Task { try? await Task.sleep(nanoseconds: 350_000_000); focus = .portion }
        }
        .sheet(isPresented: $showingCatalog) {
            NavigationStack {
                NativeFoodPicker { food in
                    selectedFood = food
                    // Foods eaten by the piece open on their first natural unit.
                    pieceName = food.family == .supplement ? nil : food.servingChoices?.first?.name
                    portionGrams = pieceName != nil ? "1" : food.defaultQuantity.map { NSDecimalNumber(decimal: $0).stringValue } ?? (food.cocktail == nil && food.family != .supplement ? "100" : "1")
                    weighedWithBone = false
                }
            }
        }
        .sheet(isPresented: $showingHistory) { NavigationStack { NativeNutritionScreen().toolbar { DoneButton() } }.loSheet() }
        .presentationDetents(typeSize.isAccessibilitySize ? [.large] : [.fraction(0.72), .large])
        .loSheet()
        .presentationContentInteraction(.scrolls)
        .interactiveDismissDisabled(nutrition.busy || pending != nil)
    }
    private var catalogButton: some View {
        Button {
            focus = nil
            showingCatalog = true
        } label: {
            Label("Cerca alimento", systemImage: "magnifyingglass")
                .foregroundStyle(Color.primary)
                .padding(.horizontal, NativeDesign.Space.medium)
                .frame(maxWidth: .infinity, minHeight: NativeDesign.Layout.touchTarget, alignment: .leading)
                .loNutritionField()
        }
        .buttonStyle(NativePressStyle())
        .disabled(nutrition.busy || pending != nil)
        .accessibilityIdentifier("quick-nutrition-catalog")
    }

    private var dateSheet: some View {
        NavigationStack {
            ScrollView {
                DatePicker("Data", selection: $dateSelection, displayedComponents: .date)
                    .datePickerStyle(.graphical)
                    .environment(\.timeZone, CivilDate.calendar.timeZone)
                    .labelsHidden()
                    .frame(maxWidth: .infinity)
                    .padding(NativeDesign.Space.large)
            }
            .navigationTitle("Data")
            .navigationBarTitleDisplayMode(.inline)
            .toolbar {
                ToolbarItem(placement: .cancellationAction) {
                    Button("Annulla") { showingDate = false }
                }
                ToolbarItem(placement: .confirmationAction) {
                    Button("Fine") {
                        date = dateSelection
                        showingDate = false
                    }.accessibilityIdentifier("quick-nutrition-date-done")
                }
            }
        }
        .tint(NativeDesign.calendarAccent)
        .presentationDetents(typeSize.isAccessibilitySize ? [.large] : [.height(NativeDesign.Layout.datePickerSheetHeight), .large])
        .loSheet()
    }

    private var allZero: Bool {
        selectedFood == nil && [protein, carbohydrate, fat, fibre].allSatisfy { NativeNutritionEntry.grams($0) == 0 }
    }
    private func activeNutrients(_ entry: NativeNutritionEntry) -> some View {
        VStack(alignment: .leading, spacing: NativeDesign.Space.xs) {
            ForEach(NativeTrackedNutrient.micronutrients + [.ala, .epa, .dha]) { nutrient in
                let key = nutrient == .folate ? "folateMass" : nutrient.rawValue
                if let value = entry.nutrientValues?[key] ?? (nutrient == .folate ? entry.nutrientValues?["folate"] : nil) {
                    Text(nutrient.title + ": " + NSDecimalNumber(decimal: value.amount).doubleValue.formatted(.number.precision(.fractionLength(0...2))) + " " + nutrient.unit)
                        .font(.footnote).foregroundStyle(.secondary)
                        .accessibilityIdentifier("quick-nutrition-nutrient-" + nutrient.rawValue)
                }
            }
        }
    }

    private func macroTile(_ title: String, _ value: Double?) -> some View {
        VStack(alignment: .leading, spacing: NativeDesign.Space.xxs) {
            Text(title).font(LOReadingStyle.detail).foregroundStyle(.secondary).lineLimit(1).minimumScaleFactor(0.7)
            Text(value.map { $0.formatted(.number.precision(.fractionLength(0...1))) + " g" } ?? "—").font(.headline).monospacedDigit()
        }
        .frame(maxWidth: .infinity, alignment: .leading).padding(NativeDesign.Space.xs)
        .loNutritionField()
        .accessibilityElement(children: .combine)
    }
    private func grams(_ title: String, text: Binding<String>, field: Field, unit: String? = "g") -> some View {
        VStack(alignment: .leading, spacing: NativeDesign.Space.xs) {
            Text(title).font(.footnote).foregroundStyle(.secondary)
            HStack {
                TextField("0", text: text, prompt: typeSize.isAccessibilitySize ? nil : Text("0").foregroundStyle(NativeDesign.secondary)).keyboardType(.decimalPad).focused($focus, equals: field)
                    // Il valore di partenza (es. 100) si seleziona da solo: si scrive subito sopra.
                    .onReceive(NotificationCenter.default.publisher(for: UITextField.textDidBeginEditingNotification)) { note in
                        guard let field = note.object as? UITextField else { return }
                        DispatchQueue.main.async { field.selectAll(nil) }
                    }
                    .font(.title.weight(.semibold)).frame(minHeight: NativeDesign.Layout.nutritionInputLine)
                    .accessibilityLabel(unit == nil ? title : unit == "ml" ? title + " in millilitri" : unit == "g" ? title + " in grammi" : title + ", " + (unit ?? "")).accessibilityIdentifier("quick-nutrition-" + title)
                if let unit { Text(unit).foregroundStyle(.secondary) }
            }
        }.padding(NativeDesign.Space.small).frame(minHeight: NativeDesign.Layout.nutritionFieldHeight)
            .loNutritionField()
            .contentShape(Rectangle()).onTapGesture { focus = field }
    }
    private func save() {
        guard let value = pending ?? draft, !nutrition.busy, !blocked else { return }
        let retry = pending != nil
        focus = nil
        Task {
            if await nutrition.save(value, retry: retry) {
                onSaved(); dismiss()
                await health.refresh()
            }
        }
    }
}
