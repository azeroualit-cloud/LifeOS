import SwiftUI

struct NativeMealImportSheet: View {
    @EnvironmentObject private var store: NativeStore
    @Environment(\.dismiss) private var dismiss
    @Environment(\.scenePhase) private var phase
    @State private var date: Date
    @State private var raw = ""
    @State private var meal: NativeMealImport?
    @State private var attempt: NativeMealAttempt?
    @State private var working = false
    @State private var problem: String?
    @State private var confirmExit = false
    let onSaved: () -> Void

    init(initialDate: Date, onSaved: @escaping () -> Void) {
        let now = Date()
        _date = State(initialValue: CivilDate.calendar.isDate(initialDate, inSameDayAs: now) ? now : initialDate)
        #if DEBUG
        let args = ProcessInfo.processInfo.arguments
        if args.contains("--visual-test"), args.contains("--meal-json-fixture") {
            _raw = State(initialValue: #"{"name":"Pasto sintetico","protein":12.5,"carbs":31,"fat":7,"micro":{"iron":0,"folate":15},"source":"Prova"}"#)
        }
        #endif
        self.onSaved = onSaved
    }

    var body: some View {
        NavigationStack {
            Form {
                if let problem { Text(problem) }
                if let meal {
                    Section("Stima per un solo pasto") {
                        Text(meal.name).accessibilityIdentifier("meal-json-name")
                        LabeledContent("Proteine", value: grams(meal.protein))
                        LabeledContent("Carboidrati", value: grams(meal.carbohydrate))
                        LabeledContent("Grassi", value: grams(meal.fat))
                        if let fibre = meal.fibre { LabeledContent("Fibre", value: grams(fibre)) }
                        if let kcal = meal.calories { LabeledContent("Energia", value: kcal.formatted() + " kcal") }
                        if !meal.source.isEmpty { LabeledContent("Fonte", value: meal.source) }
                    }
                    if !meal.micro.isEmpty {
                        Section("Micronutrienti stimati") {
                            ForEach(NativeTrackedNutrient.allCases) { nutrient in
                                if let value = meal.micro[nutrient.rawValue] {
                                    LabeledContent(nutrient.title, value: value.formatted() + " " + nutrient.unit)
                                }
                            }
                        }
                    }
                } else {
                    Section("Totali dell’intero pasto") {
                        Text("Incolla un oggetto con name, protein, carbs e fat. Puoi includere kcal, fibre, micro e source. Il pasto resta fuori dal catalogo.")
                        TextEditor(text: $raw)
                            .frame(minHeight: 140)
                            .textInputAutocapitalization(.never).autocorrectionDisabled()
                            .keyboardType(.asciiCapable)
                            .accessibilityLabel("JSON del pasto").accessibilityIdentifier("meal-json-input")
                    }
                }
                DatePicker("Data e ora di Roma", selection: $date)
                    .environment(\.timeZone, CivilDate.calendar.timeZone)
                    .disabled(working || attempt != nil)
                if working { ProgressView("Salvataggio") }
                else if meal != nil {
                    if store.needsSignIn || store.server == nil || store.isDemo {
                        Text("Per salvare accedi al server dalle Impostazioni.")
                    } else {
                        Button(attempt == nil ? "Conferma e salva" : "Riprova lo stesso salvataggio") {
                            Task { await save() }
                        }.accessibilityIdentifier("meal-json-save")
                    }
                    if attempt == nil { Button("Modifica JSON") { meal = nil; problem = nil } }
                }
            }
            .navigationTitle("Importa pasto")
            .navigationBarTitleDisplayMode(.inline)
            .toolbar {
                ToolbarItem(placement: .cancellationAction) {
                    Button("Chiudi") {
                        if attempt == nil { dismiss() } else { confirmExit = true }
                    }.disabled(working)
                }
                if meal == nil {
                    ToolbarItem(placement: .confirmationAction) {
                        Button("Anteprima") {
                            do { meal = try NativeMealImport(raw); problem = nil }
                            catch { problem = error.localizedDescription }
                        }.accessibilityIdentifier("meal-json-preview")
                    }
                }
            }
            .confirmationDialog("Esito incerto. Controlla il diario prima di importare di nuovo.", isPresented: $confirmExit, titleVisibility: .visible) {
                Button("Chiudi senza riprovare", role: .destructive) { dismiss() }
            }
        }
        .privacySensitive()
        .interactiveDismissDisabled(working || attempt != nil)
    }

    private func grams(_ amount: Double) -> String { amount.formatted() + " g" }

    @MainActor private func save() async {
        guard let meal, !working, phase == .active else { return }
        working = true
        problem = nil
        defer { working = false }
        do {
            if attempt == nil { attempt = try await store.prepareMeal(meal, date: date) }
            guard let attempt, phase == .active else { self.attempt = nil; return }
            try await store.importMeal(attempt)
            onSaved()
            dismiss()
        } catch let failure as NativeRequestRejected where failure.status == 400 && attempt != nil {
            attempt = nil
            problem = "Pasto rifiutato. Verifica valori e ora, anche in caso di cambio dell’ora legale."
        } catch {
            problem = attempt == nil ? "Diario non disponibile. Controlla la rete e riprova."
                : "Salvataggio non confermato. Riprova senza creare una nuova voce."
        }
    }
}
