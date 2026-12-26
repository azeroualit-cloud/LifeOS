import XCTest
@testable import LifeOSProbe

@MainActor private final class DiaryWriter: NativeNutritionWriting {
    var writes: [NativeNutritionEntry] = []
    var failNextWrite = false
    var deletions: [UUID] = []
    func authorize(includeFibre: Bool) async throws {}
    func write(_ entry: NativeNutritionEntry) async throws {
        if failNextWrite {
            failNextWrite = false
            throw NSError(domain: "DiaryWriter", code: 1)
        }
        writes.append(entry)
    }
    func delete(_ entry: NativeNutritionEntry) async throws { deletions.append(entry.id) }
}

/// FOOD-DIARY-SERVER-2026-11-22: the diary is shared through the server (phone and PC);
/// the most recent change wins; deletions travel; weight is never sent.
@MainActor final class NativeFoodDiarySyncTests: XCTestCase {
    /// Minimal in-memory copy of the diary methods in backend/bloom-foods/bloomfoods.mjs.
    final class Server {
        var offers = true
        var guardedImport = true
        var rows: [String: Record] = [:]
        var calls: [String] = []
        func handle(_ method: String, _ args: [JSONValue]) throws -> JSONValue {
            calls.append(method)
            guard offers else { throw NativeRequestRejected(status: 400, message: "Operazione non disponibile.") }
            switch method {
            case "listFoodDiary":
                let since = args.first?.number ?? 0
                if guardedImport && args.count == 2 {
                    let found = args[1].array.compactMap { rows[$0.string] }.map(JSONValue.object)
                    return .object(["importLookup": .bool(true), "entries": .array(found)])
                }
                return .object(["version": .int(1), "importLookup": .bool(guardedImport), "missingOnly": .bool(guardedImport), "missingOnlyReceipts": .int(guardedImport ? 1 : 0),
                                "entries": .array(rows.values.filter { $0.amount("modified") > since }.map(JSONValue.object))])
            case "importFoodDiary":
                let batch = args[0].array
                if guardedImport && args.count == 2 && args[1].object.flag("missingOnly") {
                    var conflicts: [JSONValue] = [], inserted: [JSONValue] = []
                    for item in batch {
                        if let old = rows[item.object.text("id")] { conflicts.append(.object(old)) }
                        else {
                            let receipt = save(item.object).record("entry")
                            inserted.append(.object(["id": .string(receipt.text("id")), "modified": .number(receipt.amount("modified")), "revision": .int(receipt.integer("revision"))]))
                        }
                    }
                    return .object(["saved": .int(inserted.count), "inserted": .array(inserted),
                                    "skipped": .int(conflicts.count), "conflicts": .array(conflicts)])
                }
                let saved = batch.filter { save($0.object).flag("saved") }.count
                return .object(["saved": .int(saved), "skipped": .int(batch.count - saved)])
            case "saveFoodDiaryEntry":
                return .object(save(args[0].object))
            case "deleteFoodDiaryEntry":
                let id = args[0].string
                guard var row = rows[id] else { return .object(["deleted": .bool(false)]) }
                guard row.amount("modified") <= args[1].number,
                      args.count < 3 || args[2] == row["revision"] else {
                    return .object(["deleted": .bool(false), "entry": .object(row)])
                }
                row["revision"] = .int(row.integer("revision") + 1)
                row["deleted"] = .bool(true); row["modified"] = args[1]; rows[id] = row
                return .object(["deleted": .bool(true)])
            default: throw NativeRequestRejected(status: 400, message: "Operazione non disponibile.")
            }
        }
        private func save(_ row: Record) -> Record {
            let old = rows[row.text("id")]
            if let old, old.amount("modified") > row.amount("modified") ||
                (row["expectRevision"] != nil && row["expectRevision"] != old["revision"]) {
                return ["saved": .bool(false), "entry": .object(old)]
            }
            if old == nil && row["expectRevision"] != nil { return ["saved": .bool(false)] }
            var stored = row
            stored["expectRevision"] = nil
            stored["revision"] = .int(max(row.integer("revision"), (old?.integer("revision") ?? -1) + 1))
            stored["deleted"] = .bool(false); rows[row.text("id")] = stored
            return ["saved": .bool(true), "entry": .object(stored)]
        }
    }

    private func setup(using testDefaults: UserDefaults? = nil) -> (NativeFoodDiarySync, NativeNutritionStore, DiaryWriter, Server, NativeFoodDiarySync.Reader) {
        let defaults = testDefaults ?? UserDefaults(suiteName: "diary-" + UUID().uuidString)!
        let writer = DiaryWriter()
        let store = NativeNutritionStore(directory: FileManager.default.temporaryDirectory.appendingPathComponent(UUID().uuidString), writer: writer)
        let sync = NativeFoodDiarySync(defaults: defaults, store: store)
        let server = Server()
        sync.connect {}
        return (sync, store, writer, server, { method, args in try server.handle(method, args) })
    }
    private func meal(_ name: String = "Skyr", grams: Decimal = 150) -> NativeNutritionEntry {
        var e = NativeNutritionEntry(id: UUID(), revision: 0, date: Date(timeIntervalSince1970: 1_795_300_000), protein: 16.5, carbohydrate: 5.9, fat: 0.3, confirmed: false)
        e.foodName = name; e.portionGrams = grams; e.labelCalories = 95
        e.nutrientValues = ["calcium": .init(amount: 180, estimateSource: nil)]
        return e
    }

