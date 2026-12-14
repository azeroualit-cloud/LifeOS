import AppIntents
import Foundation

/// App and foreground intents share one store; never create a competing archive writer.
@MainActor enum NativeServices { static let store = NativeStore()
    static let health = NativeHealthStore() }

struct RecordWeightIntent: AppIntent {
    static var title: LocalizedStringResource = "Registra peso"
    static var description = IntentDescription("Salva il peso di oggi in Apple Health, con il tuo consenso.")
    static var openAppWhenRun = true
    static var authenticationPolicy: IntentAuthenticationPolicy = .requiresAuthentication
    @Parameter(title: "Peso in kg", requestValueDialog: "Quanto pesi in chilogrammi?") var kilograms: Double
    static var parameterSummary: some ParameterSummary { Summary("Registra \(\.$kilograms) kg") }
    @MainActor func perform() async throws -> some IntentResult & ProvidesDialog {
        let health = NativeServices.health
        await health.start(demo: false)
        try await health.waitUntilIdle()
        try await health.saveWeight(kilograms, at: Date(), requestID: UUID())
        return .result(dialog: "Peso salvato in Apple Health.")
    }
}
struct PrepareTaskIntent: AppIntent {
    static var title: LocalizedStringResource = "Prepara attività"
    static var description = IntentDescription("Apre una nuova attività in Life OS con il titolo dettato. Premi Salva nell’app per confermare.")
    static var openAppWhenRun = true
    static var authenticationPolicy: IntentAuthenticationPolicy = .requiresAuthentication
    @Parameter(title: "Titolo", requestValueDialog: "Quale attività vuoi preparare?") var taskTitle: String
    @MainActor func perform() async throws -> some IntentResult & ProvidesDialog {
        let clean = taskTitle.trimmingCharacters(in: .whitespacesAndNewlines)
        guard !clean.isEmpty, clean.count <= 300 else { throw Message(text: "Scegli un titolo da 1 a 300 caratteri.") }
        NativeIntentDraft.taskTitle = clean
        NotificationCenter.default.post(name: .lifeOSRoute, object: URL(string: "lifeos://task")!)
        return .result(dialog: "Attività preparata. Premi Salva in Life OS per confermare.")
    }
}
@MainActor enum NativeIntentDraft { static var taskTitle: String?
    /// «Aggiungi spesa» (Siri): the sheet opens filled in; nothing is saved until the user confirms.
    static var expense: (name: String, amount: Double)?
    static var pendingURL: URL? }
