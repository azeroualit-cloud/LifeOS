import SwiftUI

struct NativePersonalFoodEditor: View {
    @Environment(\.dismiss) private var dismiss
    @State private var identifier = "personal-" + UUID().uuidString
    @State private var name = ""
    @State private var brand = ""
    @State private var caffeine = ""
    @State private var nutritionNotDeclared = false
    @State private var unit: NativeSupplementUnit = .capsule
    /// FOOD-QUICK-ADD: the dose recorded by the + and used in stacks (capsules, tablets, g or ml).
    @State private var dose = ""
    @State private var family: NativeGenericFood.Family = .meal
    @State private var energy = ""
    @State private var protein = ""
    @State private var carbs = ""
    @State private var fat = ""
    @State private var fibre = ""
    @State private var micronutrients: [NativeTrackedNutrient: String] = [:]
    let original: NativeGenericFood?
    let save: (NativeGenericFood) -> Void
    /// FOOD-IMPORT-APP-105 (Nas 13/12): a new food can also come from an AI answer, like «Importa» on the site.
    var importNames: [String] = []
    var onImport: (([NativeGenericFood]) -> Bool)? = nil
    @State private var importing = false
    @State private var imported = false

    init(original: NativeGenericFood? = nil, initialFamily: NativeGenericFood.Family = .meal, importNames: [String] = [],
         onImport: (([NativeGenericFood]) -> Bool)? = nil, save: @escaping (NativeGenericFood) -> Void) {
        self.original = original
        self.save = save
        self.importNames = importNames
        self.onImport = onImport
        _family = State(initialValue: initialFamily)
        guard let original else { return }
        _identifier = State(initialValue: original.id)
        _name = State(initialValue: original.name)
        _brand = State(initialValue: original.brand ?? "")
        _nutritionNotDeclared = State(initialValue: original.nutritionNotDeclared == true)
        _family = State(initialValue: original.family)
        _unit = State(initialValue: original.quantityUnit)
        _dose = State(initialValue: original.family == .supplement ? original.defaultQuantity.map { NSDecimalNumber(decimal: $0).stringValue } ?? "" : "")
        let divisor = original.basisDivisor
        func text(_ value: Decimal) -> String { NSDecimalNumber(decimal: value / divisor).stringValue }
        _energy = State(initialValue: text(original.calories))
        _protein = State(initialValue: text(original.protein))
        _carbs = State(initialValue: text(original.carbohydrate))
        _fat = State(initialValue: text(original.fat))
        _fibre = State(initialValue: original.fibre.map(text) ?? "")
        var values: [NativeTrackedNutrient: String] = [:]
        for nutrient in NativeTrackedNutrient.micronutrients + [.ala, .epa, .dha] {
            let key = nutrient == .folate ? "folateMass" : nutrient.rawValue
            if let amount = (original.nutrientValues?[key] ?? (nutrient == .folate ? original.nutrientValues?["folate"] : nil))?.amount { values[nutrient] = text(amount) }
        }
        _micronutrients = State(initialValue: values)
        _caffeine = State(initialValue: original.nutrientValues?["caffeine"].map { text($0.amount) } ?? "")
    }