    /// The installed IPA could accept a GET made between local save and the
    /// debounced background diary delivery. Model that exact sequence on the
    /// next Rome civil day and compare it with a site-originated row.
    func testTomorrowPhoneSaveWaitsForCanonicalAcknowledgementThenMatchesWebOrigin() async throws {
        let (sync, store, writer, server, read) = setup()
        try await sync.sync(read) // empty already-transferred installation
        let now = Date()
        let today = CivilDate.day(now)
        let tomorrow = CivilDate.adding(1, to: today)
        let at = CivilDate.calendar.date(byAdding: .minute, value: 15, to: CivilDate.date(tomorrow))!
        XCTAssertEqual(CivilDate.day(at), tomorrow)
        let origin = URL(string: "https://future-test.invalid")!
        func key(_ day: String, _ lastSync: Date?) -> NativeDailyNutritionKey {
            .init(origin: origin, day: day, entries: store.entries, lastSync: lastSync,
                  active: true, syncing: false, signIn: false)
        }
        // Literal expected totals are independent of NativeNutritionEntry's
        // calorie formula. The actual D1 response shape/parity is separately
        // covered by nutrition-future-origin-parity.test.mjs.
        func reply(rows: [Record], calories: Double, protein: Double, carbs: Double, fat: Double, fibre: Double?) throws -> NativeCanonicalNutritionDay {
            let entries = rows.map { raw -> JSONValue in
                .object(["id": raw["id"]!, "at": raw["at"]!, "day": .string(tomorrow),
                         "modified": raw["modified"]!, "calories": raw["kcal"]!,
                         "protein": raw["protein"]!, "carbohydrate": raw["carbs"]!,
                         "fat": raw["fat"]!, "fibre": raw["fibre"] ?? .null,
                         "app": raw["app"] ?? .object([:])])
            }
            func metric(_ amount: Double?, _ goal: Double) -> JSONValue {
                .object(["amount": amount.map(JSONValue.number) ?? .null, "goal": .number(goal)])
            }
            let body: Record = [
                "day": .string(tomorrow), "entries": .array(entries),
                "macros": .object(["calories": metric(calories, 2400), "protein": metric(protein, 100),
                                   "carbohydrate": metric(carbs, 250), "fat": metric(fat, 80), "fibre": metric(fibre, 30)]),
                "nutrients": .array([])
            ]
            return try JSONDecoder().decode(NativeCanonicalNutritionDay.self, from: JSONEncoder().encode(JSONValue.object(body)))
        }
        var daily = NativeDailyNutritionPresentation()
        let before = key(tomorrow, now)
        let empty = try reply(rows: [], calories: 0, protein: 0, carbs: 0, fat: 0, fibre: 0)
        let beforeRequest = daily.begin(before)
        daily.accept(empty, requested: before, current: before, request: beforeRequest)
        XCTAssertEqual(daily.current(for: before)?.macros.calories.amount, 0)
        var planned = meal("Planned from iPhone", grams: 100)
        planned.date = at
        planned.protein = 10; planned.carbohydrate = 30; planned.fat = 4
        planned.labelCalories = 200; planned.fibre = 2
        let saved = await store.save(planned)
        XCTAssertTrue(saved)
        XCTAssertTrue(server.rows.isEmpty, "no remote write happened before the debounce")
        XCTAssertEqual(sync.pending.count, 1)
        XCTAssertEqual(key(today, now).entries.count, 0, "tomorrow is never part of today")
        let unacknowledged = key(tomorrow, now)
        XCTAssertNil(daily.current(for: unacknowledged), "local save invalidates the previously valid zero")
        let earlyRequest = daily.begin(unacknowledged)
        daily.accept(empty, requested: unacknowledged, current: unacknowledged, request: earlyRequest)
        XCTAssertEqual(daily.status(for: unacknowledged), .waitingForDiary)

        try await sync.sync(read)
        let phone = try XCTUnwrap(server.rows[planned.id.uuidString])
        XCTAssertEqual(CivilDate.day(try XCTUnwrap(NativeFoodDiarySync.date(phone.text("at")))), tomorrow)
        XCTAssertLessThan(phone.amount("modified"), at.timeIntervalSince1970 * 1000)
        XCTAssertTrue(sync.pending.isEmpty)
        let afterAck = key(tomorrow, now.addingTimeInterval(1))
        let canonicalPhone = try reply(rows: [phone], calories: 200, protein: 10, carbs: 30, fat: 4, fibre: 2)
        // The diary completion changes the refresh key even when local rows
        // did not change again, and late pre-acknowledgement reads cannot win.
        XCTAssertNotEqual(unacknowledged, afterAck)
        XCTAssertEqual(unacknowledged.entries, afterAck.entries)
        let acknowledgedRequest = daily.begin(afterAck)
        daily.accept(empty, requested: unacknowledged, current: afterAck, request: earlyRequest)
        XCTAssertNil(daily.current(for: afterAck))
        daily.accept(canonicalPhone, requested: afterAck, current: afterAck, request: acknowledgedRequest)
        XCTAssertEqual(daily.current(for: afterAck)?.macros.calories.amount, 200)
        XCTAssertEqual(daily.current(for: afterAck)?.macros.protein.amount, 10)

        // Same serving entered by the site: the remote write precedes native
        // mirroring. Never add the Apple Health copy to the canonical total.
        let webID = UUID()
        var web = phone
        web["id"] = .string(webID.uuidString)
        web["modified"] = .number(phone.amount("modified") + 100)
        web["app"] = .object(["nutrientValues": .object([:])])
        web["revision"] = .int(0)
        _ = try server.handle("saveFoodDiaryEntry", [.object(web)])
        try await sync.sync(read)
        let syncedWeb = try XCTUnwrap(server.rows[webID.uuidString])
        let combined = try reply(rows: [phone, syncedWeb], calories: 400, protein: 20, carbs: 60, fat: 8, fibre: 4)
        let afterWeb = key(tomorrow, now.addingTimeInterval(2))
        XCTAssertEqual(afterWeb.entries.count, 2)
        XCTAssertEqual(key(today, now).entries.count, 0)
        let readBoth = daily.begin(afterWeb)
        daily.accept(combined, requested: afterWeb, current: afterWeb, request: readBoth)
        XCTAssertEqual(daily.current(for: afterWeb)?.macros.calories.amount, 400)
        XCTAssertEqual(daily.current(for: afterWeb)?.macros.protein.amount, 20)
        XCTAssertEqual(daily.current(for: afterWeb)?.macros.carbohydrate.amount, 60)
        XCTAssertEqual(daily.current(for: afterWeb)?.macros.fat.amount, 8)
        XCTAssertEqual(daily.current(for: afterWeb)?.macros.fibre.amount, 4)
        XCTAssertEqual(writer.writes.count, 2)
        try await sync.sync(read)
        XCTAssertEqual(server.rows.count, 2)
        XCTAssertEqual(writer.writes.count, 2, "repeat sync never duplicates HealthKit samples")
    }
    func testRowCarriesReadableFieldsAndTheCompleteAppEntry() throws {
        var entry = meal(); entry.modifiedAt = Date(timeIntervalSince1970: 1_795_300_100)
        let row = try NativeFoodDiarySync.row(entry)
        XCTAssertEqual(row.text("name"), "Skyr")
        XCTAssertEqual(row.amount("grams"), 150)
        XCTAssertEqual(row.amount("kcal"), 95)
        XCTAssertEqual(row.amount("modified"), 1_795_300_100_000)
        XCTAssertEqual(row.record("app").record("nutrientValues").record("calcium").amount("amount"), 180)
        let back = try XCTUnwrap(NativeFoodDiarySync.entry(row))
        XCTAssertEqual(back.id, entry.id)
        XCTAssertEqual(back.nutrientValues?["calcium"]?.amount, 180, "micronutrients survive the round trip")
        XCTAssertEqual(back.date.timeIntervalSince1970, entry.date.timeIntervalSince1970, accuracy: 0.01)
    }

    func testSiteEditOverridesReadableFieldsAndSiteMealNeedsNoAppPart() throws {
        var row = try NativeFoodDiarySync.row(meal())
        row["grams"] = .number(200); row["protein"] = .number(22); row["kcal"] = .number(127); row["name"] = .string("Skyr bianco")
        let edited = try XCTUnwrap(NativeFoodDiarySync.entry(row))
        XCTAssertEqual(edited.portionGrams, 200); XCTAssertEqual(edited.protein, 22); XCTAssertEqual(edited.calories, 127); XCTAssertEqual(edited.foodName, "Skyr bianco")
        let site: Record = ["id": .string(UUID().uuidString), "at": .string("2026-11-22T12:30:00Z"), "name": .string("Pasta"), "grams": .number(90), "kcal": .number(320), "protein": .number(11), "carbs": .number(65), "fat": .number(1.5), "revision": .int(1), "modified": .number(5000), "app": .object([:])]
        let created = try XCTUnwrap(NativeFoodDiarySync.entry(site))
        XCTAssertEqual(created.foodName, "Pasta"); XCTAssertEqual(created.carbohydrate, 65); XCTAssertEqual(created.calories, 320)
    }

