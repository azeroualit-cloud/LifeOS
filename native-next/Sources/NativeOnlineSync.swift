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

    static let foodsKey = "lifeos-personal-foods-v1"
    static let foodsTransferredKey = "lifeos-online-foods-transferred-93"
    static let foodsPendingKey = "lifeos-online-foods-pending-93"

    private var reader: Reader?
    private var again = false
    /// APP-LAG-2026-11-26: the whole Bloom library is read back at most every 5 minutes, or right after sending changes.
    private var lastBloomRead = Date.distantPast
    var bloomReadInterval: TimeInterval = 300
    private let defaults: UserDefaults
    private let bloom: NativeBloomStore

    init(defaults: UserDefaults = .standard, bloom: NativeBloomStore? = nil) {
        self.defaults = defaults
        self.bloom = bloom ?? .shared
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
                try await syncFoods(reader)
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

    struct FoodChange: Codable { var id: String; var delete: Bool }

    private var pendingFoods: [FoodChange] {
        get { (defaults.data(forKey: Self.foodsPendingKey)).flatMap { try? JSONDecoder().decode([FoodChange].self, from: $0) } ?? [] }
        set { defaults.set(try? JSONEncoder().encode(newValue), forKey: Self.foodsPendingKey) }
    }

    /// Called by the food list after it saved its cache.
    func foodsChanged(old: [NativeGenericFood], new: [NativeGenericFood]) {
        let encoder = JSONEncoder(); encoder.outputFormatting = .sortedKeys
        let before = Dictionary(old.map { ($0.id, (try? encoder.encode($0)) ?? Data()) }, uniquingKeysWith: { a, _ in a })
        let after = Set(new.map(\.id))
        var pending = pendingFoods
        for food in new where before[food.id] != (try? encoder.encode(food)) { pending.removeAll { $0.id == food.id }; pending.append(.init(id: food.id, delete: false)) }
        for id in before.keys where !after.contains(id) { pending.removeAll { $0.id == id }; pending.append(.init(id: id, delete: true)) }
        pendingFoods = pending
        soon()
    }

    private func localFoods() -> [NativeGenericFood] {
        guard let data = defaults.data(forKey: Self.foodsKey), !data.isEmpty else { return [] }
        return (try? JSONDecoder().decode([NativeGenericFood].self, from: data)) ?? []
    }

    private func appJSON(_ food: NativeGenericFood) throws -> JSONValue {
        try JSONDecoder().decode(JSONValue.self, from: JSONEncoder().encode(food))
    }

    /// FOOD-SYNC-DELTA-2026-11-25: the phone keeps its copy and asks only for what changed since the
    /// last stamp (site or app edits and deletions). With no change the server reads no rows. The check
    /// runs at most every few minutes unless this phone has edits to send; it never blocks the app.
    static let foodsStampKey = "lifeos-online-foods-stamp-95"
    private static let foodsCheckedKey = "lifeos-online-foods-checked-95"
    static let foodsCheckInterval: TimeInterval = 300

    private func syncFoods(_ read: Reader) async throws {
        if !defaults.bool(forKey: Self.foodsTransferredKey) {
            _ = try await read("listFoods", []) // also tells whether the server offers these methods
            let foods = localFoods()
            for start in stride(from: 0, to: foods.count, by: 200) {
                let chunk = try foods[start..<min(foods.count, start + 200)].map(appJSON)
                _ = try await read("importFoods", [.array(chunk)])
            }
            defaults.set(true, forKey: Self.foodsTransferredKey)
            pendingFoods = []
        }
        let local = Dictionary(localFoods().map { ($0.id, $0) }, uniquingKeysWith: { a, _ in a })
        var remaining: [FoodChange] = []
        let hadPending = !pendingFoods.isEmpty
        for change in pendingFoods {
            do {
                if change.delete { _ = try await read("deleteFood", [.string(change.id)]) }
                else if let food = local[change.id] { _ = try await read("saveFood", [try appJSON(food)]) }
            } catch let error as NativeRequestRejected where !error.message.contains("Operazione non disponibile") {
                continue // A rejected food is dropped: the server copy is read back below.
            } catch { remaining.append(change) }
        }
        pendingFoods = remaining
        let stamp = defaults.string(forKey: Self.foodsStampKey)
        let checked = defaults.double(forKey: Self.foodsCheckedKey)
        let now = Date().timeIntervalSince1970
        guard hadPending || stamp == nil || now - checked >= Self.foodsCheckInterval else { return }
        let value: JSONValue
        do { value = try await read("listFoodChanges", [stamp.map(JSONValue.string) ?? .null]) }
        catch let error as NativeRequestRejected where error.message.contains("Operazione non disponibile") {
            // Gateway not updated yet: the old full download, without blocking local edits.
            let all = try await read("listFoods", [])
            if remaining.isEmpty { defaults.set(try JSONEncoder().encode(all.object.records("foods").compactMap(Self.food)), forKey: Self.foodsKey) }
            return
        }
        defaults.set(now, forKey: Self.foodsCheckedKey)
        let changes = value.object
        let unsent = Set(remaining.map(\.id)) // edits still on this phone win until they reach the server
        let merged = Self.merge(local: localFoods(), changes: changes, keeping: unsent)
        if let merged { defaults.set(try JSONEncoder().encode(merged), forKey: Self.foodsKey) }
        let next = changes.text("stamp")
        if !next.isEmpty { defaults.set(next, forKey: Self.foodsStampKey) }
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

    // MARK: Bloom

    private static let appleEpoch = 978_307_200.0
    nonisolated static func unix(_ reference: Double) -> Double { reference > 1.5e9 ? reference : reference + appleEpoch }
    nonisolated static func reference(_ unix: Double) -> Double { unix > 1.5e9 ? unix - appleEpoch : unix }

    /// Local note → server payload. Attachment bytes stay on the device.
    nonisolated static func payload(_ item: Record) -> Record {
        var out = item
        out.removeValue(forKey: "data")
        if case .array(let files)? = item["noteFiles"] {
            out["noteFiles"] = .array(files.map { file in var f = file.object; f.removeValue(forKey: "data"); return .object(f) })
        }
        for key in ["modifiedAt", "trashedAt", "createdAt", "capturedAt"] {
            if let v = item[key], case .number(let n) = v { out[key] = .number(unix(n)) }
        }
        return out
    }

    /// Server note → local note, keeping the attachments this device already has.
    nonisolated static func note(_ row: Record, local: Record?) -> Record {
        var out = row.record("app")
        out.removeValue(forKey: "noteFiles") // file bytes exist only where they were attached
        for (key, value) in local ?? [:] where ["data", "lifeosFileSHA256", "lifeosFileBytes", "noteFiles", "fileName", "contentType"].contains(key) { out[key] = value }
        out["id"] = .string(row.text("id"))
        let kind = row.text("kind")
        out["kind"] = .string(["text", "link", "image", "file"].contains(kind) ? kind : (row.text("url").isEmpty ? "text" : "link"))
        out["title"] = .string(row.text("title"))
        out["urlString"] = .string(row.text("url"))
        out["notes"] = .string(row.text("notes"))
        let tags = row["tags"]?.array ?? []
        out["tagIDs"] = .array(tags)
        if out.text("collectionID").isEmpty || !tags.contains(.string(out.text("collectionID"))) { out["collectionID"] = tags.first ?? .null }
        out["place"] = row["place"].flatMap { $0 == .null ? nil : $0 } ?? .null
        out["archived"] = .bool(row.flag("archived"))
        out["trashedAt"] = row["trashedAt"].flatMap { $0 == .null ? nil : .number(reference($0.number)) } ?? .null
        out["modifiedAt"] = .number(reference(row.amount("modifiedAt")))
        for key in ["createdAt", "capturedAt"] { if let v = out[key], case .number(let n) = v { out[key] = .number(reference(n)) } }
        // A note created elsewhere whose file is not on this device is shown as a note.
        if ["image", "file"].contains(out.text("kind")), out.text("lifeosFileSHA256").isEmpty, out["data"] == nil {
            out["kind"] = .string(out.text("urlString").isEmpty ? "text" : "link")
        }
        // Shape the app validates: text only on text notes, a capture date on every note.
        if out.text("kind") == "text" {
            out["text"] = .string(row.text("body"))
            if out.text("text").trimmingCharacters(in: .whitespacesAndNewlines).isEmpty && out.text("title").isEmpty { out["title"] = .string("Nota") }
        } else {
            out["text"] = .null
            if !row.text("body").isEmpty && out.text("notes").isEmpty { out["notes"] = .string(row.text("body")) }
        }
        if out["capturedAt"] == nil || out["capturedAt"] == .null { out["capturedAt"] = out["createdAt"] ?? out["modifiedAt"] ?? .number(0) }
        return out
    }

    private func syncBloom(_ read: Reader) async throws {
        var archive = bloom.archive
        if archive.lifeosTransferred93 != true {
            let collections = archive.collections.map(JSONValue.object)
            let items = archive.items.map { JSONValue.object(Self.payload($0)) }
            var first = true
            for start in stride(from: 0, to: max(items.count, 1), by: 60) {
                let chunk = Array(items[min(start, items.count)..<min(items.count, start + 60)])
                let batch: Record = ["collections": .array(first ? Array(collections.prefix(300)) : []), "items": .array(chunk)]
                first = false
                if chunk.isEmpty && collections.isEmpty { break }
                _ = try await read("importBloom", [.object(batch)])
            }
            for extra in stride(from: 300, to: collections.count, by: 300) {
                _ = try await read("importBloom", [.object(["collections": .array(Array(collections[extra..<min(collections.count, extra + 300)])), "items": .array([])])])
            }
            archive = bloom.archive
            archive.lifeosTransferred93 = true
            archive.lifeosPendingItems = []; archive.lifeosDeletedItems = []
            archive.lifeosPendingCollections = []; archive.lifeosDeletedCollections = []
            try bloom.applyServer(archive)
        }
        let current = bloom.archive
        let hadChanges = [current.lifeosPendingItems, current.lifeosDeletedItems, current.lifeosPendingCollections, current.lifeosDeletedCollections]
            .contains { !($0 ?? []).isEmpty }
        if hadChanges { try await sendBloomChanges(read) }
        else if bloomProblem != nil { bloomProblem = nil }
        guard hadChanges || Date().timeIntervalSince(lastBloomRead) >= bloomReadInterval else { return }
        try await readBloom(read)
        lastBloomRead = Date()
    }

    private func sendBloomChanges(_ read: Reader) async throws {
        let snapshot = bloom.archive
        let snapshotByID = Dictionary(snapshot.items.map { ($0.text("id"), $0) },
                                      uniquingKeysWith: { first, _ in first })
        var modified = snapshot.lifeosServerModified ?? [:]
        var failedItems = Set<String>(), failedDeletes = Set<String>(), failedCollections = Set<String>(), failedCollectionDeletes = Set<String>()
        var conflicts: [Record] = []
        // A refused or failed change stays pending and is shown; it is never dropped silently.
        var refusal: String?, unsent = false
        func attempt(_ body: () async throws -> Void, failed: () -> Void) async throws {
            do { try await body() }
            catch let error as NativeRequestRejected where !error.message.contains("Operazione non disponibile") { refusal = refusal ?? error.message; failed() }
            catch let error as NativeRequestRejected { throw error }
            catch { unsent = true; failed() }
        }
        for id in snapshot.lifeosPendingCollections ?? [] {
            guard let c = snapshot.collections.first(where: { $0.text("id") == id }) else { continue }
            try await attempt({ _ = try await read("saveBloomCollection", [.object(c)]) }, failed: { failedCollections.insert(id) })
        }
        for id in snapshot.lifeosPendingItems ?? [] {
            guard let item = snapshotByID[id] else { continue }
            var body = Self.payload(item)
            if let known = modified[id] { body["expectModifiedAt"] = .number(known) }
            try await attempt({
                var result = try await read("saveBloomItem", [.object(body)]).object
                if result.flag("conflict") {
                    let current = result.record("current")
                    // The most recent edit wins: the device edit time against the site's.
                    if Self.unix(item.amount("modifiedAt")) > current.amount("modifiedAt") {
                        body.removeValue(forKey: "expectModifiedAt")
                        result = try await read("saveBloomItem", [.object(body)]).object
                    } else { conflicts.append(current); return }
                }
                if result.amount("modifiedAt") > 0 { modified[id] = result.amount("modifiedAt") }
            }, failed: { failedItems.insert(id) })
        }
        for id in snapshot.lifeosDeletedItems ?? [] {
            try await attempt({
                _ = try await read("trashBloomItem", [.string(id), .bool(true)])
                _ = try await read("deleteBloomItem", [.string(id)])
                modified.removeValue(forKey: id)
            }, failed: { failedDeletes.insert(id) })
        }
        for id in snapshot.lifeosDeletedCollections ?? [] {
            try await attempt({ _ = try await read("deleteBloomCollection", [.string(id)]) }, failed: { failedCollectionDeletes.insert(id) })
        }
        var next = bloom.archive
        // Keep only what failed, plus anything changed while sending.
        func keep(_ current: [String]?, _ sent: [String]?, _ failed: Set<String>) -> [String] {
            let sentSet = Set(sent ?? [])
            return (current ?? []).filter { !sentSet.contains($0) || failed.contains($0) }
        }
        let changedWhileSending = Set(next.items.compactMap { item -> String? in
            let id = item.text("id")
            return snapshotByID[id] != item ? id : nil
        })
        next.lifeosPendingItems = keep(next.lifeosPendingItems, snapshot.lifeosPendingItems, failedItems.union(changedWhileSending))
        next.lifeosDeletedItems = keep(next.lifeosDeletedItems, snapshot.lifeosDeletedItems, failedDeletes)
        next.lifeosPendingCollections = keep(next.lifeosPendingCollections, snapshot.lifeosPendingCollections, failedCollections)
        next.lifeosDeletedCollections = keep(next.lifeosDeletedCollections, snapshot.lifeosDeletedCollections, failedCollectionDeletes)
        // A more recent site edit replaces the device copy.
        for current in conflicts where !current.text("id").isEmpty {
            let id = current.text("id")
            let local = next.items.first { $0.text("id") == id }
            next.items.removeAll { $0.text("id") == id }
            next.items.append(Self.note(current, local: local))
            modified[id] = current.amount("modifiedAt")
        }
        next.lifeosServerModified = modified
        try bloom.applyServer(next)
        if let refusal { bloomProblem = "Il server ha rifiutato una modifica: " + refusal }
        else if unsent { bloomProblem = "Alcune modifiche non sono ancora partite, riprovo." }
        else { bloomProblem = nil }
    }

    private func readBloom(_ read: Reader) async throws {
        let value = try await read("getBloom", []).object
        let start = bloom.archive
        let pending = Set(start.lifeosPendingItems ?? []).union(start.lifeosDeletedItems ?? [])
        let pendingCollections = Set(start.lifeosPendingCollections ?? []).union(start.lifeosDeletedCollections ?? [])
        var modified = start.lifeosServerModified ?? [:]
        let local = Dictionary(start.items.map { ($0.text("id"), $0) }, uniquingKeysWith: { a, _ in a })
        var items: [Record] = []
        for row in value.records("items") {
            let id = row.text("id")
            guard !id.isEmpty else { continue }
            if pending.contains(id) { if let mine = local[id] { items.append(mine) }; continue }
            let stamp = row.amount("modifiedAt")
            if let mine = local[id], modified[id] == stamp { items.append(mine); continue }
            var full = row
            // The list intentionally trims these fields. A failed or stale detail must
            // not replace a complete local copy or acknowledge a revision never read.
            if row.integer("bodyLength") > 300 || row.text("notes").utf16.count >= 300 {
                do {
                    let detail = try await read("getBloomItem", [.string(id)]).object
                    guard detail.text("id") == id, detail.amount("modifiedAt") == stamp,
                          detail.text("body").utf16.count == detail.integer("bodyLength") else {
                        if let mine = local[id] { items.append(mine) }
                        continue
                    }
                    full = detail
                } catch is CancellationError {
                    throw CancellationError()
                } catch {
                    if let mine = local[id] { items.append(mine) }
                    continue
                }
            }
            items.append(Self.note(full, local: local[id]))
            modified[id] = stamp
        }
        // The awaits above let the user keep editing: whatever changed on the phone in the meantime
        // is taken from the archive as it is now, never overwritten by the older snapshot.
        var next = bloom.archive
        let latestDeleted = Set(next.lifeosDeletedItems ?? [])
        let latestPending = Set(next.lifeosPendingItems ?? []).union(latestDeleted)
        let latestByID = Dictionary(next.items.map { ($0.text("id"), $0) }, uniquingKeysWith: { a, _ in a })
        items = items.compactMap { item in
            let id = item.text("id")
            if latestDeleted.contains(id) { return nil }
            if latestPending.contains(id), let mine = latestByID[id] { return mine }
            return item
        }
        // Notes still waiting to be sent stay; anything else missing was removed on the site.
        for id in latestPending where !items.contains(where: { $0.text("id") == id }) { if let mine = latestByID[id], !latestDeleted.contains(id) { items.append(mine) } }
        let latestDeletedCollections = Set(next.lifeosDeletedCollections ?? [])
        let latestPendingCollections = Set(next.lifeosPendingCollections ?? []).union(latestDeletedCollections).union(pendingCollections)
        var collections = value.records("collections").map { row -> Record in
            var c = row.record("doc"); c["id"] = .string(row.text("id")); c["name"] = .string(row.text("name"))
            if case .number(let created)? = c["createdAt"] { c["createdAt"] = .number(Self.reference(created)) } else { c["createdAt"] = .number(0) }
            c.removeValue(forKey: "modifiedAt")
            return c
        }.filter { !latestPendingCollections.contains($0.text("id")) }
        collections += next.collections.filter { latestPendingCollections.contains($0.text("id")) && !latestDeletedCollections.contains($0.text("id")) }
        let serverIDs = Set(value.records("items").map { $0.text("id") })
        for id in modified.keys where !serverIDs.contains(id) { modified.removeValue(forKey: id) }
        next.items = items; next.collections = collections; next.lifeosServerModified = modified
        try bloom.applyServer(next)
    }

    /// One file with everything the user owns on the device and the server copy of
    /// Bloom and foods; the permanent "Esporta backup completo" in Impostazioni.
    func fullBackup(app: Data?) throws -> Data {
        var out: Record = ["format": .string("LifeOS"), "version": .int(93), "createdAt": .string(ISO8601DateFormatter().string(from: Date()))]
        out["bloom"] = try JSONDecoder().decode(JSONValue.self, from: bloom.export())
        out["personalFoods"] = .array(try localFoods().map(appJSON))
        if let app, let value = try? JSONDecoder().decode(JSONValue.self, from: app) { out["app"] = value }
        let encoder = JSONEncoder(); encoder.outputFormatting = [.prettyPrinted, .sortedKeys]
        return try encoder.encode(JSONValue.object(out))
    }
}
