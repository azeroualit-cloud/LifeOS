import Foundation

/// Shared food diary (FOOD-DIARY-SERVER-2026-11-22): meals are logged on the phone and can be
/// edited from the PC. The server keeps one row per meal; the most recent change wins and
/// deletions travel as tombstones. Weight stays in Apple Health only.
/// The phone sends its own changes, then applies the server's newer ones to Apple Health.
@MainActor final class NativeFoodDiarySync {
    static let shared = NativeFoodDiarySync()
    typealias Reader = NativeOnlineSync.Reader

    static let transferredKey = "lifeos-food-diary-transferred-93"
    static let pendingKey = "lifeos-food-diary-pending-93"
    static let cursorKey = "lifeos-food-diary-cursor-93"
    static let reconciledKey = "lifeos-food-diary-reconciled-109"

    struct Change: Codable, Hashable {
        var id: String
        var deleted: Bool
        var modified: Double
        // Previously persisted changes decode with nil. Two local edits may
        // share a millisecond but only the exact queued event can be cleared.
        var event: UUID? = UUID()
    }

    private let defaults: UserDefaults
    private let store: NativeNutritionStore
    private var syncing = false
    private struct Journal: Codable {
        var owner: [String]?
        var attempts: [String: Attempt] = [:]
        var queue: [Change]?
        var staging: Change?
        var stagingRevision: Int?
        var transferred: Bool?
        var reconciled: Bool?
        // Versions for queued edits that arrived while an import was pending.
        var revisions: [String: Int]?
    }
    private func journal(beforeLocalWrite: Bool = false) throws -> Journal {
        var value: Journal
        do {
            value = try JSONDecoder().decode(Journal.self, from: Data(contentsOf: store.diaryJournalURL))
        } catch CocoaError.fileReadNoSuchFile {
            value = Journal()
        }
        // nil means a pre-journal queue. An explicitly empty array is final.
        if value.queue == nil {
            if let data = defaults.data(forKey: Self.pendingKey) {
                value.queue = try JSONDecoder().decode([Change].self, from: data)
            } else { value.queue = [] }
        }
        if value.transferred == nil { value.transferred = defaults.bool(forKey: Self.transferredKey) }
        if value.reconciled == nil { value.reconciled = defaults.bool(forKey: Self.reconciledKey) }
        if let staged = value.staging, store.loaded, beforeLocalWrite || !store.busy {
            let local = store.entries.first { $0.id.uuidString == staged.id }
            let committed = staged.deleted ? local == nil :
                (local?.confirmed == true && local?.deletionPending != true &&
                 local?.revision == value.stagingRevision &&
                 local?.modifiedAt.map(Self.millis) == staged.modified)
            if committed {
                value.queue?.removeAll { $0.id == staged.id }
                value.queue?.append(staged)
            }
            // Before the provisional index write, no HealthKit mutation can
            // have started. Keep the prior queue when the old index survived.
            let untouched = local == nil || (local?.confirmed == true && local?.deletionPending != true)
            if committed || untouched {
                value.staging = nil
                value.stagingRevision = nil
                // Materialize the event before a remote restore can change
                // the index used to prove that the local write completed.
                try persist(value)
            }
        }
        return value
    }
    private func persist(_ value: Journal) throws {
        try JSONEncoder().encode(value).write(to: store.diaryJournalURL, options: [.atomic, .completeFileProtection])
    }
    private struct Attempt: Codable {
        let token: UUID
        let original: Change?
        let stamp: Double
    }

    // The local HealthKit diary is shared by this installation. Never replay
    // it automatically into a different server or account after reconfiguration.
    func bindDiary(endpoint: String, account: String) throws {
        let owner = [endpoint, account]
        var current = try journal()
        if let bound = current.owner {
            guard bound == owner else {
                throw NativeRequestRejected(status: 409, message: "Il diario locale è associato a un altro account o server.")
            }
        } else {
            current.owner = owner
            try persist(current)
        }
    }

    // Store only identifiers and timestamps, never the meal or credentials.
    private func markBatch(_ batch: [JSONValue], snapshot: [Change]) throws -> [JSONValue] {
        var current = try journal()
        var marked = [JSONValue]()
        for value in batch {
            var row = value.object
            let key = row.text("id")
            let attempt = Attempt(token: UUID(), original: snapshot.first { $0.id == key },
                                  stamp: row.amount("modified"))
            current.attempts[key] = attempt
            var app = row.record("app")
            app["diaryImportEvent"] = .string(attempt.token.uuidString)
            row["app"] = .object(app)
            marked.append(.object(row))
        }
        try persist(current)
        return marked
    }

