import Foundation

/// Bloom and personal foods live on the server (BUILD93-REQUEST-2026-11-21).
/// The device keeps a cache and the attachment bytes; the server decides.
/// The first time the server offers these methods, everything on the device is
/// sent once (repeatable without duplicates), then the server copy is read back.
/// If the server does not offer them yet, nothing changes on the device.
@MainActor final class NativeOnlineSync: ObservableObject {
    static let shared = NativeOnlineSync()
    typealias Reader = (String, [JSONValue]) async throws -> JSONValue

    @Published private(set) var online = false
    @Published private(set) var lastSync: Date?
    @Published private(set) var lastError: String?
    /// BLOOM-SYNC-CONTRACT: why Bloom changes did not reach the server, shown in the Bloom screen. Nil when all is sent.
    @Published private(set) var bloomProblem: String?
    func setBloomProblem(_ value: String?) { bloomProblem = value }
    var bloomConflictIDs: [String] { (bloom.archive.lifeosConflictingItems ?? [:]).keys.sorted() }
    var bloomCollectionConflictIDs: [String] { (bloom.archive.lifeosConflictingCollections ?? [:]).keys.sorted() }
    @Published private(set) var foodProblem: String?
    @Published private(set) var foodConflictIDs: [String] = []

    static let foodsKey = "lifeos-personal-foods-v1"
    static let foodsTransferredKey = "lifeos-online-foods-transferred-93"
    static let foodsPendingKey = "lifeos-online-foods-pending-93"

    private var reader: Reader?
    private var again = false
    /// APP-LAG-2026-11-26: the whole Bloom library is read back at most every 5 minutes, or right after sending changes.
    var lastBloomRead = Date.distantPast
    var bloomReadInterval: TimeInterval = 300
    private let defaults: UserDefaults
    let bloom: NativeBloomStore
    private let foodJournal: NativeFoodCatalogJournal

    init(defaults: UserDefaults = .standard, bloom: NativeBloomStore? = nil) {
        self.defaults = defaults
        self.bloom = bloom ?? .shared
        self.foodJournal = NativeFoodCatalogJournal(defaults: defaults)
        self.foodProblem = foodJournal.problem
    }

    func connect(_ reader: @escaping Reader) {
        self.reader = reader
        bloom.onLocalChange = { [weak self] in self?.soon() }
        NativeFoodDiarySync.shared.connect { [weak self] in self?.soon() }
    }

    /// Reads the server copy of Bloom now (Bloom opened, pull to refresh), without waiting for the 5 minutes.
    func refreshBloom() async {
        lastBloomRead = .distantPast
        await run()
    }

    private var soonTask: Task<Void, Never>?
    /// Changes in quick succession (typing, several saves) leave as one sync after a short pause.
    var soonDelay: Duration = .milliseconds(800)
    func soon() {
        guard reader != nil else { return }
        soonTask?.cancel()
        let delay = soonDelay
        soonTask = Task {
            try? await Task.sleep(for: delay)
            guard !Task.isCancelled else { return }
            await self.run()
        }
    }

    private var current: Task<Void, Never>?
    func run() async {
        guard reader != nil else { return }
        if let current { again = true; await current.value; return }
        let task = Task { await self.loop() }
        current = task
        await task.value
        current = nil
    }

    private func loop() async {
        repeat {
            again = false
            guard let reader else { return }
            do {
                do { try await syncFoods(reader) }
                catch { foodProblem = "Archivio alimenti: sincronizzazione da riprovare." }
                try await syncBloom(reader)
                try await NativeFoodDiarySync.shared.sync(reader)
                online = true; lastSync = Date(); lastError = nil
                // HEALTH-SYNC-106: Apple Health → database runs on its own, in pages; it never holds up the rest.
                NativeHealthServerSync.shared.start(reader)
            } catch let error as NativeRequestRejected where error.message.contains("Operazione non disponibile") {
                online = false // Worker not updated yet: keep working on the device.
                return
            } catch {
                lastError = NativeFailure.message(error)
                bloomProblem = "Sincronizzazione sospesa, riprovo al prossimo aggiornamento."
                return
            }
        } while again
    }

    // MARK: Foods
    static let foodsStampKey = "lifeos-online-foods-stamp-95"
    static let foodsCheckInterval: TimeInterval = 300

    func foodRevision(_ id: String) -> String? { foodJournal.revision(id) }

    func foodsChanged(old: [NativeGenericFood], new: [NativeGenericFood], basedOn: [String: String?] = [:]) {
        foodJournal.edited(old: old, new: new, basedOn: basedOn)
        foodProblem = foodJournal.problem
        soon()
    }