    func testFirstSyncSendsHistoryOnceThenLocalChangesTravel() async throws {
        let (sync, store, _, server, read) = setup()
        let first = meal()
        let saved = await store.save(first)
        XCTAssertTrue(saved)
        try await sync.sync(read)
        XCTAssertEqual(server.rows.count, 1, "history sent once")
        XCTAssertTrue(server.calls.contains("importFoodDiary"))
        var second = meal("Mela", grams: 120); second.labelCalories = 62
        let savedSecond = await store.save(second)
        XCTAssertTrue(savedSecond)
        XCTAssertEqual(sync.pending.count, 1, "the local save is queued")
        try await sync.sync(read)
        XCTAssertEqual(server.rows.count, 2)
        XCTAssertTrue(sync.pending.isEmpty)
        let deleted = await store.delete(second.id)
        XCTAssertTrue(deleted)
        try await sync.sync(read)
        XCTAssertEqual(server.rows[second.id.uuidString]?.flag("deleted"), true, "the deletion reaches the server")
    }

    func testFirstImportPreservesWebEditOrDeletionDespitePhoneClockSkew() async throws {
        for guarded in [true, false] {
            for deleted in [false, true] {
                let (sync, store, _, server, read) = setup()
                server.guardedImport = guarded
                let meal = meal("Telefono")
                let saved = await store.save(meal)
                XCTAssertTrue(saved)
                var web = try NativeFoodDiarySync.row(meal)
                web["name"] = .string("Sito")
                web["modified"] = .number(1000)
                web["revision"] = .int(7)
                web["deleted"] = .bool(deleted)
                server.rows[meal.id.uuidString] = web
                try await sync.sync(read)
                XCTAssertEqual(server.rows[meal.id.uuidString], web)
                XCTAssertEqual(store.entries.count, deleted ? 0 : 1)
                if !deleted { XCTAssertEqual(store.entries.first?.foodName, "Sito") }
                XCTAssertTrue(sync.pending.isEmpty)
                XCTAssertFalse(server.calls.contains("saveFoodDiaryEntry"))
            }
        }
    }

    func testFirstImportKeepsNewEditDuringAwaitAndUsesInsertedVersion() async throws {
        let (sync, store, _, server, read) = setup()
        var value = meal("Prima")
        let saved = await store.save(value)
        XCTAssertTrue(saved)
        var checked = false
        try await sync.sync { method, args in
            if method == "importFoodDiary" {
                value.foodName = "Dopo"
                let updated = await store.save(value)
                XCTAssertTrue(updated)
            }
            if method == "saveFoodDiaryEntry" {
                checked = true
                XCTAssertEqual(args[0].object["expectRevision"], .int(0))
            }
            return try await read(method, args)
        }
        XCTAssertTrue(checked)
        XCTAssertEqual(server.rows[value.id.uuidString]?.text("name"), "Dopo")
        XCTAssertTrue(sync.pending.isEmpty)
    }