    private func recoverAttempts(_ read: Reader, supported: Bool) async throws -> Set<String>? {
        let attempts = try journal().attempts
        if attempts.isEmpty { return [] }
        guard supported else { return nil }
        var recovered = Set<String>()
        let keys = Array(attempts.keys)
        for start in stride(from: 0, to: keys.count, by: 80) {
            let group = Set(keys[start..<min(start + 80, keys.count)])
            let result = try await read("listFoodDiary", [.number(Double.greatestFiniteMagnitude),
                                                          .array(group.map(JSONValue.string))]).object
            guard result["importLookup"] == .bool(true), case .array(let rows)? = result["entries"] else { return nil }
            var seen = Set<String>()
            var receipts = [UUID: Record]()
            var originals = Set<Change>()
            let currentQueue = try queued()
            for value in rows {
                let row = value.object
                guard let id = Self.validatedID(row), group.contains(id.uuidString),
                      seen.insert(id.uuidString).inserted, let attempt = attempts[id.uuidString] else { return nil }
                let key = id.uuidString
                if row.record("app").text("diaryImportEvent") == attempt.token.uuidString,
                   row["modified"] == .number(attempt.stamp), row["revision"] == .int(0),
                   row["deleted"] == .bool(false) {
                    receipts[id] = row
                    if let original = attempt.original { originals.insert(original) }
                } else if let current = currentQueue.first(where: { $0.id == key }), current != attempt.original {
                    // A third party changed the row too. Keep the newer local edit.
                    throw NativeRequestRejected(status: 409, message: "Il diario è cambiato anche sul server. Modifica locale conservata.")
                }
            }
            // Validate the entire reply before acknowledging any member.
            try acknowledge(originals, receipts: receipts)
            for (id, row) in receipts {
                recovered.insert(id.uuidString)
                remember(row, id: id)
            }
        }
        return recovered
    }
    init(defaults: UserDefaults = .standard, store: NativeNutritionStore? = nil) {
        self.defaults = defaults
        self.store = store ?? .shared
    }

    /// Hooks the diary to the store: every local save or deletion is queued for the server.
    func connect(onChange: @escaping () -> Void) {
        store.checkDiaryJournal = { [weak self] in
            guard let self else { throw CancellationError() }
            _ = try self.journal(beforeLocalWrite: true)
        }
        store.prepareDiaryChange = { [weak self] entry, deleting in
            guard let self else { throw CancellationError() }
            var value = try self.journal()
            if let staged = value.staging, staged.id != entry.id.uuidString {
                throw NativeRequestRejected(status: 409, message: "Completa prima la modifica del diario in sospeso.")
            }
            value.staging = Change(id: entry.id.uuidString, deleted: deleting,
                                   modified: Self.millis(deleting ? Date() : (entry.modifiedAt ?? entry.date)))
            value.stagingRevision = entry.revision
            try self.persist(value)
        }
        store.onLocalChange = { _ in onChange() }
    }

    // Diagnostics only. Delivery always uses the throwing reader.
    var pending: [Change] { (try? queued()) ?? [] }
    private func queued() throws -> [Change] {
        let value = try journal()
        guard value.staging == nil, !store.busy else {
            throw NativeRequestRejected(status: 409, message: "Completa la modifica locale del diario prima della sincronizzazione.")
        }
        return value.queue ?? []
    }
    func enqueue(_ change: Change) throws {
        var value = try journal()
        value.queue?.removeAll { $0.id == change.id }
        value.queue?.append(change)
        try persist(value)
    }

    // MARK: Mapping