    var body: some View {
        LOForm {
            Section {
                TextField("Nome", text: $name).accessibilityIdentifier("personal-food-name")
                TextField("Marca, facoltativa", text: $brand).accessibilityIdentifier("personal-food-brand")
                Picker("Famiglia", selection: $family) {
                    ForEach(NativeGenericFood.Family.allCases) { family in
                        Text(family.icon + " " + family.title).tag(family)
                    }
                }
                .accessibilityIdentifier("personal-food-family")
            } header: {
                // FOOD-IMPORT-APP-105: in the header, so the fields keep their place (no extra row above them).
                HStack {
                    Text("Alimento")
                    Spacer(minLength: NativeDesign.Space.small)
                    if original == nil, onImport != nil {
                        Button { importing = true } label: { Label("Importa con l'AI", systemImage: "square.and.arrow.down") }
                            .textCase(nil).accessibilityIdentifier("personal-food-import")
                    }
                }
            } footer: {
                // FOOD-DUPLICATE-WARN-105: warns while typing, before saving, when the name looks like a food already there.
                if !duplicates.isEmpty {
                    Label("Forse c'è già: " + duplicates.prefix(3).joined(separator: ", "), systemImage: "exclamationmark.triangle")
                        .foregroundStyle(NativeDesign.warning).accessibilityIdentifier("personal-food-duplicate")
                }
            }.listRowBackground(NativeDesign.surface)
            Section {
                Toggle("Energia e macro non dichiarati", isOn: $nutritionNotDeclared)
            }.listRowBackground(NativeDesign.surface)
            if family == .supplement {
                Section("Formato integratore") {
                    Picker("Unità", selection: $unit) {
                        ForEach(unit == .legacyServing ? NativeSupplementUnit.editable + [.legacyServing] : NativeSupplementUnit.editable) { value in
                            Text(value.title).tag(value)
                        }
                    }.accessibilityIdentifier("personal-food-unit")
                    LabeledContent("Dose abituale") {
                        HStack(spacing: NativeDesign.Space.xs) {
                            TextField(unit.isMassOrVolume ? "5" : "1", text: $dose).keyboardType(.decimalPad).multilineTextAlignment(.trailing)
                                .accessibilityIdentifier("personal-food-dose")
                            Text(unit == .millilitre ? "ml" : unit == .gram ? "g" : unit.quantityTitle.lowercased()).foregroundStyle(NativeDesign.secondary)
                        }
                    }
                    if unit == .legacyServing {
                        Text("Questa voce precedente conserva i valori per dose. Scegli capsule, compresse o grammi e verifica i valori prima di salvare.")
                            .font(.footnote).foregroundStyle(.secondary)
                    }
                }.listRowBackground(NativeDesign.surface)
            }
            Section(family == .supplement ? "Valori per " + unit.basisTitle : "Valori per " + (original?.cocktail != nil ? "bicchiere" : original?.measurementBasis == "ml" ? "100 ml" : "100 g")) {
                if nutritionNotDeclared {
                    Text("Energia e macro non disponibili: non verranno inviati ad Apple Salute.").font(.footnote).foregroundStyle(.secondary)
                } else {
                amount("Calorie (kcal)", text: $energy).accessibilityIdentifier("personal-food-energy")
                amount("Proteine (g)", text: $protein).accessibilityIdentifier("personal-food-protein")
                amount("Carboidrati (g)", text: $carbs).accessibilityIdentifier("personal-food-carbs")
                amount("Grassi (g)", text: $fat).accessibilityIdentifier("personal-food-fat")
                amount("Fibre (g), facoltative", text: $fibre)
                }
                if family == .supplement { amount("Caffeina (mg), facoltativa", text: $caffeine) }
            }.listRowBackground(NativeDesign.surface)
            if let note = original?.dataNote {
                Section { Text(note).font(.footnote).foregroundStyle(.secondary) }.listRowBackground(NativeDesign.surface)
            }
            Section {
                DisclosureGroup("Micronutrienti e omega-3, facoltativi") {
                    ForEach(NativeTrackedNutrient.micronutrients + [.ala, .epa, .dha]) { nutrient in
                        amount(nutrient.title + " (" + nutrient.unit + ")", text: Binding(
                            get: { micronutrients[nutrient] ?? "" },
                            set: { micronutrients[nutrient] = $0 }
                        ))
                    }
                }
            } footer: {
                Text("I valori facoltativi vuoti restano non disponibili.")
            }.listRowBackground(NativeDesign.surface)
        }
        .onChange(of: family) { _, value in
            if value == .supplement && unit == .millilitre { unit = .capsule }
        }
        .scrollContentBackground(.hidden)
        .scrollDismissesKeyboard(.interactively)
        .background(NativeDesign.nutritionCanvas)
        .sheet(isPresented: $importing, onDismiss: { if imported { dismiss() } }) {
            NativeFoodImportSheet(existing: importNames) { added in
                guard let onImport, onImport(added) else { return false }
                imported = true
                return true
            }
        }
        .navigationTitle(original == nil ? "Nuovo alimento" : "Modifica alimento")
        .navigationBarTitleDisplayMode(.inline)
        .toolbar {
            ToolbarItem(placement: .cancellationAction) {
                NativeSheetCancel { dismiss() }
            }
            ToolbarItem(placement: .confirmationAction) {
                NativeSheetConfirm { if let food { save(food) } }
                    .disabled(food == nil)
                    .accessibilityIdentifier("personal-food-save")
            }
        }
    }

    private var duplicates: [String] {
        let title = name.trimmingCharacters(in: .whitespacesAndNewlines)
        guard title.count >= 3 else { return [] }
        return NativeFoodImport.similar(title, in: importNames.filter { $0 != original?.name })
    }

    private func amount(_ label: String, text: Binding<String>) -> some View {
        LabeledContent(label) {
            TextField("0", text: text)
                .keyboardType(.decimalPad)
                .multilineTextAlignment(.trailing)
                .accessibilityLabel(label)
        }
    }