    func resolveFoodConflict(_ id: String, keepLocal: Bool) {
        foodJournal.resolve(id: id, keepLocal: keepLocal)
        foodProblem = foodJournal.problem
        foodConflictIDs = foodJournal.conflictIDs
        soon()
    }

    private func syncFoods(_ read: Reader) async throws {
        defer { foodProblem = foodJournal.problem; foodConflictIDs = foodJournal.conflictIDs }
        try await foodJournal.sync(read)
    }

    /// Applies a server answer to the phone copy: a full list replaces it, a delta adds, updates and
    /// removes. Foods with edits not yet sent are left as they are. Nil when nothing changed.
    nonisolated static func merge(local: [NativeGenericFood], changes: Record, keeping unsent: Set<String>) -> [NativeGenericFood]? {
        let incoming = changes.records("foods").compactMap(Self.food)
        let deleted = Set((changes["deleted"]?.array ?? []).map(\.string).filter { !$0.isEmpty })
        if changes.flag("full") {
            let kept = local.filter { unsent.contains($0.id) }
            return kept + incoming.filter { !unsent.contains($0.id) }
        }
        guard !incoming.isEmpty || !deleted.isEmpty else { return nil }
        var byID = Dictionary(local.map { ($0.id, $0) }, uniquingKeysWith: { a, _ in a })
        var order = local.map(\.id)
        for id in deleted where !unsent.contains(id) { byID.removeValue(forKey: id) }
        for food in incoming where !unsent.contains(food.id) {
            if byID[food.id] == nil { order.append(food.id) }
            byID[food.id] = food
        }
        return order.compactMap { byID.removeValue(forKey: $0) }
    }

    /// Server row → app food. App-only fields (pieces, units…) come from `app`, the
    /// canonical fields the site can edit come from the row.
    nonisolated static func food(_ row: Record) -> NativeGenericFood? {
        var json = row.record("app")
        json["id"] = .string(row.text("id"))
        json["name"] = .string(row.text("name"))
        json["family"] = .string(NativeGenericFood.Family(rawValue: row.text("family")) == nil ? "meal" : row.text("family"))
        json["brand"] = row.text("brand").isEmpty ? .null : .string(row.text("brand"))
        json["measurementBasis"] = .string(row.text("basis") == "ml" ? "ml" : "g")
        json["nutritionNotDeclared"] = row.flag("notDeclared") ? .bool(true) : .null
        json["calories"] = .number(row.amount("kcal"))
        json["protein"] = .number(row.amount("protein"))
        json["carbohydrate"] = .number(row.amount("carbs"))
        json["fat"] = .number(row.amount("fat"))
        json["fibre"] = row["fibre"] == nil || row["fibre"] == .null ? .null : .number(row.amount("fibre"))
        json["aliases"] = .array(row["aliases"]?.array ?? [])
        json["dataNote"] = row.text("note").isEmpty ? json["dataNote"] ?? .null : .string(row.text("note"))
        var nutrients = json.record("nutrientValues")
        // FOLATE-KEY-2026-11-27: the server calls folate «folate», the app (editor, Apple Health) «folateMass».
        var micro: Record = [:]
        for (key, value) in row.record("micro") { micro[key == "folate" ? "folateMass" : key] = value }
        nutrients.removeValue(forKey: "folate")
        for (key, value) in micro {
            let previous = nutrients[key]?.object ?? [:]
            nutrients[key] = .object(["amount": .number(value.number), "estimateSource": previous["estimateSource"] ?? .null])
        }
        for key in nutrients.keys where micro[key] == nil { nutrients.removeValue(forKey: key) }
        json["nutrientValues"] = nutrients.isEmpty ? .null : .object(nutrients)
        guard let data = try? JSONEncoder().encode(JSONValue.object(json)) else { return nil }
        return try? JSONDecoder().decode(NativeGenericFood.self, from: data)
    }

    /// One file with everything the user owns on the device and the server copy of
    /// Bloom and foods; the permanent "Esporta backup completo" in Impostazioni.
    func fullBackup(app: Data?) throws -> Data {
        var out: Record = ["format": .string("LifeOS"), "version": .int(93), "createdAt": .string(ISO8601DateFormatter().string(from: Date()))]
        out["bloom"] = try JSONDecoder().decode(JSONValue.self, from: bloom.export())
        out["personalFoods"] = .array(try foodJournal.exportedFoods())
        if let app, let value = try? JSONDecoder().decode(JSONValue.self, from: app) { out["app"] = value }
        let encoder = JSONEncoder(); encoder.outputFormatting = [.prettyPrinted, .sortedKeys]
        return try encoder.encode(JSONValue.object(out))
    }
}
