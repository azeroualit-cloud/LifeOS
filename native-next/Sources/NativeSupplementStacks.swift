import AppIntents
import SwiftUI

/// The row of stacks at the top of «Aggiungi alimento»: one tap records a stack; «Nuova stack» opens the editor.
struct NativeSupplementStackStrip: View {
    @ObservedObject private var stacks = NativeSupplementStackStore.shared
    var date: Date = .now
    var onRecorded: (String) -> Void = { _ in }
    /// false in «Aggiungi alimento»: «Nuova stack» is one of the three equal action tiles there.
    var showsNew = true
    @State private var editing: NativeSupplementStack?
    @State private var working = false
    @State private var resolvingConflict = false
    var body: some View {
        VStack(alignment: .leading, spacing: NativeDesign.Space.xs) {
            if !stacks.stacks.isEmpty || showsNew { strip }
            if stacks.syncState != .synced {
                HStack {
                    Text(stacks.syncState == .conflict ? "Modifiche locali e sito diverse" :
                         stacks.syncState == .unavailable ? "Sincronizzazione in attesa" : "Modifiche da sincronizzare")
                        .font(.footnote).foregroundStyle(NativeDesign.secondary)
                    if stacks.syncState == .conflict { Button("Risolvi") { resolvingConflict = true }.font(.footnote) }
                }.padding(.horizontal, NativeDesign.Layout.screenInset)
            }
        }
        .confirmationDialog("Quale versione della stack mantenere?", isPresented: $resolvingConflict, titleVisibility: .visible) {
            Button("Mantieni la modifica locale", role: .destructive) { stacks.resolveConflict(keepLocal: true) }
            Button("Usa la versione del sito", role: .destructive) { stacks.resolveConflict(keepLocal: false) }
            Button("Annulla", role: .cancel) {}
        } message: { Text("La scelta sostituisce la versione non selezionata. Finche non scegli, la bozza locale resta salvata.") }
    }
    private var strip: some View {
        ScrollView(.horizontal, showsIndicators: false) {
            HStack(spacing: NativeDesign.Space.small) {
                ForEach(stacks.stacks) { stack in
                    Button {
                        working = true
                        Task {
                            let saved = await stacks.record(stack, date: date)
                            working = false
                            onRecorded(stack.name + " · " + String(saved) + (saved == 1 ? " integratore" : " integratori"))
                        }
                    } label: {
                        Label(stack.name, systemImage: "pills.fill").font(.subheadline.weight(.semibold))
                            .padding(.horizontal, NativeDesign.Space.medium).frame(minHeight: NativeDesign.Layout.compactControl)
                            .background(Capsule().fill(Color(uiColor: .secondarySystemGroupedBackground))) // flat: glass drew a grey band here
                            .frame(minHeight: NativeDesign.Layout.touchTarget)
                    }
                    .buttonStyle(NativePressStyle())
                    .disabled(working)
                    .contextMenu {
                        Button("Modifica", systemImage: "pencil") { editing = stack }
                        Button("Elimina", systemImage: "trash", role: .destructive) { stacks.delete(stack.id) }
                    }
                    .accessibilityHint("Registra tutti gli integratori della stack")
                    .accessibilityIdentifier("supplement-stack-" + stack.id)
                }
                if showsNew {
                Button { editing = NativeSupplementStack(id: UUID().uuidString, name: "", items: []) } label: {
                    Label("Nuova stack", systemImage: "plus").font(.subheadline)
                        .padding(.horizontal, NativeDesign.Space.medium).frame(minHeight: NativeDesign.Layout.compactControl)
                        .background(Capsule().fill(Color(uiColor: .secondarySystemGroupedBackground))) // flat: glass drew a grey band here
                            .frame(minHeight: NativeDesign.Layout.touchTarget)
                }
                .buttonStyle(NativePressStyle())
                .accessibilityIdentifier("supplement-stack-new")
                }
            }
            .padding(.horizontal, NativeDesign.Layout.screenInset)
        }
        .sheet(item: $editing) { stack in NavigationStack { NativeSupplementStackEditor(stack: stack) }.loSheet() }
    }
}