/// SIRI-109: «Aggiungi spesa». Opens Nuova spesa with amount and name; Salva in the app confirms, so the
/// destination (budget, plan, savings) is never guessed.
struct AddExpenseIntent: AppIntent {
    static var title: LocalizedStringResource = "Aggiungi spesa"
    static var description = IntentDescription("Apre Nuova spesa in Life OS con importo e descrizione dettati. Premi Salva nell’app per confermare.")
    static var openAppWhenRun = true
    static var authenticationPolicy: IntentAuthenticationPolicy = .requiresAuthentication
    @Parameter(title: "Importo in euro", requestValueDialog: "Quanto hai speso, in euro?") var euros: Double
    @Parameter(title: "Descrizione", requestValueDialog: "Dove o per cosa?") var what: String
    static var parameterSummary: some ParameterSummary { Summary("Aggiungi una spesa di \(\.$euros) € per \(\.$what)") }
    @MainActor func perform() async throws -> some IntentResult & ProvidesDialog {
        let name = what.trimmingCharacters(in: .whitespacesAndNewlines)
        guard euros.isFinite, euros > 0, euros < 1_000_000 else { throw Message(text: "Scegli un importo maggiore di zero.") }
        guard !name.isEmpty, name.count <= 120 else { throw Message(text: "Scegli una descrizione da 1 a 120 caratteri.") }
        NativeIntentDraft.expense = (name, (euros * 100).rounded() / 100)
        NotificationCenter.default.post(name: .lifeOSRoute, object: URL(string: "lifeos://expense")!)
        return .result(dialog: "Spesa preparata. Premi Salva in Life OS per confermare.")
    }
}
/// SIRI-109: «Segna pasto». Finds the food by name in the same catalog as the app search and records the grams now.
struct LogMealIntent: AppIntent {
    static var title: LocalizedStringResource = "Segna pasto"
    static var description = IntentDescription("Registra in Life OS un alimento cercato per nome, con i grammi dettati.")
    static var openAppWhenRun = false
    static var authenticationPolicy: IntentAuthenticationPolicy = .requiresAuthentication
    @Parameter(title: "Alimento", requestValueDialog: "Che cosa hai mangiato?") var foodName: String
    @Parameter(title: "Grammi", requestValueDialog: "Quanti grammi?") var grams: Double
    static var parameterSummary: some ParameterSummary { Summary("Segna \(\.$grams) g di \(\.$foodName)") }
    /// Best catalog match for a spoken name; cocktails and supplements are not measured in grams.
    static func match(_ name: String, personal: [NativeGenericFood]) -> NativeGenericFood? {
        let foods = NativeFoodPicker.items(in: .all, personal: personal).filter { $0.cocktail == nil && $0.family != .supplement }
        return NativeGenericFood.matches(name, in: foods).first
    }
    @MainActor func perform() async throws -> some IntentResult & ProvidesDialog {
        guard grams.isFinite, grams >= 1, grams <= 9999 else { throw Message(text: "Scegli una quantità tra 1 e 9999 grammi.") }
        let query = foodName.trimmingCharacters(in: .whitespacesAndNewlines)
        guard !query.isEmpty, query.count <= 80 else { throw Message(text: "Scegli un nome da 1 a 80 caratteri.") }
        let data = UserDefaults.standard.data(forKey: "lifeos-personal-foods-v1") ?? Data()
        let personal = data.isEmpty ? [] : (try? JSONDecoder().decode([NativeGenericFood].self, from: data)) ?? []
        guard let food = Self.match(query, personal: personal) else { throw Message(text: "Non trovo «\(query)». Aprilo in Life OS e cercalo a mano.") }
        guard let entry = food.portion(id: UUID(), date: .now, grams: Decimal(grams.rounded())) else { throw Message(text: "Quantità non valida per questo alimento.") }
        guard await NativeNutritionUIFixture.current.save(entry) else { throw Message(text: "Non riuscito. Apri Life OS e riprova.") }
        return .result(dialog: "\(food.name), \(Int(grams.rounded())) g: registrato.")
    }
}
struct LifeOSShortcuts: AppShortcutsProvider {
    static var appShortcuts: [AppShortcut] {
        AppShortcut(intent: AddExpenseIntent(), phrases: ["Aggiungi una spesa in \(.applicationName)", "Nuova spesa in \(.applicationName)"], shortTitle: "Aggiungi spesa", systemImageName: "eurosign")
        AppShortcut(intent: LogMealIntent(), phrases: ["Segna un pasto in \(.applicationName)", "Aggiungi un alimento in \(.applicationName)"], shortTitle: "Segna pasto", systemImageName: "fork.knife")
        AppShortcut(intent: RecordWeightIntent(), phrases: ["Registra il peso in \(.applicationName)", "Aggiungi il peso in \(.applicationName)"], shortTitle: "Registra peso", systemImageName: "scalemass")
        AppShortcut(intent: SaveBloomLinkIntent(), phrases: ["Salva un link in \(.applicationName)"], shortTitle: "Salva link", systemImageName: "books.vertical")
        AppShortcut(intent: PrepareTaskIntent(), phrases: ["Prepara un’attività in \(.applicationName)"], shortTitle: "Prepara attività", systemImageName: "checklist")
        AppShortcut(intent: RecordSupplementStackIntent(), phrases: ["Registra la stack in \(.applicationName)", "Registra \(\.$stack) in \(.applicationName)"], shortTitle: "Registra stack", systemImageName: "pills.fill")
        AppShortcut(intent: RepeatLastFoodIntent(), phrases: ["Ripeti l’ultimo alimento in \(.applicationName)"], shortTitle: "Ripeti alimento", systemImageName: "arrow.uturn.forward")
    }
}

struct SaveBloomLinkIntent: AppIntent {
    static var title: LocalizedStringResource = "Salva link in Bloom"
    static var description = IntentDescription("Conserva un link nella Libreria Bloom di LifeOS.")
    static var openAppWhenRun = true
    static var authenticationPolicy: IntentAuthenticationPolicy = .requiresAuthentication
    @Parameter(title: "Link") var url: URL
    @MainActor func perform() async throws -> some IntentResult & ProvidesDialog {
        guard ["http", "https"].contains(url.scheme?.lowercased() ?? ""), url.host != nil else { throw Message(text: "Scegli un link web HTTP o HTTPS.") }
        let row: Record = ["id": .string(UUID().uuidString), "kind": .string("link"), "capturedAt": .number(Date().timeIntervalSinceReferenceDate), "urlString": .string(url.absoluteString), "archived": .bool(false), "title": .string(url.host ?? url.absoluteString), "noteVersion": .int(1), "lifeosAutoTitle": .bool(true)]
        try NativeBloomCaptureInbox.shared.capture(row, in: NativeBloomStore.shared)
        let destination = URL(string: "lifeos://bloom")!
        NativeIntentDraft.pendingURL = destination
        NotificationCenter.default.post(name: .lifeOSRoute, object: destination)
        return .result(dialog: "Link salvato nella Libreria Bloom.")
    }
}