    nonisolated static func millis(_ date: Date) -> Double { (date.timeIntervalSince1970 * 1000).rounded() }
    nonisolated static func iso(_ date: Date) -> String {
        let f = ISO8601DateFormatter(); f.formatOptions = [.withInternetDateTime, .withFractionalSeconds]
        return f.string(from: date)
    }
    nonisolated static func date(_ text: String) -> Date? {
        let f = ISO8601DateFormatter(); f.formatOptions = [.withInternetDateTime, .withFractionalSeconds]
        if let d = f.date(from: text) { return d }
        f.formatOptions = [.withInternetDateTime]
        return f.date(from: text)
    }
    nonisolated static func number(_ value: Decimal?) -> JSONValue {
        guard let value else { return .null }
        return .number(NSDecimalNumber(decimal: value).doubleValue)
    }

    /// Local entry → server row: readable fields for the site plus the complete app entry.
    nonisolated static func row(_ entry: NativeNutritionEntry) throws -> Record {
        let app = try JSONDecoder().decode(JSONValue.self, from: JSONEncoder().encode(entry))
        return [
            "id": .string(entry.id.uuidString),
            "at": .string(iso(entry.date)),
            "name": .string(entry.foodName ?? ""),
            "grams": number(entry.portionGrams),
            "ml": number(entry.portionMillilitres),
            "kcal": number(entry.calories),
            "protein": number(entry.protein),
            "carbs": number(entry.carbohydrate),
            "fat": number(entry.fat),
            "fibre": number(entry.fibre),
            "revision": .int(0),
            "modified": .number(millis(entry.modifiedAt ?? entry.date)),
            "app": app,
        ]
    }

    // A deletion can lack a meal payload. If it does carry an embedded ID,
    // verify it before any action on the local store or Health writer.
    nonisolated static func validatedID(_ row: Record) -> UUID? {
        guard let id = UUID(uuidString: row.text("id")) else { return nil }
        if let embedded = row.record("app")["id"] {
            guard case .string(let raw) = embedded, UUID(uuidString: raw) == id else { return nil }
        }
        return id
    }

    /// Server row → entry. The complete app entry is the base; the fields the site can edit
    /// (time, name, quantity, macros) come from the row. A meal added on the site has no app part.
    nonisolated static func entry(_ row: Record) -> NativeNutritionEntry? {
        guard let id = validatedID(row), let at = date(row.text("at")) else { return nil }
        // A partial app payload is still meaningful. Supply only the required fields
        // missing from legacy rows. Do not silently downgrade an invalid payload to food.
        var app = row.record("app")
        let required: Record = [
            "id": .string(id.uuidString), "revision": .int(0), "confirmed": .bool(false),
            "date": .number(at.timeIntervalSinceReferenceDate),
            "protein": .int(0), "carbohydrate": .int(0), "fat": .int(0)
        ]
        for (key, value) in required where app[key] == nil || app[key] == .null {
            app[key] = value
        }
        guard let data = try? JSONEncoder().encode(JSONValue.object(app)),
              var base = try? JSONDecoder().decode(NativeNutritionEntry.self, from: data),
              base.id == id else { return nil }
        func decimal(_ key: String) -> Decimal? {
            guard case .number(let value)? = row[key], value.isFinite, value >= 0 else { return nil }
            return Decimal(string: String(format: "%.3f", value), locale: Locale(identifier: "en_US_POSIX"))
        }
        base.date = at
        base.foodName = row.text("name").isEmpty ? base.foodName : row.text("name")
        if let grams = decimal("grams") { base.portionGrams = grams }
        if let ml = decimal("ml") { base.portionMillilitres = ml }
        base.protein = decimal("protein") ?? base.protein
        base.carbohydrate = decimal("carbs") ?? base.carbohydrate
        base.fat = decimal("fat") ?? base.fat
        base.fibre = decimal("fibre") ?? base.fibre
        if let kcal = decimal("kcal") { base.labelCalories = kcal }
        // Only the local store advances the HealthKit sample version.
        base.revision = 0
        base.modifiedAt = Date(timeIntervalSince1970: row.amount("modified") / 1000)
        base.confirmed = false
        base.deletionPending = nil
        return base
    }

    // MARK: Sync

