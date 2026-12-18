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
        let personal: [NativeGenericFood]
        do { personal = data.isEmpty ? [] : try JSONDecoder().decode([NativeGenericFood].self, from: data) }
        catch { throw Message(text: "Archivio alimenti non leggibile. Apri Life OS e controlla gli alimenti personali.") }
        guard let food = Self.match(query, personal: personal) else { throw Message(text: "Non trovo «\(query)». Aprilo in Life OS e cercalo a mano.") }
        guard let entry = food.portion(id: UUID(), date: .now, grams: Decimal(grams.rounded())) else { throw Message(text: "Quantità non valida per questo alimento.") }
        let diary = NativeNutritionUIFixture.current
        guard !diary.busy else { throw Message(text: "Diario occupato. Attendi la fine del salvataggio.") }
        guard await diary.save(entry) else {
            if diary.entries.contains(where: { $0.id == entry.id }) {
                throw Message(text: "Pasto in sospeso. Usa Riprova nel diario senza dettarlo di nuovo.")
            }
            let reason = diary.error ?? "Diario non disponibile. Apri Life OS e controlla i permessi di Salute."
            throw Message(text: reason)
        }
        return .result(dialog: "\(food.name), \(Int(grams.rounded())) g: registrato.")
    }
}
// Preserve the typed actions for existing automations. Siri collects a single
// text response so that numeric parameter resolution cannot drop a fraction.
enum NativeVoiceInput {
    static func weight(_ input: String) -> Double? {
        let digits = ["zero", "uno", "due", "tre", "quattro", "cinque", "sei", "sette", "otto", "nove"]
        var text = input.lowercased().trimmingCharacters(in: .whitespacesAndNewlines)
        text = text.replacingOccurrences(of: #"\s*(kg|chili|chilogrammi)$"#, with: "", options: .regularExpression)
        text = text.replacingOccurrences(of: #"\s*(?:[.,]|\bvirgola\b|\bpunto\b)\s*"#, with: ".", options: .regularExpression)
        let parts = text.components(separatedBy: ".")
        if parts.count == 2 {
            let words = parts[1].split(separator: " ")
            let fraction = words.compactMap { digits.firstIndex(of: String($0)) }
            if !words.isEmpty && words.count == fraction.count {
                text = parts[0] + "." + fraction.map { String($0) }.joined()
            }
        }
        guard text.range(of: #"^[0-9]{1,3}(?:\.[0-9]{1,2})?$"#, options: .regularExpression) != nil,
              let value = Double(text), value > 0, value <= 500 else { return nil }
        return value
    }

    static func meal(_ input: String) -> (name: String, grams: Double)? {
        let text = input.lowercased().trimmingCharacters(in: .whitespacesAndNewlines)
            .replacingOccurrences(of: #"^(?:ho mangiato|aggiungi|registra)\s+"#, with: "", options: .regularExpression)
            .replacingOccurrences(of: #"\.$"#, with: "", options: .regularExpression)
        let patterns = [#"^([1-9][0-9]{0,3})\s*(?:grammi|gr|g)?\s+(?:di\s+)?(.+)$"#,
                        #"^(.+?)\s+([1-9][0-9]{0,3})\s*(?:grammi|gr|g)?$"#]
        for (index, pattern) in patterns.enumerated() {
            guard let regex = try? NSRegularExpression(pattern: pattern),
                  let match = regex.firstMatch(in: text, range: NSRange(text.startIndex..., in: text)),
                  let nameRange = Range(match.range(at: 2 - index), in: text),
                  let gramRange = Range(match.range(at: 1 + index), in: text),
                  let grams = Double(text[gramRange]) else { continue }
            let name = String(text[nameRange]).trimmingCharacters(in: .whitespaces)
            guard name.contains(where: { $0.isLetter }), !name.contains(where: { $0.isNumber }),
                  !["kg", "ml", "litri", "chili", "grammi", "g", "gr"].contains(name.components(separatedBy: " ").first ?? "") else { return nil }
            return (name, grams)
        }
        return nil
    }
}

struct DictateWeightIntent: AppIntent {
    static var title: LocalizedStringResource = "Detta peso"
    static var authenticationPolicy: IntentAuthenticationPolicy = .requiresAuthentication
    @Parameter(title: "Peso", requestValueDialog: "Quanto pesi?") var spoken: String
    @MainActor func perform() async throws -> some IntentResult & ProvidesDialog {
        guard let value = NativeVoiceInput.weight(spoken) else {
            throw $spoken.needsValueError("Di’ il peso in chili, con la virgola per i decimali.")
        }
        if value == value.rounded() {
            try await requestConfirmation(result: .result(dialog: "Confermi \(Int(value)) chili esatti?"))
        }
        // saveWeight checks write access itself. A cold voice invocation shouldn't
        // start a full history refresh just to insert one measurement.
        let health = NativeServices.health
        try await health.waitUntilIdle()
        try await health.saveWeight(value, at: Date(), requestID: UUID())
        let label = value.formatted(.number.locale(Locale(identifier: "it_IT")))
        return .result(dialog: "Salvati \(label) kg.")
    }
}

struct DictateMealIntent: AppIntent {
    static var title: LocalizedStringResource = "Detta pasto"
    static var authenticationPolicy: IntentAuthenticationPolicy = .requiresAuthentication
    @Parameter(title: "Pasto", requestValueDialog: "Quanti grammi e di cosa?") var spoken: String
    @MainActor func perform() async throws -> some IntentResult & ProvidesDialog {
        guard let meal = NativeVoiceInput.meal(spoken) else {
            throw $spoken.needsValueError("Di’ per esempio 150 grammi di pollo.")
        }
        var action = LogMealIntent()
        action.foodName = meal.name
        action.grams = meal.grams
        return try await action.perform()
    }
}

struct LifeOSShortcuts: AppShortcutsProvider {
    static var appShortcuts: [AppShortcut] {
        AppShortcut(intent: AddExpenseIntent(), phrases: ["Aggiungi una spesa in \(.applicationName)", "Nuova spesa in \(.applicationName)"], shortTitle: "Aggiungi spesa", systemImageName: "eurosign")
        AppShortcut(intent: DictateMealIntent(), phrases: ["Segna un pasto in \(.applicationName)", "Pasto in \(.applicationName)", "Aggiungi un alimento in \(.applicationName)"], shortTitle: "Segna pasto", systemImageName: "fork.knife")
        AppShortcut(intent: DictateWeightIntent(), phrases: ["Registra il peso in \(.applicationName)", "Peso in \(.applicationName)", "Aggiungi il peso in \(.applicationName)"], shortTitle: "Registra peso", systemImageName: "scalemass")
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