    func testLegacyPendingChangeDecodesAndNewEventsAreDistinctAtEqualTime() throws {
        let data = Data(#"{"id":"test","modified":1000,"deleted":false}"#.utf8)
        let old = try JSONDecoder().decode(NativeFoodDiarySync.Change.self, from: data)
        XCTAssertNil(old.event)
        let a = NativeFoodDiarySync.Change(id: old.id, deleted: false, modified: old.modified)
        let b = NativeFoodDiarySync.Change(id: old.id, deleted: false, modified: old.modified)
        XCTAssertNotEqual(a,b)
    }

    func testGuardedImportReceiptRequiresExactIdentityPartitionAndVersions() throws {
        let a = try NativeFoodDiarySync.row(meal()), b = try NativeFoodDiarySync.row(meal("Pera"))
        let sent: [JSONValue] = [.object(a), .object(b)]
        let insertion: Record = ["id": .string(a.text("id")), "modified": .number(a.amount("modified")), "revision": .int(0)]
        var conflict = b; conflict["deleted"] = .bool(true); conflict["revision"] = .int(3)
        let receipt: Record = ["saved": .int(1), "skipped": .int(1), "inserted": .array([.object(insertion)]), "conflicts": .array([.object(conflict)])]
        XCTAssertNotNil(NativeFoodDiarySync.validatedImportReceipt(receipt, sent: sent))
        var malformed = receipt; malformed["inserted"] = nil
        XCTAssertNil(NativeFoodDiarySync.validatedImportReceipt(malformed, sent: sent))
        var wrong = insertion; wrong["revision"] = .int(99)
        malformed = receipt; malformed["inserted"] = .array([.object(wrong)])
        XCTAssertNil(NativeFoodDiarySync.validatedImportReceipt(malformed, sent: sent))
        conflict["id"] = .string(a.text("id")); conflict["app"] = nil
        malformed = receipt; malformed["conflicts"] = .array([.object(conflict)])
        XCTAssertNil(NativeFoodDiarySync.validatedImportReceipt(malformed, sent: sent))
        malformed = receipt; malformed["conflicts"] = .array([.null])
        XCTAssertNil(NativeFoodDiarySync.validatedImportReceipt(malformed, sent: sent))
    }

    func testGuardedImportAggregateOnlyReceiptKeepsPendingAndTransferIncomplete() async throws {
        let defaults = UserDefaults(suiteName: "diary-" + UUID().uuidString)!
        let (sync, store, _, _, read) = setup(using: defaults)
        var entry = meal("Initial")
        let saved = await store.save(entry); XCTAssertTrue(saved)
        try await sync.sync { method, args in
            if method == "importFoodDiary" {
                entry.foodName = "New pending edit"
                let changed = await store.save(entry); XCTAssertTrue(changed)
                return .object(["saved": .int(1), "skipped": .int(0), "conflicts": .array([])])
            }
            return try await read(method, args)
        }
        XCTAssertEqual(store.entries.first?.foodName, "New pending edit")
        XCTAssertEqual(sync.pending.count, 1)
        XCTAssertFalse(defaults.bool(forKey: NativeFoodDiarySync.transferredKey))
    }

    func testInterruptedImportRestartPreservesSubsequentEditOrDeletion() async throws {
        for deleting in [false, true] {
            let suite = UUID().uuidString
            let defaults = try XCTUnwrap(UserDefaults(suiteName: suite))
            defer { defaults.removePersistentDomain(forName: suite) }
            let (sync, store, _, server, read) = setup(using: defaults)
            let endpoint = "https://diary.invalid"
            try sync.bindDiary(endpoint: endpoint, account: "test")
            var value = meal("Prima")
            let saved = await store.save(value)
            XCTAssertTrue(saved)
            do {
                try await sync.sync { method, args in
                    let response = try await read(method, args)
                    if method == "importFoodDiary" { throw URLError(.networkConnectionLost) }
                    return response
                }
                XCTFail("Expected lost response")
            } catch let error as URLError { XCTAssertEqual(error.code, .networkConnectionLost) }
            XCTAssertEqual(server.rows[value.id.uuidString]?.text("name"), "Prima")
            value.foodName = "Dopo"
            let changed: Bool
            if deleting { changed = await store.delete(value.id) }
            else { changed = await store.save(value) }
            XCTAssertTrue(changed)
            let writer = DiaryWriter()
            let reopened = NativeNutritionStore(directory: store.diaryJournalURL.deletingLastPathComponent(), writer: writer)
            let restarted = NativeFoodDiarySync(defaults: defaults, store: reopened)
            restarted.connect {}
            XCTAssertThrowsError(try restarted.bindDiary(endpoint: endpoint, account: "other"))
            XCTAssertThrowsError(try restarted.bindDiary(endpoint: "https://other.invalid", account: "test"))
            try restarted.bindDiary(endpoint: endpoint, account: "test")
            let latest = restarted.pending
            XCTAssertEqual(latest.count, 1)
            try await restarted.sync { method, args in
                if method == "listFoodDiary" && args.count == 2 { return .object([:]) }
                return try await read(method, args)
            }
            XCTAssertEqual(restarted.pending, latest)
            try await restarted.sync(read)
            XCTAssertTrue(restarted.pending.isEmpty)
            XCTAssertEqual(server.calls.filter { $0 == "importFoodDiary" }.count, 1)
            let final = try XCTUnwrap(server.rows[value.id.uuidString])
            XCTAssertEqual(final.flag("deleted"), deleting)
            XCTAssertEqual(final.integer("revision"), 1)
            if !deleting {
                XCTAssertEqual(final.text("name"), "Dopo")
                XCTAssertEqual(reopened.entries.first?.foodName, "Dopo")
            } else { XCTAssertTrue(reopened.entries.isEmpty) }
            XCTAssertTrue(writer.writes.isEmpty)
        }
    }

    func testLostReplyWithCompetingWebRevisionKeepsNewPhoneIntent() async throws {
        let (sync, store, writer, server, read) = setup()
        var value = meal("Prima")
        let saved = await store.save(value)
        XCTAssertTrue(saved)
        do {
            try await sync.sync { method, args in
                let result = try await read(method, args)
                if method == "importFoodDiary" { throw URLError(.timedOut) }
                return result
            }
            XCTFail("Expected timeout")
        } catch let error as URLError { XCTAssertEqual(error.code, .timedOut) }
        let key = value.id.uuidString
        var competing = try XCTUnwrap(server.rows[key])
        competing["revision"] = .int(1)
        competing["name"] = .string("Web")
        server.rows[key] = competing
        value.foodName = "Dopo"
        let updated = await store.save(value)
        XCTAssertTrue(updated)
        let queued = sync.pending
        writer.writes = []
        do {
            try await sync.sync(read)
            XCTFail("Expected unresolved conflict")
        } catch let error as NativeRequestRejected { XCTAssertEqual(error.status, 409) }
        XCTAssertEqual(sync.pending, queued)
        XCTAssertEqual(store.entries.first?.foodName, "Dopo")
        XCTAssertEqual(server.rows[key]?.text("name"), "Web")
        XCTAssertTrue(writer.writes.isEmpty)
    }

    func testRestartIgnoresStaleDefaultsAndPreservesLatestQueuedDeletion() async throws {
        let suite = UUID().uuidString
        let defaults = try XCTUnwrap(UserDefaults(suiteName: suite))
        defer { defaults.removePersistentDomain(forName: suite) }
        let (sync, store, _, server, read) = setup(using: defaults)
        let item = meal()
        let saved = await store.save(item)
        XCTAssertTrue(saved)
        let old = try JSONEncoder().encode(sync.pending)
        try await sync.sync(read)
        let deleted = await store.delete(item.id)
        XCTAssertTrue(deleted)
        let latest = try XCTUnwrap(sync.pending.first)
        XCTAssertTrue(latest.deleted)
        // Simulate preferences lagging behind the protected file at process death.
        defaults.set(old, forKey: NativeFoodDiarySync.pendingKey)
        defaults.removeObject(forKey: NativeFoodDiarySync.transferredKey)
        let reopened = NativeNutritionStore(directory: store.diaryJournalURL.deletingLastPathComponent(), writer: DiaryWriter())
        let next = NativeFoodDiarySync(defaults: defaults, store: reopened)
        next.connect {}
        XCTAssertEqual(next.pending, [latest])
        try await next.sync(read)
        XCTAssertTrue(next.pending.isEmpty)
        XCTAssertEqual(server.rows[item.id.uuidString]?.flag("deleted"), true)
        defaults.set(old, forKey: NativeFoodDiarySync.pendingKey)
        let again = NativeFoodDiarySync(defaults: defaults, store: reopened)
        XCTAssertTrue(again.pending.isEmpty)
    }

    func testCorruptJournalStopsBeforeNetworkAndHealthWrite() async throws {
        let (sync, store, writer, server, read) = setup()
        let broken = Data("{".utf8)
        try broken.write(to: store.diaryJournalURL, options: .atomic)
        let saved = await store.save(meal())
        XCTAssertFalse(saved)
        XCTAssertTrue(writer.writes.isEmpty)
        do {
            try await sync.sync(read)
            XCTFail("Unreadable journal cannot be an empty queue")
        } catch { }
        XCTAssertTrue(server.calls.isEmpty)
        XCTAssertEqual(try Data(contentsOf: store.diaryJournalURL), broken)
    }

    func testStagedWriteRequiresHealthConfirmationAndSurvivesFreshStore() async throws {
        let suite = UUID().uuidString
        let defaults = try XCTUnwrap(UserDefaults(suiteName: suite))
        defer { defaults.removePersistentDomain(forName: suite) }
        let (sync, store, writer, server, read) = setup(using: defaults)
        try sync.bindDiary(endpoint: "https://diary.invalid", account: "test")
        writer.failNextWrite = true
        let item = meal()
        let saved = await store.save(item)
        XCTAssertFalse(saved)
        let directory = store.diaryJournalURL.deletingLastPathComponent()
        let secondStore = NativeNutritionStore(directory: directory, writer: DiaryWriter())
        let restarted = NativeFoodDiarySync(defaults: defaults, store: secondStore)
        restarted.connect {}
        do {
            try await restarted.sync(read)
            XCTFail("Unconfirmed staged write must stay local")
        } catch let error as NativeRequestRejected { XCTAssertEqual(error.status, 409) }
        XCTAssertTrue(server.calls.isEmpty)
        let partial = try XCTUnwrap(secondStore.entries.first)
        let retried = await secondStore.save(partial, retry: true)
        XCTAssertTrue(retried)
        // Restart without observing pending or starting sync after the final index write.
        let thirdStore = NativeNutritionStore(directory: directory, writer: DiaryWriter())
        let recoveredSync = NativeFoodDiarySync(defaults: defaults, store: thirdStore)
        recoveredSync.connect {}
        XCTAssertThrowsError(try recoveredSync.bindDiary(endpoint: "https://other.invalid", account: "test"))
        try recoveredSync.bindDiary(endpoint: "https://diary.invalid", account: "test")
        XCTAssertEqual(recoveredSync.pending.map(\.id), [item.id.uuidString])
        try await recoveredSync.sync(read)
        XCTAssertTrue(recoveredSync.pending.isEmpty)
        XCTAssertEqual(server.rows.count, 1)
    }

    func testDuplicateLookupCannotPartiallyAcknowledgeAfterLostReply() async throws {
        let (sync, store, _, server, read) = setup()
        let item = meal()
        let saved = await store.save(item)
        XCTAssertTrue(saved)
        let queued = sync.pending
        do {
            try await sync.sync { method, args in
                let response = try await read(method, args)
                if method == "importFoodDiary" { throw URLError(.timedOut) }
                return response
            }
            XCTFail("Expected interrupted response")
        } catch let error as URLError { XCTAssertEqual(error.code, .timedOut) }
        let row = try XCTUnwrap(server.rows[item.id.uuidString])
        try await sync.sync { method, args in
            if method == "listFoodDiary" && args.count == 2 {
                return .object(["importLookup": .bool(true), "entries": .array([.object(row), .object(row)])])
            }
            return try await read(method, args)
        }
        XCTAssertEqual(sync.pending, queued)
        try await sync.sync(read)
        XCTAssertTrue(sync.pending.isEmpty)
        XCTAssertEqual(server.calls.filter { $0 == "importFoodDiary" }.count, 1)
    }

    func testInterruptionBeforeProvisionalIndexKeepsPriorQueueEvenAtSameTimestamp() async throws {
        let suite = UUID().uuidString
        let defaults = try XCTUnwrap(UserDefaults(suiteName: suite))
        defer { defaults.removePersistentDomain(forName: suite) }
        let (sync, store, _, _, _) = setup(using: defaults)
        let first = meal("Uno")
        let second = meal("Due")
        let a = await store.save(first)
        let b = await store.save(second)
        XCTAssertTrue(a && b)
        let before = sync.pending
        XCTAssertEqual(before.count, 2)
        var proposed = try XCTUnwrap(store.entries.first { $0.id == first.id })
        proposed.revision += 1
        proposed.confirmed = false
        // The modified timestamp deliberately matches the previous index.
        let prepare = try XCTUnwrap(store.prepareDiaryChange)
        try prepare(proposed, false)
        let directory = store.diaryJournalURL.deletingLastPathComponent()
        let reopened = NativeNutritionStore(directory: directory, writer: DiaryWriter())
        let after = NativeFoodDiarySync(defaults: defaults, store: reopened)
        XCTAssertEqual(after.pending, before)
        XCTAssertEqual(reopened.entries.count, 2)
    }

    func testPartialImportDoesNotAcknowledgeAnUnresolvedEdit() async throws {
        let (sync, store, _, _, read) = setup()
        let saved = await store.save(meal())
        XCTAssertTrue(saved)
        let queued = try XCTUnwrap(sync.pending.first)
        try await sync.sync { method, args in
            if method == "importFoodDiary" { return .object(["saved": .int(0), "skipped": .int(1)]) }
            if method == "saveFoodDiaryEntry" { return .object([:]) }
            return try await read(method, args)
        }
        XCTAssertEqual(sync.pending, [queued])
        try await sync.sync(read)
        XCTAssertTrue(sync.pending.isEmpty)
    }

    func testEditsQueuedDuringUploadSurviveAcknowledgement() async throws {
        let (sync, store, _, server, read) = setup()
        let mealA = meal(), mealB = meal("Pera")
        _ = await store.save(mealA)
        try await sync.sync(read)
        _ = await store.save(mealB)
        let queued = NativeFoodDiarySync.Change(id: mealA.id.uuidString, deleted: true, modified: Date().timeIntervalSince1970 * 1000 + 1000)
        try await sync.sync { method, args in
            if method == "saveFoodDiaryEntry" { try sync.enqueue(queued) }
            return try server.handle(method, args)
        }
        XCTAssertEqual(sync.pending, [queued])
        try await sync.sync(read)
        XCTAssertTrue(sync.pending.isEmpty)
        XCTAssertEqual(server.rows[queued.id]?.flag("deleted"), true)
    }

    func testEditsAndDeletionsFromThePcReachAppleHealth() async throws {
        let (sync, store, writer, server, read) = setup()
        let entry = meal()
        _ = await store.save(entry)
        try await sync.sync(read)
        let revision = try XCTUnwrap(store.entries.first?.revision)
        var row = try XCTUnwrap(server.rows[entry.id.uuidString])
        row["grams"] = .number(200); row["kcal"] = .number(127); row["modified"] = .number(row.amount("modified") + 60_000)
        server.rows[entry.id.uuidString] = row
        writer.writes = []
        try await sync.sync(read)
        let updated = try XCTUnwrap(store.entries.first { $0.id == entry.id })
        XCTAssertEqual(updated.portionGrams, 200)
        XCTAssertGreaterThan(updated.revision, revision, "a higher revision replaces the Apple Health samples")
        XCTAssertEqual(writer.writes.count, 1)
        XCTAssertTrue(sync.pending.isEmpty, "applying the server copy is not sent back")
        row["deleted"] = .bool(true); row["modified"] = .number(row.amount("modified") + 60_000)
        server.rows[entry.id.uuidString] = row
        try await sync.sync(read)
        XCTAssertTrue(store.entries.isEmpty)
        XCTAssertEqual(writer.deletions, [entry.id])
    }

    func testMissingResponsePreservesCustomPotassiumUntilValidReset() throws {
        let suite = UUID().uuidString
        let defaults = try XCTUnwrap(UserDefaults(suiteName: suite))
        defer { defaults.removePersistentDomain(forName: suite) }
        let k = NativeTrackedNutrient.potassium
        NativeTrackedNutrient.cacheGoalDocument(["doc": .object(["micro": .object(["potassium": .int(1400)])])], in: defaults)
        XCTAssertEqual(k.reference(in: defaults), 1400)
        NativeTrackedNutrient.cacheGoalDocument([:], in: defaults)
        NativeTrackedNutrient.cacheGoalDocument(["doc": .object(["micro": .array([])])], in: defaults)
        XCTAssertEqual(k.reference(in: defaults), 1400)
        NativeTrackedNutrient.cacheGoalDocument(["doc": .object(["fibre": .int(35)])], in: defaults)
        XCTAssertEqual(k.reference(in: defaults), 3500)
    }

    func testDeletionRequiresConsistentIdentityBeforeCallingHealthWriter() async throws {
        let (sync, store, writer, server, read) = setup()
        let entry = meal()
        _ = await store.save(entry)
        try await sync.sync(read)
        let key = entry.id.uuidString
        var row = try XCTUnwrap(server.rows[key])
        row["deleted"] = .bool(true)
        row["modified"] = .number(row.amount("modified") + 60_000)
        row["app"] = .object(["id": .string(UUID().uuidString)])
        server.rows[key] = row
        try await sync.sync(read)
        XCTAssertEqual(store.entries.first?.id, entry.id)
        XCTAssertTrue(writer.deletions.isEmpty)

        row["modified"] = .number(row.amount("modified") + 1)
        row["app"] = .object(["id": .string(key.lowercased())])
        server.rows[key] = row
        try await sync.sync(read)
        XCTAssertEqual(writer.deletions, [entry.id])
        XCTAssertTrue(store.entries.isEmpty)
    }

    func testOlderServerCopyNeverOverwritesALocalChangeAndOldWorkerChangesNothing() async throws {
        let (sync, store, writer, server, read) = setup()
        let entry = meal()
        _ = await store.save(entry)
        try await sync.sync(read)
        var stale = try XCTUnwrap(server.rows[entry.id.uuidString])
        stale["grams"] = .number(10); stale["modified"] = .number(1)
        server.rows[entry.id.uuidString] = stale
        writer.writes = []
        let defaults = UserDefaults.standard
        _ = defaults
        try await sync.sync(read)
        XCTAssertEqual(store.entries.first?.portionGrams, 150)
        XCTAssertTrue(writer.writes.isEmpty)

        let (oldSync, oldStore, _, oldServer, oldRead) = setup()
        oldServer.offers = false
        _ = await oldStore.save(meal())
        try await oldSync.sync(oldRead)
        XCTAssertEqual(oldStore.entries.count, 1)
        XCTAssertEqual(oldSync.pending.count, 1, "kept until a Worker with the diary answers")
    }

    /// HEALTH-MIRROR-109: once, a meal of this phone that the server never saw is sent; a meal deleted on the server stays deleted.
    func testMealsTheServerNeverSawAreSentOnceAndDeletedOnesStayDeleted() async throws {
        let defaults = UserDefaults(suiteName: "diary-" + UUID().uuidString)!
        defaults.set(true, forKey: NativeFoodDiarySync.transferredKey)
        let store = NativeNutritionStore(directory: FileManager.default.temporaryDirectory.appendingPathComponent(UUID().uuidString), writer: DiaryWriter())
        let sync = NativeFoodDiarySync(defaults: defaults, store: store)
        let server = Server()
        let read: NativeFoodDiarySync.Reader = { method, args in try server.handle(method, args) }
        let lost = meal(), gone = meal("Mela")
        _ = await store.save(lost); _ = await store.save(gone)
        var tombstone = try NativeFoodDiarySync.row(try XCTUnwrap(store.entries.first { $0.id == gone.id }))
        tombstone["deleted"] = .bool(true); tombstone["modified"] = .number(tombstone.amount("modified") + 60_000)
        server.rows[gone.id.uuidString] = tombstone
        try await sync.sync(read)
        XCTAssertEqual(server.rows[lost.id.uuidString]?.flag("deleted"), false, "the missing meal reached the server")
        XCTAssertEqual(server.rows[gone.id.uuidString]?.flag("deleted"), true, "a deletion on the server is not undone")
        XCTAssertEqual(store.entries.map(\.id), [lost.id])
        server.calls = []
        try await sync.sync(read)
        XCTAssertFalse(server.calls.contains("importFoodDiary"), "only once")
    }

    /// DIARY-MICRO-2026-11-27: a meal logged on the site from a food carries the food's micronutrients in `app`,
    /// written exactly like this by the site page (dates in seconds from 2001, decimal numbers).
    func testSiteMealFromFoodKeepsEpaDhaAndMicronutrients() throws {
        let id = UUID()
        let json = """
        {"id":"\(id.uuidString)","at":"2026-11-27T12:30:00.000Z","name":"Salmone","grams":150,"ml":null,"kcal":312,"protein":30,"carbs":0,"fat":21,"fibre":0,
         "revision":0,"modified":1795700000000,"deleted":false,
         "app":{"id":"\(id.uuidString)","revision":0,"date":817475400,"confirmed":false,"protein":30,"carbohydrate":0,"fat":21,"fibre":0,"labelCalories":312,
                "foodID":"base-salmon","foodName":"Salmone","portionGrams":150,
                "nutrientValues":{"epa":{"amount":1290,"estimateSource":null},"dha":{"amount":2205,"estimateSource":null},"vitaminD":{"amount":16.5,"estimateSource":null}}}}
        """
        let row = try JSONDecoder().decode(JSONValue.self, from: Data(json.utf8)).object
        let entry = try XCTUnwrap(NativeFoodDiarySync.entry(row))
        XCTAssertEqual(entry.id, id)
        XCTAssertEqual(entry.foodID, "base-salmon")
        XCTAssertEqual(entry.nutrientValues?["epa"]?.amount, 1290)
        XCTAssertEqual(entry.nutrientValues?["dha"]?.amount, 2205)
        XCTAssertEqual(entry.nutrientValues?["vitaminD"]?.amount, Decimal(string: "16.5"))
        XCTAssertEqual(entry.portionGrams, 150)
        XCTAssertEqual(entry.protein, 30)
    }
}

extension NativeFoodDiarySyncTests {
    func testRomeMixedLegacyCapsulesRoundTrip() async throws {
        let id = UUID()
        let at = "2026-12-20T23:15:00.000Z"
        let date = try XCTUnwrap(NativeFoodDiarySync.date(at))
        let app: Record = [
            "id": .string(id.uuidString), "revision": .int(0), "date": .number(date.timeIntervalSinceReferenceDate),
            "confirmed": .bool(false), "protein": .int(0), "carbohydrate": .int(0), "fat": .int(0),
            "foodID": .string("personal-mg"), "supplementUnit": .string("capsule"), "supplementQuantity": .int(2),
            "nutrientValues": .object(["magnesium": .int(152),
                "potassium": .object(["amount": .int(1240), "estimateSource": .string("label")])])
        ]
        let row: Record = ["id": .string(id.uuidString), "at": .string(at), "name": .string("Test"),
                           "grams": .null, "ml": .null, "app": .object(app)]
        let (sync, store, _, server, read) = setup()
        var remote = row
        remote["modified"] = .number(1000)
        server.rows[id.uuidString] = remote
        try await sync.sync(read)
        let two = try XCTUnwrap(store.entries.first)
        XCTAssertTrue(two.confirmed)
        XCTAssertEqual(two.quantityDescription, "2 capsule")
        XCTAssertEqual(two.foodID, "personal-mg")
        let updated = try XCTUnwrap(two.edited(quantity: 3, date: date))
        let saved = await store.save(updated)
        XCTAssertTrue(saved)
        try await sync.sync(read)
        XCTAssertEqual(store.entries.count, 1)
        XCTAssertEqual(server.rows.count, 1)
        let wire = try XCTUnwrap(server.rows[id.uuidString])
        XCTAssertEqual(wire.text("id"), id.uuidString)
        XCTAssertEqual(wire.text("at"), at)
        XCTAssertEqual(wire["grams"], .null)
        XCTAssertEqual(wire["ml"], .null)
        XCTAssertEqual(wire.record("app").record("nutrientValues").record("magnesium").amount("amount"), 228)
        let three = try XCTUnwrap(NativeFoodDiarySync.entry(wire))
        XCTAssertEqual(three.quantityDescription, "3 capsule")
        XCTAssertEqual(three.nutrientValues?["potassium"]?.estimateSource, "label")
        XCTAssertEqual(CivilDate.day(three.date), "2026-12-21")
        XCTAssertTrue(try XCTUnwrap(store.entries.first).confirmed)
        let noon = try XCTUnwrap(NativeFoodDiarySync.date("2026-12-21T11:00:00Z"))
        let days = NativeNutrientPeriod.recordedDays(store.entries, count: 1, now: noon)
        let suite = UUID().uuidString
        let defaults = try XCTUnwrap(UserDefaults(suiteName: suite))
        defer { defaults.removePersistentDomain(forName: suite) }
        defaults.set(["magnesium": 400, "potassium": 3000], forKey: NativeTrackedNutrient.goalsKey)
        for (nutrient, total, pct) in [(NativeTrackedNutrient.magnesium, 228, 57), (.potassium, 1860, 62)] {
            let period = NativeNutrientPeriod(nutrient, days: days)
            XCTAssertEqual(period.amount, Decimal(total))
            XCTAssertEqual(Int((period.progress(toward: nutrient.reference(in: defaults)) * 100).rounded()), pct)
        }
    }
}

extension NativeFoodDiarySyncTests {
    private func workerRows() throws -> [Record] {
        let url = try XCTUnwrap(Bundle(for: NativeFoodDiarySyncTests.self)
            .url(forResource: "diary-capsules", withExtension: "json"))
        return try JSONDecoder().decode(JSONValue.self, from: Data(contentsOf: url)).object.records("entries")
    }

