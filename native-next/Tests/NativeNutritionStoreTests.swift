import XCTest
@testable import LifeOSProbe

@MainActor private final class NutritionWriterProbe: NativeNutritionWriting {
    var writes: [NativeNutritionEntry] = []
    var deletions: [UUID] = []
    var fail = false
    var denied = false
    var authorizationRequests: [Bool] = []
    func delete(_ entry: NativeNutritionEntry) async throws {
        deletions.append(entry.id)
        if fail { throw Message(text: "Interrupted deletion") }
    }
    func authorize(includeFibre: Bool) async throws { authorizationRequests.append(includeFibre); if denied { throw Message(text: "Denied") } }
    func write(_ entry: NativeNutritionEntry) async throws {
        writes.append(entry)
        if fail { throw Message(text: "Interrupted after remote save") }
    }
}
@MainActor final class NativeNutritionStoreTests: XCTestCase {
    private func directory() -> URL { FileManager.default.temporaryDirectory.appendingPathComponent(UUID().uuidString) }
    private func entry() -> NativeNutritionEntry { .init(id: UUID(), revision: 0, date: Date(), protein: 10, carbohydrate: 20, fat: 5, confirmed: false) }
    func testCopyPreservesOriginalAndPersistsBothAfterRestart() async throws {
        let root = directory()
        defer { try? FileManager.default.removeItem(at: root) }
        let writer = NutritionWriterProbe()
        let store = NativeNutritionStore(directory: root, writer: writer)
        let first = await store.save(entry())
        XCTAssertTrue(first)
        let original = try XCTUnwrap(store.entries.first)
        let copy = original.repeated(on: Date())
        XCTAssertNotEqual(copy.id, original.id)
        let saved = await store.save(copy)
        XCTAssertTrue(saved)
        let restored = NativeNutritionStore(directory: root, writer: writer)
        XCTAssertEqual(restored.entries.map(\.id), [original.id, copy.id])
        XCTAssertTrue(restored.entries.allSatisfy { $0.confirmed && $0.calories == original.calories })
        XCTAssertEqual(writer.writes.count, 2)
    }