/// Name and doses: every supplement you have, with its dose (0 = not in the stack).
struct NativeSupplementStackEditor: View {
    @Environment(\.dismiss) private var dismiss
    @State var stack: NativeSupplementStack
    @State private var doses: [String: String] = [:]
    @State private var editToken = NativeSupplementStackStore.shared.revisionForEdit
    private let foods = NativeSupplementStackStore.supplements()
    var body: some View {
        LOForm {
            Section { TextField("es. Stack mattina", text: $stack.name).accessibilityIdentifier("supplement-stack-name") }.listRowBackground(NativeDesign.surface)
            Section("Integratori e dose") {
                ForEach(foods) { food in
                    LabeledContent(food.name) {
                        HStack(spacing: NativeDesign.Space.xs) {
                            TextField("0", text: Binding(get: { doses[food.id] ?? "" }, set: { doses[food.id] = $0 }))
                                .keyboardType(.decimalPad).multilineTextAlignment(.trailing).frame(width: NativeDesign.Layout.actionCircle)
                                .accessibilityIdentifier("supplement-stack-dose-" + food.id)
                            Text(food.quantityUnit.isMassOrVolume ? (food.quantityUnit == .millilitre ? "ml" : "g") : food.quantityUnit.quantityTitle.lowercased())
                                .font(.footnote).foregroundStyle(NativeDesign.secondary)
                        }
                    }
                }
                if foods.isEmpty { Text("Crea prima i tuoi integratori in Aggiungi alimento › Integratori.").foregroundStyle(NativeDesign.secondary) }
            }.listRowBackground(NativeDesign.surface)
        }
        .navigationTitle(stack.name.isEmpty ? "Nuova stack" : stack.name).navigationBarTitleDisplayMode(.inline)
        .toolbar {
            ToolbarItem(placement: .cancellationAction) { NativeSheetCancel { dismiss() } }
            ToolbarItem(placement: .confirmationAction) {
                NativeSheetConfirm {
                    stack.items = foods.compactMap { food in
                        guard let value = Double((doses[food.id] ?? "").replacingOccurrences(of: ",", with: ".")), value > 0 else { return nil }
                        return .init(foodID: food.id, name: food.name, quantity: value)
                    }
                    NativeSupplementStackStore.shared.save(stack, basedOn: editToken); dismiss()
                }
                .disabled(stack.name.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty || !doses.values.contains { (Double($0.replacingOccurrences(of: ",", with: ".")) ?? 0) > 0 })
                .accessibilityIdentifier("supplement-stack-save")
            }
        }
        .onAppear { for item in stack.items { doses[item.foodID] = NSDecimalNumber(value: item.quantity).stringValue } }
    }
}

// MARK: Siri and Shortcuts

struct NativeStackEntity: AppEntity {
    static var typeDisplayRepresentation: TypeDisplayRepresentation = "Stack di integratori"
    static var defaultQuery = NativeStackQuery()
    var id: String
    var name: String
    var displayRepresentation: DisplayRepresentation { DisplayRepresentation(title: "\(name)") }
}
struct NativeStackQuery: EntityQuery {
    @MainActor func entities(for identifiers: [String]) async throws -> [NativeStackEntity] {
        NativeSupplementStackStore.shared.stacks.filter { identifiers.contains($0.id) }.map { .init(id: $0.id, name: $0.name) }
    }
    @MainActor func suggestedEntities() async throws -> [NativeStackEntity] {
        NativeSupplementStackStore.shared.stacks.map { .init(id: $0.id, name: $0.name) }
    }
}
struct RecordSupplementStackIntent: AppIntent {
    static var title: LocalizedStringResource = "Registra stack di integratori"
    static var description = IntentDescription("Registra in Life OS tutti gli integratori di una stack, con le loro dosi.")
    static var openAppWhenRun = false
    static var authenticationPolicy: IntentAuthenticationPolicy = .requiresAuthentication
    @Parameter(title: "Stack") var stack: NativeStackEntity
    static var parameterSummary: some ParameterSummary { Summary("Registra \(\.$stack)") }
    @MainActor func perform() async throws -> some IntentResult & ProvidesDialog {
        guard let value = NativeSupplementStackStore.shared.stacks.first(where: { $0.id == stack.id }) else { throw Message(text: "Stack non trovata.") }
        let saved = await NativeSupplementStackStore.shared.record(value)
        guard saved > 0 else { throw Message(text: "Nessun integratore registrato. Apri Life OS e riprova.") }
        return .result(dialog: "Registrati \(saved) integratori di \(value.name).")
    }
}
/// «Ripeti l'ultimo alimento»: the most recent food again, now.
struct RepeatLastFoodIntent: AppIntent {
    static var title: LocalizedStringResource = "Ripeti l’ultimo alimento"
    static var description = IntentDescription("Registra di nuovo, adesso, l’ultimo alimento inserito in Life OS.")
    static var openAppWhenRun = false
    static var authenticationPolicy: IntentAuthenticationPolicy = .requiresAuthentication
    @MainActor func perform() async throws -> some IntentResult & ProvidesDialog {
        let nutrition = NativeNutritionUIFixture.current
        guard let last = nutrition.entries.filter({ $0.confirmed && $0.deletionPending != true && $0.foodName?.isEmpty == false }).max(by: { $0.date < $1.date }) else {
            throw Message(text: "Nessun alimento da ripetere.")
        }
        guard await nutrition.save(last.repeated(on: .now)) else { throw Message(text: "Non riuscito. Apri Life OS e riprova.") }
        return .result(dialog: "\(last.foodName ?? "Alimento") registrato di nuovo.")
    }
}
