import XCTest
@testable import LifeOSProbe

/// SUPPLEMENT-STACK-2026-11-23: a stack becomes one entry per supplement with its dose.
@MainActor final class NativeSupplementStackTests: XCTestCase {
    func testStackEntriesUseEachDoseAndSkipMissingSupplements() throws {
        // Any catalog food works for the mapping (the test catalog has no supplements).
        let supplements = NativeFoodPicker.items(in: .all, personal: [])
        let first = try XCTUnwrap(supplements.first)
        let stack = NativeSupplementStack(id: "s1", name: "Mattina", items: [
            .init(foodID: first.id, name: first.name, quantity: 2),
            .init(foodID: "missing", name: "Altro", quantity: 1),
            .init(foodID: first.id, name: first.name, quantity: 0),
        ])
        let entries = NativeSupplementStackStore.entries(stack, date: .now, foods: supplements)
        XCTAssertEqual(entries.count, 1)
        XCTAssertEqual(entries.first?.foodName, first.name)
        let data = try JSONEncoder().encode(["stacks": [stack]])
        let decoded = try JSONDecoder().decode([String: [NativeSupplementStack]].self, from: data)
        XCTAssertEqual(decoded["stacks"], [stack], "the stacks travel as {stacks: [...]} like the site writes them")
    }
    func testQuickAddQuantity() throws {
        let food = try XCTUnwrap(NativeFoodPicker.items(in: .all, personal: []).first { $0.family != .supplement && $0.cocktail == nil })
        XCTAssertEqual(NativeFoodQuickAddSheet.quantity(for: food, typed: 150), 150)
        XCTAssertNil(NativeFoodQuickAddSheet.quantity(for: food, typed: nil), "a food without a number asks for it")
    }
    func testOneFieldNameAndQuantity() {
        XCTAssertEqual(NativeQuickQuery.parse("avena 63"), .init(name: "avena", quantity: 63))
        XCTAssertEqual(NativeQuickQuery.parse("63 avena"), .init(name: "avena", quantity: 63))
        XCTAssertEqual(NativeQuickQuery.parse("yogurt greco 150 g"), .init(name: "yogurt greco", quantity: 150))
        XCTAssertEqual(NativeQuickQuery.parse("latte 200ml"), .init(name: "latte", quantity: 200))
        XCTAssertEqual(NativeQuickQuery.parse("riso 72,5"), .init(name: "riso", quantity: Decimal(string: "72.5")))
        XCTAssertEqual(NativeQuickQuery.parse("avena"), .init(name: "avena", quantity: nil))
        XCTAssertEqual(NativeQuickQuery.parse("63"), .init(name: "63", quantity: nil), "a lone number stays a search (barcode)")
    }
    func testVersionedStackDraftSurvivesConflictAndRelaunch() async throws {
        let suite = "lifeos-stack-conflict-" + UUID().uuidString
        let defaults = try XCTUnwrap(UserDefaults(suiteName: suite))
        defer { defaults.removePersistentDomain(forName: suite) }
        let base = NativeSupplementStack(id: "s", name: "Mattina", items: [.init(foodID: "mg", name: "Magnesio", quantity: 2)])
        var mine = base; mine.items[0].quantity = 4
        var web = base; web.items[0].quantity = 3
        var server = base, token = "r1", stamp = 100.0
        var writes: [[JSONValue]] = []
        func snapshot(saved: Bool = false) throws -> JSONValue {
            let doc = try JSONDecoder().decode(JSONValue.self, from: JSONEncoder().encode(["stacks": [server]]))
            return .object(["doc": doc, "token": .string(token), "modified": .number(stamp), "saved": .bool(saved)])
        }
        let read: (String, [JSONValue]) async throws -> JSONValue = { method, args in
            if method == "getSettings" { return try snapshot() }
            writes.append(args)
            XCTAssertEqual(args.count, 4)
            XCTAssertEqual(args[3].string, token)
            server = try XCTUnwrap(JSONDecoder().decode([String: [NativeSupplementStack]].self, from: JSONEncoder().encode(args[1]))["stacks"]?.first)
            token = "r3"; stamp = args[2].number ?? 0
            return try snapshot(saved: true)
        }
        var store = NativeSupplementStackStore(defaults: defaults)
        await store.sync(read)
        XCTAssertEqual(store.stacks, [base])
        store.save(mine)
        server = web; token = "r2"; stamp = 200
        await store.sync(read)
        XCTAssertEqual(store.syncState, .conflict)
        XCTAssertEqual(store.stacks, [mine])
        XCTAssertTrue(writes.isEmpty)
        store = NativeSupplementStackStore(defaults: defaults)
        XCTAssertEqual(store.stacks, [mine])
        await store.sync(read)
        XCTAssertEqual(store.syncState, .conflict)
        store.resolveConflict(keepLocal: true)
        await store.sync(read)
        XCTAssertEqual(writes.count, 1)
        XCTAssertEqual(store.syncState, .synced)
        XCTAssertEqual(server, mine)
    }