    /// A guarded import must account for each exact requested identity once.
    /// A count alone, ambiguous IDs or a malformed row cannot acknowledge work.
    nonisolated static func validatedImportReceipt(_ result: Record, sent: [JSONValue]) -> (inserted: [UUID: Record], conflicts: [Record])? {
        guard case .array(let accepted)? = result["inserted"], case .array(let rejected)? = result["conflicts"],
              result["saved"] == .int(accepted.count), result["skipped"] == .int(rejected.count),
              accepted.count + rejected.count == sent.count else { return nil }
        var expected = [UUID: Record]()
        for value in sent {
            guard case .object(let row) = value, let id = validatedID(row), expected[id] == nil else { return nil }
            expected[id] = row
        }
        var inserted = [UUID: Record](), conflicts = [Record](), seen = Set<UUID>()
        for value in accepted {
            guard case .object(let row) = value, let id = validatedID(row), let original = expected[id],
                  seen.insert(id).inserted, row["modified"] == original["modified"],
                  row["revision"] == original["revision"],
                  case .number(let stamp)? = row["modified"], stamp.isFinite, stamp > 0,
                  case .number(let rawRevision)? = row["revision"], let revision = Int(exactly: rawRevision), revision >= 0 else { return nil }
            inserted[id] = row
        }
        for value in rejected {
            guard case .object(let row) = value, let id = validatedID(row), expected[id] != nil,
                  seen.insert(id).inserted, case .bool(_)? = row["deleted"],
                  case .number(let stamp)? = row["modified"], stamp.isFinite, stamp > 0,
                  case .number(let rawRevision)? = row["revision"], let revision = Int(exactly: rawRevision), revision >= 0 else { return nil }
            conflicts.append(row)
        }
        guard seen.count == expected.count else { return nil }
        return (inserted, conflicts)
    }

    /// Keep a stable snapshot, but encode only the batch being uploaded.
    private func upload(_ entries: [NativeNutritionEntry], via read: Reader,
                        guarded: Bool, initial: Bool, journaled: Bool = false) async throws -> Bool {
        guard !entries.isEmpty else { return true }
        let snapshot = try queued()
        var known = [UUID: Record]()
        if !guarded || !initial {
            // Legacy Workers have no atomic insert-only operation. Never treat a
            // truncated response or a failed lookup as proof of absence.
            let response = try await read("listFoodDiary", [.number(0)]).object
            guard case .array(let rows)? = response["entries"], guarded || rows.count < 5000 else { return false }
            for value in rows {
                let row = value.object
                if UUID(uuidString: row.text("id")) == nil && !row.text("id").isEmpty { continue }
                guard let id = Self.validatedID(row), known[id] == nil else { return false }
                known[id] = row
            }
        }
        for start in stride(from: 0, to: entries.count, by: 200) {
            try Task.checkCancellation()
            let slice = entries[start..<min(entries.count, start + 200)]
            let missing = slice.filter { known[$0.id] == nil }
            var conflicts = slice.compactMap { known[$0.id] }
            var inserted = [UUID: Record]()
            if !missing.isEmpty {
                var batch = try missing.map { JSONValue.object(try Self.row($0)) }
                if journaled { batch = try markBatch(batch, snapshot: snapshot) }
                var args: [JSONValue] = [.array(batch)]
                if guarded { args.append(.object(["missingOnly": .bool(true)])) }
                let result = try await read("importFoodDiary", args).object
                if guarded {
                    guard let receipt = Self.validatedImportReceipt(result, sent: batch) else { return false }
                    inserted = receipt.inserted
                    conflicts += receipt.conflicts
                } else {
                    // Unchanged legacy path: old Workers only acknowledge counts.
                    let rejected = result.records("conflicts")
                    guard result["saved"] == .int(batch.count - rejected.count),
                          result["skipped"] == .int(rejected.count) else { return false }
                    conflicts += rejected
                }
            }
            let ids = Set(slice.map(\.id))
            var seen = Set<UUID>()
            for row in conflicts {
                guard let id = Self.validatedID(row), ids.contains(id), seen.insert(id).inserted else { return false }
                guard initial else { continue } // Ordinary pulls handle already-known meals.
                let key = id.uuidString
                let original = snapshot.first { $0.id == key }
                guard try queued().first(where: { $0.id == key }) == original else {
                    // A newer intent must still compare against the original
                    // server revision rather than overwrite an unseen winner.
                    return false
                }
                guard await restore(row, id: id) else { return false }
            }
            for (id, receipt) in inserted { remember(receipt, id: id) }
            if initial {
                let keys = Set(ids.map(\.uuidString))
                try acknowledge(Set(snapshot.filter { !$0.deleted && keys.contains($0.id) }), receipts: inserted)
            }
        }
        return true
    }