    func testLegacyEntriesWithoutDeletionFieldRemainReadable() throws {
        var json = try XCTUnwrap(JSONSerialization.jsonObject(with: JSONEncoder().encode(entry())) as? [String: Any])
        json.removeValue(forKey: "deletionPending")
        let decoded = try JSONDecoder().decode(NativeNutritionEntry.self, from: JSONSerialization.data(withJSONObject: json))
        XCTAssertNil(decoded.deletionPending)
        XCTAssertEqual(decoded.calories, 165)
    }
    func testLabelEnergyFibreAndPortionSurviveFailedWriteRestartAndRetry() async throws {
        let root = directory(); defer { try? FileManager.default.removeItem(at: root) }
        let writer = NutritionWriterProbe(); writer.fail = true
        let value = try XCTUnwrap(NativeNutritionEntry.portion(id: UUID(), date: Date(),
            protein: 6, carbohydrate: 60, fat: 20, fibre: 8, calories: 450, grams: 20))
        let first = NativeNutritionStore(directory: root, writer: writer)
        let failed = await first.save(value); XCTAssertFalse(failed)
        let restarted = NativeNutritionStore(directory: root, writer: writer)
        let pending = try XCTUnwrap(restarted.entries.first)
        XCTAssertEqual(pending.calories, 90); XCTAssertEqual(pending.fibre, Decimal(string: "1.6"))
        XCTAssertEqual(pending.portionGrams, 20)
        writer.fail = false
        let saved = await restarted.save(pending, retry: true); XCTAssertTrue(saved)
        XCTAssertEqual(writer.writes.map(\.revision), [1, 1])
        XCTAssertEqual(writer.writes.map(\.calories), [90, 90])
        XCTAssertEqual(writer.authorizationRequests, [true, true])
        XCTAssertEqual(restarted.entries.first?.fibre, Decimal(string: "1.6"))
    }
    func testDeniedDeletionRetainsRecoverableRow() async {
        let root = directory(); defer { try? FileManager.default.removeItem(at: root) }
        let writer = NutritionWriterProbe(), original = entry()
        let store = NativeNutritionStore(directory: root, writer: writer)
        let saved = await store.save(original); XCTAssertTrue(saved)
        writer.denied = true
        let removed = await store.delete(original.id); XCTAssertFalse(removed)
        XCTAssertEqual(store.entries.first?.id, original.id)
        XCTAssertEqual(store.entries.first?.deletionPending, true)
        XCTAssertTrue(writer.deletions.isEmpty)
        XCTAssertEqual(writer.authorizationRequests, [false, false], "Legacy entries must not require fibre authorization")
    }
    func testInterruptedDeletionSurvivesRestartAndRetryKeepsIdentity() async {
        let root = directory(); defer { try? FileManager.default.removeItem(at: root) }
        let writer = NutritionWriterProbe(), original = entry()
        let store = NativeNutritionStore(directory: root, writer: writer)
        let saved = await store.save(original); XCTAssertTrue(saved)
        writer.fail = true
        let removed = await store.delete(original.id); XCTAssertFalse(removed)
        XCTAssertEqual(store.entries.first?.deletionPending, true)
        let restarted = NativeNutritionStore(directory: root, writer: writer)
        XCTAssertEqual(restarted.entries.first?.deletionPending, true)
        let blocked = await restarted.save(entry()); XCTAssertFalse(blocked)
        writer.fail = false
        let retried = await restarted.delete(original.id); XCTAssertTrue(retried)
        XCTAssertTrue(restarted.entries.isEmpty)
        XCTAssertTrue(NativeNutritionStore(directory: root, writer: writer).entries.isEmpty)
        XCTAssertEqual(writer.deletions, [original.id, original.id])
    }
    func testStaleEditorCannotRecreateDeletedRecord() async {
        let root = directory(); defer { try? FileManager.default.removeItem(at: root) }
        let writer = NutritionWriterProbe(), original = entry()
        let store = NativeNutritionStore(directory: root, writer: writer)
        let saved = await store.save(original); XCTAssertTrue(saved)
        let revision = store.entries[0].revision
        let removed = await store.delete(original.id); XCTAssertTrue(removed)
        let stale = await store.save(original, expectedRevision: revision)
        XCTAssertFalse(stale)
        XCTAssertTrue(store.entries.isEmpty)
        XCTAssertEqual(writer.writes.count, 1)
    }
    func testRetryAfterRestartRetainsIdentityRevisionAndPayload() async {
        let root = directory(); defer { try? FileManager.default.removeItem(at: root) }
        let writer = NutritionWriterProbe(); writer.fail = true
        let first = NativeNutritionStore(directory: root, writer: writer)
        let original = entry()
        let initial = await first.save(original); XCTAssertFalse(initial)
        XCTAssertFalse(first.entries[0].confirmed)
        let restarted = NativeNutritionStore(directory: root, writer: writer)
        writer.fail = false
        let retried = await restarted.save(restarted.entries[0], retry: true); XCTAssertTrue(retried)
        XCTAssertEqual(writer.writes.map(\.id), [original.id, original.id])
        XCTAssertEqual(writer.writes.map(\.revision), [1, 1])
        XCTAssertEqual(restarted.entries.count, 1); XCTAssertTrue(restarted.entries[0].confirmed)
        var edited = restarted.entries[0]; edited.protein = 30
        let savedEdit = await restarted.save(edited); XCTAssertTrue(savedEdit)
        XCTAssertEqual(writer.writes.last?.revision, 2)
        XCTAssertEqual(restarted.entries[0].calories, 245)
    }
    func testPendingPayloadCanBeCorrectedWithAHigherRevision() async {
        let root = directory(); defer { try? FileManager.default.removeItem(at: root) }
        let writer = NutritionWriterProbe(); writer.fail = true
        let store = NativeNutritionStore(directory: root, writer: writer)
        let original = entry()
        let failed = await store.save(original); XCTAssertFalse(failed)
        var corrected = original; corrected.protein = 20
        writer.fail = false
        let saved = await store.save(corrected); XCTAssertTrue(saved)
        XCTAssertEqual(writer.writes.map(\.revision), [1, 2])
        XCTAssertEqual(store.entries.count, 1)
        XCTAssertTrue(store.entries[0].confirmed)
        XCTAssertEqual(store.entries[0].calories, 205)
    }
    func testDeniedAuthorizationDoesNotCreateAConfirmedOrPendingRecord() async {
        let root = directory(); defer { try? FileManager.default.removeItem(at: root) }
        let writer = NutritionWriterProbe(); writer.denied = true
        let store = NativeNutritionStore(directory: root, writer: writer)
        let saved = await store.save(entry()); XCTAssertFalse(saved)
        XCTAssertTrue(store.entries.isEmpty); XCTAssertTrue(writer.writes.isEmpty)
    }
    func testCorruptArchiveIsNotSilentlyOverwritten() async throws {
        let root = directory(); defer { try? FileManager.default.removeItem(at: root) }
        try FileManager.default.createDirectory(at: root, withIntermediateDirectories: true)
        let bytes = Data("broken".utf8); try bytes.write(to: root.appendingPathComponent("entries.json"))
        let store = NativeNutritionStore(directory: root, writer: NutritionWriterProbe())
        let saved = await store.save(entry()); XCTAssertFalse(saved)
        XCTAssertEqual(try Data(contentsOf: root.appendingPathComponent("entries.json")), bytes)
    }