    func testVersionedStackTimeoutDoesNotLoseDraftOrRepeatAfterReceiptWasLost() async throws {
        let suite = "lifeos-stack-retry-" + UUID().uuidString
        let defaults = try XCTUnwrap(UserDefaults(suiteName: suite))
        defer { defaults.removePersistentDomain(forName: suite) }
        let initial = NativeSupplementStack(id: "s", name: "Mattina", items: [.init(foodID: "mg", name: "Magnesio", quantity: 2)])
        var server = initial, token = "r1", stamp = 100.0, writes = 0
        let read: (String, [JSONValue]) async throws -> JSONValue = { method,args in
            if method == "saveSettings" {
                writes += 1
                XCTAssertEqual(args[3].string, "r1")
                server = try XCTUnwrap(JSONDecoder().decode([String: [NativeSupplementStack]].self, from: JSONEncoder().encode(args[1]))["stacks"]?.first)
                token = "r2"; stamp = args[2].number ?? 0
                throw NSError(domain: "LostReply", code: 1)
            }
            return .object(["doc": try JSONDecoder().decode(JSONValue.self, from: JSONEncoder().encode(["stacks": [server]])), "token": .string(token), "modified": .number(stamp)])
        }
        var store = NativeSupplementStackStore(defaults: defaults)
        await store.sync(read)
        var updated = initial; updated.items[0].quantity = 5
        store.save(updated)
        await store.sync(read)
        XCTAssertEqual(store.syncState, .pending)
        store = NativeSupplementStackStore(defaults: defaults)
        XCTAssertEqual(store.stacks,[updated])
        await store.sync(read)
        XCTAssertEqual(store.syncState,.synced)
        XCTAssertEqual(writes,1)
    }
    func testMissingRevisionNeverTurnsBlindLegacyWriteIntoSuccess() async throws {
        let suite = "lifeos-stack-legacy-" + UUID().uuidString
        let defaults = try XCTUnwrap(UserDefaults(suiteName: suite))
        defer { defaults.removePersistentDomain(forName: suite) }
        let store = NativeSupplementStackStore(defaults: defaults)
        let mine = NativeSupplementStack(id:"s",name:"Mine",items:[.init(foodID:"mg",name:"Magnesium",quantity:2)])
        store.save(mine)
        let read: (String,[JSONValue]) async throws -> JSONValue = { method,_ in
            XCTAssertEqual(method,"getSettings","unversioned service cannot receive a blind write")
            return .object(["doc":.object(["stacks":.array([])]),"modified":.number(100)])
        }
        await store.sync(read)
        XCTAssertEqual(store.syncState,.unavailable)
        XCTAssertEqual(store.stacks,[mine])
        XCTAssertEqual(NativeSupplementStackStore(defaults:defaults).stacks,[mine])
    }
}