    /// The main actor can receive a new edit while a network call is suspended.
    private func acknowledge(_ changes: Set<Change>, receipts: [UUID: Record] = [:]) throws {
        guard !changes.isEmpty || !receipts.isEmpty else { return }
        var state = try journal()
        state.queue?.removeAll { changes.contains($0) }
        var versions = state.revisions ?? [:]
        for change in changes { versions[change.id] = nil }
        for (id, receipt) in receipts {
            let key = id.uuidString
            if state.queue?.contains(where: { $0.id == key }) == true || state.staging?.id == key {
                versions[key] = receipt.integer("revision")
            }
        }
        state.revisions = versions
        try persist(state)
    }

    // A server version is valid only after the row has been mirrored locally.
    // Keep it outside the HealthKit model, including across app restarts.
    private func versionKey(_ id: String) -> String { "lifeos-diary-server-revision-" + id.uppercased() }
    private func expected(_ id: String) -> JSONValue? {
        guard let value = defaults.object(forKey: versionKey(id)) as? Int else { return nil }
        return .int(value)
    }
    private func remember(_ row: Record, id: UUID) {
        guard case .number(let value)? = row["revision"], let revision = Int(exactly: value),
              revision >= 0 else { return }
        defaults.set(revision, forKey: versionKey(id.uuidString))
    }

    private func restore(_ row: Record, id: UUID) async -> Bool {
        guard Self.validatedID(row) == id, row.amount("modified").isFinite,
              row.amount("modified") > 0 else { return false }
        if row["deleted"] == .bool(true) {
            guard await store.applyRemoteDeletion(id) else { return false }
            defaults.removeObject(forKey: versionKey(id.uuidString))
        } else {
            guard row["deleted"] == .bool(false), let entry = Self.entry(row),
                  await store.applyRemote(entry) else { return false }
            remember(row, id: id)
        }
        return true
    }

    /// Reconcile an explicit deletion response even if the latest row is
    /// already behind the pull cursor. Keep uncertain outcomes pending.
    private func reconcileDeletion(_ change: Change, result: Record) async throws -> Bool {
        guard try queued().contains(change) else { return true } // superseded while awaiting reply
        guard let id = UUID(uuidString: change.id) else { return false }
        if result["deleted"] == .bool(true) {
            // A previous rejected attempt may have partially restored this row.
            return await store.applyRemoteDeletion(id)
        }
        guard result["deleted"] == .bool(false) else { return false }
        // The Worker returns explicit false without entry only for an absent row.
        guard let value = result["entry"] else { return await store.applyRemoteDeletion(id) }
        guard case .object(let row) = value else { return false }
        return await restore(row, id: id)
    }

    private func sendEdit(_ change: Change, via read: Reader) async throws -> Bool {
        guard let id = UUID(uuidString: change.id),
              let entry = store.entries.first(where: { $0.id == id }) else { return false }
        if !entry.confirmed {
            // A failed HealthKit mirror can leave the winning row unconfirmed.
            // Never upload that intermediate copy as a new user edit.
            let rows = try await read("listFoodDiary", [.number(0)]).object.records("entries")
            guard try queued().contains(change), let row = rows.first(where: { Self.validatedID($0) == id })
            else { return false }
            return await restore(row, id: id)
        }
        var payload = try Self.row(entry)
        payload["expectRevision"] = try journal().revisions?[change.id].map(JSONValue.int) ?? expected(change.id)
        let result = try await read("saveFoodDiaryEntry", [.object(payload)]).object
        guard case .bool(let saved)? = result["saved"], case .object(let row)? = result["entry"],
              Self.validatedID(row) == id else { return false }
        if saved && row["modified"] == payload["modified"] && row["deleted"] == .bool(false) {
            remember(row, id: id)
            return true
        }
        guard try queued().contains(change) else { return false }
        return await restore(row, id: id)
    }