    private var food: NativeGenericFood? {
        let title = name.trimmingCharacters(in: .whitespacesAndNewlines)
        let unknown = nutritionNotDeclared
        guard !title.isEmpty, title.count <= 120, brand.count <= 120,
              let calories = NativeNutritionEntry.grams(energy), calories >= 0, calories <= 1000,
              (unknown || !protein.isEmpty), let protein = NativeNutritionEntry.grams(protein),
              (unknown || !carbs.isEmpty), let carbs = NativeNutritionEntry.grams(carbs),
              (unknown || !fat.isEmpty), let fat = NativeNutritionEntry.grams(fat),
              protein <= 100, carbs <= 100, fat <= 100,
              let fibreValue = NativeNutritionEntry.grams(fibre), fibreValue <= 100 else { return nil }
        let verifiedZero = original?.zeroEnergyLabelVerified == true && original?.calories == calories * (family == .supplement && !unit.isMassOrVolume ? 100 : 1)
            && original?.protein == protein && original?.carbohydrate == carbs && original?.fat == fat
        guard unknown || verifiedZero || calories > 0 || (protein == 0 && carbs == 0 && fat == 0 && fibreValue == 0) else { return nil }
        let editableKeys = Set((NativeTrackedNutrient.micronutrients + [.ala, .epa, .dha]).map { $0 == .folate ? "folateMass" : $0.rawValue })
        // FOLATE-KEY-2026-11-27: «folate» from the server is the same value as «folateMass»: never keep both.
        var nutrients = (original?.nutrientValues ?? [:]).filter { !editableKeys.contains($0.key) && $0.key != "folate" }
        let factor: Decimal = family == .supplement && !unit.isMassOrVolume ? 100 : 1
        if family == .supplement { nutrients.removeValue(forKey: "caffeine") }
        if family == .supplement, !caffeine.isEmpty {
            guard let value = NativeNutritionEntry.grams(caffeine), value <= 10000 else { return nil }
            nutrients["caffeine"] = .init(amount: value * factor, estimateSource: nil)
        }
        for (nutrient, raw) in micronutrients where !raw.isEmpty {
            guard let value = NativeNutritionEntry.grams(raw), value <= 100_000_000 else { return nil }
            let key = nutrient == .folate ? "folateMass" : nutrient.rawValue
            let amount = value * factor
            let previous = original?.nutrientValues?[key]
            nutrients[key] = .init(amount: amount, estimateSource: previous?.amount == amount ? previous?.estimateSource : nil)
        }
        var bounds = original?.estimatedMacroBounds
        if let original {
            let values: [(String, Decimal, Decimal)] = [("calories", calories * factor, original.calories),
                ("protein", protein * factor, original.protein), ("carbohydrate", carbs * factor, original.carbohydrate),
                ("fat", fat * factor, original.fat), ("fibre", fibreValue * factor, original.fibre ?? 0)]
            for (key, value, previous) in values where value != previous { bounds?.removeValue(forKey: key) }
        }
        var made = NativeGenericFood(id: identifier, name: title, detail: "Personale", family: family,
                     boneInEdiblePercent: original?.family == family ? original?.boneInEdiblePercent : nil, nutrientValues: nutrients.isEmpty ? nil : nutrients,
                     cocktail: original?.family == family ? original?.cocktail : nil, aliases: original?.aliases, protein: protein * factor, carbohydrate: carbs * factor, fat: fat * factor,
                     fibre: fibre.isEmpty ? nil : fibreValue * factor, calories: calories * factor,
                     zeroEnergyLabelVerified: verifiedZero ? true : nil, estimatedMacroBounds: bounds?.isEmpty == false ? bounds : nil, dataNote: original?.dataNote, nutritionNotDeclared: nutritionNotDeclared ? true : nil,
                     measurementBasis: original?.measurementBasis,
                     brand: brand.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty ? nil : brand.trimmingCharacters(in: .whitespacesAndNewlines),
                     sourceURL: original?.sourceURL, barcode: original?.barcode,
                     supplementUnit: family == .supplement ? unit : nil,
                     defaultQuantity: family == .supplement ? (NativeNutritionEntry.grams(dose).flatMap { $0 > 0 ? $0 : nil } ?? (original?.quantityUnit == unit ? original?.defaultQuantity : nil))
                        : original?.family == family ? original?.defaultQuantity : nil)
        // FOOD-DB-RESET-2026-11-25: editing a base food keeps it in its group of versions.
        if let original, original.id == identifier { made.group = original.group; made.variant = original.variant; made.origin = original.origin }
        return made
    }
}