    func testWorkerPartialAndCurrentCapsulesInRomeDiary() async throws {
        let rows = try workerRows()
        XCTAssertEqual(rows.count, 2)
        for row in rows {
            let (sync, store, writer, server, read) = setup()
            let id = row.text("id")
            server.rows[id] = row
            try await sync.sync(read)
            let entry = try XCTUnwrap(store.entries.first)
            XCTAssertTrue(entry.isDiarySupplement)
            XCTAssertEqual(entry.id.uuidString, id)
            XCTAssertEqual(entry.foodID, "personal-mg-k")
            XCTAssertEqual(entry.supplementUnit, "capsule")
            XCTAssertEqual(CivilDate.day(entry.date), row.text("day"))
            let noon = try XCTUnwrap(NativeFoodDiarySync.date(row.text("day") + "T12:00:00Z"))
            let dose = row.record("app").integer("supplementQuantity")
            XCTAssertEqual(entry.quantityDescription, "\(dose) capsule")
            XCTAssertEqual(entry.nutrientValues?["magnesium"]?.amount, Decimal(35*dose))
            XCTAssertEqual(entry.nutrientValues?["potassium"]?.amount, Decimal(105*dose))
            XCTAssertEqual(entry.nutrientValues?["potassium"]?.estimateSource, "label")
            if dose == 2 {
                let edit = try XCTUnwrap(entry.edited(quantity: 3, date: entry.date))
                let saved = await store.save(edit, expectedRevision: entry.revision)
                XCTAssertTrue(saved)
                try await sync.sync(read)
            }
            let diary = NativeNutritionHistory.foods(on: noon, entries: store.entries)
            XCTAssertEqual(diary.count, 1)
            XCTAssertEqual(diary.first?.quantityDescription, "3 capsule")
            XCTAssertEqual(server.rows.count, 1)
            XCTAssertEqual(writer.writes.last?.id, entry.id)
            let wire = try XCTUnwrap(server.rows[id])
            XCTAssertEqual(wire["grams"], .null)
            XCTAssertEqual(wire["ml"], .null)
            XCTAssertEqual(wire.text("at"), row.text("at"))
            let reread = try XCTUnwrap(NativeFoodDiarySync.entry(wire))
            XCTAssertEqual(reread.nutrientValues?["magnesium"]?.amount, 105)
            XCTAssertEqual(reread.nutrientValues?["potassium"]?.amount, 315)
            let days = NativeNutrientPeriod.recordedDays(diary, count: 1, now: noon)
            let suite = UUID().uuidString
            let defaults = try XCTUnwrap(UserDefaults(suiteName: suite))
            defer { defaults.removePersistentDomain(forName: suite) }
            let mg = NativeNutrientPeriod(.magnesium, days: days)
            let k = NativeNutrientPeriod(.potassium, days: days)
            XCTAssertEqual(k.percentage(of: NativeTrackedNutrient.potassium.reference(in: defaults)), 9)
            NativeTrackedNutrient.cacheGoals(["magnesium": .int(350), "potassium": .int(1400)], in: defaults)
            XCTAssertEqual(mg.percentage(of: NativeTrackedNutrient.magnesium.reference(in: defaults)), 30)
            XCTAssertEqual(k.percentage(of: NativeTrackedNutrient.potassium.reference(in: defaults)), 23)
            var other = meal()
            other.confirmed = true
            for count in [7, 30] {
                var history = Array(repeating: [NativeNutritionEntry](), count: count)
                history[0] = diary
                history[1] = [other]
                let magnesium = NativeNutrientPeriod(.magnesium, days: history)
                let potassium = NativeNutrientPeriod(.potassium, days: history)
                XCTAssertEqual(magnesium.daysWithEntries, 2)
                XCTAssertEqual(magnesium.daysWithValues, 1)
                XCTAssertEqual(magnesium.percentage(of: 350), 30)
                XCTAssertEqual(potassium.percentage(of: 1400), 23)
                var zero = other
                zero.nutrientValues = ["magnesium": .init(amount: 0, estimateSource: nil)]
                history[1] = [zero]
                XCTAssertEqual(NativeNutrientPeriod(.magnesium, days: history).percentage(of: 350), 15)
                XCTAssertEqual(NativeNutrientPeriod(.potassium, days: history).percentage(of: 1400), 23)
            }
            NativeTrackedNutrient.cacheGoals(["magnesium": .int(-1), "potassium": .int(1400)], in: defaults)
            XCTAssertEqual(mg.percentage(of: NativeTrackedNutrient.magnesium.reference(in: defaults)), 30)
            XCTAssertEqual(k.percentage(of: NativeTrackedNutrient.potassium.reference(in: defaults)), 23)
        }
    }