    /// Sends local changes, then applies the server's newer ones. A Worker without the diary
    /// methods leaves everything on the phone unchanged.
    func sync(_ read: Reader) async throws {
        guard !syncing else { return }
        guard store.loaded else {
            throw NativeRequestRejected(status: 409, message: "Archivio nutrizione non disponibile. Riprova dopo lo sblocco.")
        }
        syncing = true
        defer { syncing = false }
        _ = try queued()
        let probe: Record
        do { probe = try await read("listFoodDiary", [.number(Double.greatestFiniteMagnitude)]).object }
        catch let error as NativeRequestRejected where error.message.contains("Operazione non disponibile") { return }

        let guarded = probe["missingOnly"] == .bool(true)
        let hasReceipts = probe["missingOnlyReceipts"] == .int(1)
        if try journal().transferred != true {
            // Old experimental guarded import without explicit receipts is not
            // silently treated as a legacy overwrite-capable protocol.
            guard !guarded || hasReceipts else { return }
            let supported = guarded && hasReceipts && probe["importLookup"] == .bool(true)
            guard let recovered = try await recoverAttempts(read, supported: supported) else { return }
            let history = store.entries.filter {
                $0.confirmed && $0.deletionPending != true && !recovered.contains($0.id.uuidString)
            }
            guard try await upload(history, via: read, guarded: guarded, initial: true, journaled: supported) else { return }
            var completed = try journal()
            completed.transferred = true
            completed.reconciled = true
            completed.attempts.removeAll()
            try persist(completed)
            defaults.set(true, forKey: Self.transferredKey)
            defaults.set(true, forKey: Self.reconciledKey)
        }

        let snapshot = try queued()
        var sent = Set<Change>()
        for change in snapshot {
            guard try queued().contains(change) else { continue }
            do {
                if change.deleted {
                    var args: [JSONValue] = [.string(change.id), .number(change.modified)]
                    if let revision = try journal().revisions?[change.id].map(JSONValue.int) ?? expected(change.id) { args.append(revision) }
                    let result = try await read("deleteFoodDiaryEntry", args).object
                    if try await reconcileDeletion(change, result: result) {
                        if result["entry"] == nil, try queued().contains(change) {
                            defaults.removeObject(forKey: versionKey(change.id))
                        }
                        sent.insert(change)
                    }
                } else if try await sendEdit(change, via: read) {
                    sent.insert(change)
                }
            } catch { continue } // Uncertain outcomes remain queued.
        }
        try acknowledge(sent)
        guard try queued().isEmpty else { return } // keep unsent edits until they reach the server

        // HEALTH-MIRROR-109: once, the meals of this diary that never reached the server are sent (2 found on 14/12).
        // A meal deleted on the server stays deleted: only ids the server has never seen are sent.
        if try journal().reconciled != true {
            guard !guarded || hasReceipts else { return }
            let history = store.entries.filter { $0.confirmed && $0.deletionPending != true }
            guard try await upload(history, via: read, guarded: guarded, initial: false) else { return }
            var completed = try journal()
            completed.reconciled = true
            try persist(completed)
            defaults.set(true, forKey: Self.reconciledKey)
        }

        let since = defaults.double(forKey: Self.cursorKey)
        let response = try await read("listFoodDiary", [.number(since)]).object
        var cursor = since
        for row in response.records("entries").sorted(by: { $0.amount("modified") < $1.amount("modified") }) {
            guard let id = Self.validatedID(row) else { cursor = max(cursor, row.amount("modified")); continue }
            guard try !queued().contains(where: { $0.id == id.uuidString }) else { return }
            let local = store.entries.first { $0.id == id }
            let localModified = local.map { Self.millis($0.modifiedAt ?? $0.date) } ?? 0
            let sameTime = row.amount("modified") == localModified
            let changedVersion = expected(id.uuidString).map { $0 != row["revision"] } ?? false
            if local?.confirmed != false && (row.amount("modified") < localModified ||
                (sameTime && !changedVersion && !row.flag("deleted"))) {
                if row.amount("modified") == localModified && !row.flag("deleted") { remember(row, id: id) }
                cursor = max(cursor, row.amount("modified")); continue
            }
            let applied: Bool
            if row.flag("deleted") {
                applied = await store.applyRemoteDeletion(id)
                if applied { defaults.removeObject(forKey: versionKey(id.uuidString)) }
            } else if let entry = Self.entry(row) {
                applied = await store.applyRemote(entry)
                if applied { remember(row, id: id) }
            }
            else { applied = true }
            guard applied else { return } // retain the previous cursor, including timestamp ties
            cursor = max(cursor, row.amount("modified"))
        }
        defaults.set(cursor, forKey: Self.cursorKey)
    }
}