    func testMissingSamplePreservesDiaryAndHealth() async throws {
        let root = directory(); defer { try? FileManager.default.removeItem(at: root) }
        let writer = NutritionWriterProbe()
        let store = NativeNutritionStore(directory: root, writer: writer)
        let kept = try XCTUnwrap(NativeNutritionEntry.direct(id: UUID(), date: Date(), protein: 30, carbohydrate: 40, fat: 10, fibre: 5))
        let lost = try XCTUnwrap(NativeNutritionEntry.direct(id: UUID(), date: Date(), protein: 20, carbohydrate: 10, fat: 5, fibre: 0))
        let a = await store.save(kept); XCTAssertTrue(a)
        let b = await store.save(lost); XCTAssertTrue(b)
        let later = Date().addingTimeInterval(NativeHealthMirror.settle + 1)
        XCTAssertTrue(NativeHealthMirror.deletedInHealth(store.entries, energyRead: false, inHealth: [], readAt: later).isEmpty)
        XCTAssertTrue(NativeHealthMirror.deletedInHealth(store.entries, energyRead: true, inHealth: [kept.id], readAt: Date()).isEmpty, "just saved")
        let gone = NativeHealthMirror.deletedInHealth(store.entries, energyRead: true, inHealth: [kept.id], readAt: later)
        XCTAssertEqual(gone, [lost.id])
        writer.writes = []
        var told: [UUID] = []
        store.onLocalChange = { told.append($0) }
        XCTAssertTrue(writer.writes.isEmpty && writer.deletions.isEmpty)
        XCTAssertEqual(Set(store.entries.map(\.id)), [kept.id, lost.id])
        XCTAssertTrue(told.isEmpty)
        let reopened = NativeNutritionStore(directory: root, writer: writer)
        XCTAssertEqual(Set(reopened.entries.map(\.id)), [kept.id, lost.id])
        XCTAssertEqual(NativeHealthMirror.lifeOSID("lifeos-nutrition-" + lost.id.uuidString + "-3"), lost.id)
        XCTAssertNil(NativeHealthMirror.lifeOSID("lifeos-nutrition-" + lost.id.uuidString + "-0"))
    }

    /// Supplements without declared nutrition write no energy sample: they are never taken as deleted.
    func testMealsWithoutEnergyAreNeverTakenAsDeleted() {
        let old = Date().addingTimeInterval(-86_400)
        let supplement = NativeNutritionEntry(id: UUID(), revision: 1, date: old, protein: 0, carbohydrate: 0, fat: 0, confirmed: true, nutritionNotDeclared: true)
        let pending = NativeNutritionEntry(id: UUID(), revision: 1, date: old, protein: 1, carbohydrate: 1, fat: 1, confirmed: false)
        XCTAssertTrue(NativeHealthMirror.deletedInHealth([supplement, pending], energyRead: true, inHealth: [UUID()], readAt: Date()).isEmpty)
    }
}