    func testDiaryRejectsConflictingIdentityAndMalformedDose() throws {
        var row = try XCTUnwrap(workerRows().first)
        var app = row.record("app")
        for bad in [JSONValue.string(UUID().uuidString), .null, .int(1)] {
            app["id"] = bad
            row["app"] = .object(app)
            XCTAssertNil(NativeFoodDiarySync.entry(row))
        }
        app["id"] = .string(row.text("id"))
        app["supplementQuantity"] = .string("not a number")
        row["app"] = .object(app)
        XCTAssertNil(NativeFoodDiarySync.entry(row))
        row["app"] = .object([:])
        XCTAssertFalse(try XCTUnwrap(NativeFoodDiarySync.entry(row)).isDiarySupplement)
        XCTAssertEqual(NativeNutrientPeriod.percent(29, of: 200), 15)
        XCTAssertEqual(NativeNutrientPeriod.percent(29, of: 20), 145)
        XCTAssertNil(NativeNutrientPeriod.percent(29, of: 0))
    }
    func testRejectedDeleteRestoresNewerSupplementBehindCursorAndRetriesMirror() async throws {
        for failMirror in [false, true] {
            let defaults = UserDefaults(suiteName: "delete-conflict-" + UUID().uuidString)!
            let (sync, store, writer, server, read) = setup(using: defaults)
            var supplement = meal("Capsule")
            supplement.portionGrams = nil
            supplement.supplementQuantity = 2
            supplement.supplementUnit = "capsule"
            supplement.nutrientValues = ["magnesium": .init(amount: 70, estimateSource: nil)]
            let saved = await store.save(supplement)
            XCTAssertTrue(saved)
            try await sync.sync(read)
            let deleted = await store.delete(supplement.id)
            XCTAssertTrue(deleted)
            let change = try XCTUnwrap(sync.pending.first)
            XCTAssertTrue(change.deleted)
            var row = try XCTUnwrap(server.rows[supplement.id.uuidString])
            row["modified"] = .number(change.modified + 1000)
            row["name"] = .string("Modifica recente")
            server.rows[supplement.id.uuidString] = row
            defaults.set(change.modified + 2000, forKey: NativeFoodDiarySync.cursorKey)
            writer.writes = []
            writer.failNextWrite = failMirror
            try await sync.sync(read)
            if failMirror {
                XCTAssertEqual(sync.pending, [change])
                XCTAssertEqual(store.entries.first?.confirmed, false)
                try await sync.sync(read)
            }
            XCTAssertTrue(sync.pending.isEmpty)
            let restored = try XCTUnwrap(store.entries.first)
            XCTAssertEqual(store.entries.count, 1)
            XCTAssertEqual(restored.id, supplement.id)
            XCTAssertTrue(restored.confirmed)
            XCTAssertEqual(restored.foodName, "Modifica recente")
            XCTAssertEqual(restored.supplementUnit, "capsule")
            XCTAssertEqual(restored.supplementQuantity, 2)
            XCTAssertEqual(restored.nutrientValues?["magnesium"]?.amount, 70)
            XCTAssertEqual(writer.writes.map(\.id), [supplement.id])
            XCTAssertEqual(defaults.double(forKey: NativeFoodDiarySync.cursorKey), change.modified + 2000)
        }
    }

    func testServerVersionSurvivesRestartAndConflictsBehindCursor() async throws {
        let suite = UUID().uuidString
        let defaults = try XCTUnwrap(UserDefaults(suiteName: suite))
        defer { defaults.removePersistentDomain(forName: suite) }
        let (initial, store, writer, server, read) = setup(using: defaults)
        var row = try XCTUnwrap(workerRows().first)
        let key = row.text("id")
        row["revision"] = .int(73)
        row["modified"] = .number(1000)
        server.rows[key] = row
        try await initial.sync(read)
        let entry = try XCTUnwrap(store.entries.first)
        XCTAssertEqual(entry.revision, 1)
        let sync = NativeFoodDiarySync(defaults: defaults, store: store)
        sync.connect {}
        let edit = try XCTUnwrap(entry.edited(quantity: 3, date: entry.date))
        let saved = await store.save(edit, expectedRevision: entry.revision)
        XCTAssertTrue(saved)
        let queued = sync.pending
        XCTAssertEqual(queued.count, 1)
        for reply: Record in [[:], ["saved": .bool(true)], ["saved": .bool(false)],
                              ["saved": .bool(false), "entry": .object(["id": .string(UUID().uuidString)])]] {
            try await sync.sync { method, args in
                if method == "saveFoodDiaryEntry" { return .object(reply) }
                return try await read(method, args)
            }
            XCTAssertEqual(sync.pending, queued)
        }
        row["revision"] = .int(74)
        row["name"] = .string("Aggiornato sul sito")
        server.rows[key] = row
        writer.failNextWrite = true
        try await sync.sync { method, args in
            if method == "saveFoodDiaryEntry" {
                XCTAssertEqual(args[0].object["expectRevision"], .int(73))
                XCTAssertEqual(args[0].object["revision"], .int(0))
            }
            return try await read(method, args)
        }
        XCTAssertEqual(sync.pending, queued)
        XCTAssertEqual(store.entries.first?.confirmed, false)
        try await sync.sync { method, args in
            XCTAssertNotEqual(method, "saveFoodDiaryEntry")
            return try await read(method, args)
        }
        XCTAssertTrue(sync.pending.isEmpty)
        XCTAssertEqual(store.entries.count, 1)
        XCTAssertEqual(store.entries.first?.foodName, "Aggiornato sul sito")
        XCTAssertEqual(store.entries.first?.supplementQuantity, 2)
        XCTAssertEqual(store.entries.first?.confirmed, true)
        let deleted = await store.delete(entry.id)
        XCTAssertTrue(deleted)
        row["revision"] = .int(75)
        server.rows[key] = row
        try await sync.sync { method, args in
            if method == "deleteFoodDiaryEntry" { XCTAssertEqual(args.last, .int(74)) }
            return try await read(method, args)
        }
        XCTAssertEqual(store.entries.first?.id, entry.id)
        XCTAssertTrue(sync.pending.isEmpty)
    }

    func testUnknownDeleteResponseKeepsPendingAndExplicitAbsenceCompletes() async throws {
        let (sync, store, _, server, read) = setup()
        let entry = meal()
        let saved = await store.save(entry)
        XCTAssertTrue(saved)
        try await sync.sync(read)
        let deleted = await store.delete(entry.id)
        XCTAssertTrue(deleted)
        let change = try XCTUnwrap(sync.pending.first)
        let responses: [Record] = [[:], ["deleted": .number(1)], ["deleted": .bool(false), "entry": .object(["id": .string(UUID().uuidString)])]]
        for response in responses {
            try await sync.sync { method, args in
                if method == "deleteFoodDiaryEntry" { return .object(response) }
                return try await read(method, args)
            }
            XCTAssertEqual(sync.pending, [change])
            XCTAssertTrue(store.entries.isEmpty)
        }
        try await sync.sync { method, args in
            if method == "deleteFoodDiaryEntry" {
                throw NativeRequestRejected(status: 400, message: "Invalid deletion")
            }
            return try await read(method, args)
        }
        XCTAssertEqual(sync.pending, [change])
        server.rows.removeValue(forKey: entry.id.uuidString)
        try await sync.sync(read)
        XCTAssertTrue(sync.pending.isEmpty)
        XCTAssertTrue(store.entries.isEmpty)
    }

    func testSupersededDeleteReplyDoesNotRestoreOverNewPendingLocalEdit() async throws {
        let (sync, store, _, server, read) = setup()
        var entry = meal()
        let saved = await store.save(entry)
        XCTAssertTrue(saved)
        try await sync.sync(read)
        let deleted = await store.delete(entry.id)
        XCTAssertTrue(deleted)
        let change = try XCTUnwrap(sync.pending.first)
        var row = try XCTUnwrap(server.rows[entry.id.uuidString])
        row["modified"] = .number(change.modified + 1000)
        server.rows[entry.id.uuidString] = row
        entry.foodName = "Nuova modifica locale"
        try await sync.sync { method, args in
            if method == "deleteFoodDiaryEntry" {
                let savedNew = await store.save(entry)
                XCTAssertTrue(savedNew)
            }
            return try await read(method, args)
        }
        XCTAssertEqual(store.entries.first?.foodName, "Nuova modifica locale")
        XCTAssertEqual(sync.pending.count, 1)
        XCTAssertFalse(try XCTUnwrap(sync.pending.first).deleted)
    }
    func testFailedRestoreFollowedByServerTombstoneCompletesPendingDelete() async throws {
        let (sync, store, writer, server, read) = setup()
        let entry = meal()
        let saved = await store.save(entry)
        XCTAssertTrue(saved)
        try await sync.sync(read)
        let deleted = await store.delete(entry.id)
        XCTAssertTrue(deleted)
        let change = try XCTUnwrap(sync.pending.first)
        var row = try XCTUnwrap(server.rows[entry.id.uuidString])
        row["modified"] = .number(change.modified + 1000)
        server.rows[entry.id.uuidString] = row
        writer.failNextWrite = true
        try await sync.sync(read)
        XCTAssertEqual(store.entries.first?.confirmed, false)
        XCTAssertEqual(sync.pending, [change])
        row["deleted"] = .bool(true)
        row["modified"] = .number(change.modified + 2000)
        server.rows[entry.id.uuidString] = row
        try await sync.sync(read)
        XCTAssertTrue(sync.pending.isEmpty)
        XCTAssertTrue(store.entries.isEmpty)
    }
}
