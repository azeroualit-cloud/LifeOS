import XCTest
@testable import LifeOSProbe

@MainActor final class NativeGoalSettingJournalTests: XCTestCase {
    func testGoalConflictKeepsDraftAndDoesNotRebaseOnRefetch() async throws {
        let suite = "lifeos-goals-conflict-" + UUID().uuidString
        let defaults = try XCTUnwrap(UserDefaults(suiteName:suite))
        defer { defaults.removePersistentDomain(forName:suite) }
        var remote: Record = ["fixedCalories":.number(2800),"micro":.object(["magnesium":.number(280)])]
        var token = "r1", writes = 0
        let read: (String,[JSONValue]) async throws -> JSONValue = { method,args in
            if method == "saveSettings" {
                writes += 1
                XCTAssertEqual(args[3].string,token)
                for (key,value) in args[1].object { remote[key] = value }
                token = "r3"
            }
            return .object(["doc":.object(remote),"modified":.number(100),"token":.string(token),"saved":.bool(method=="saveSettings")])
        }
        var journal = NativeGoalSettingJournal(defaults:defaults)
        let initial: Record = ["fixedCalories":.number(2800)]
        _ = await journal.sync(local:initial,legacyStamp:0,read:read)
        journal.edit(["fixedCalories":.number(2900)])
        remote["fixedCalories"] = .number(3000); remote["micro"] = .object(["magnesium":.number(320)]); token = "r2"
        let conflict = await journal.sync(local:["fixedCalories":.number(2900)],legacyStamp:0,read:read)
        XCTAssertNil(conflict);XCTAssertEqual(journal.state,.conflict);XCTAssertEqual(writes,0)
        journal = NativeGoalSettingJournal(defaults:defaults)
        XCTAssertEqual(journal.pendingPatch?["fixedCalories"],.number(2900))
        _ = await journal.sync(local:["fixedCalories":.number(2900)],legacyStamp:0,read:read)
        journal.resolve(keepLocal:true)
        let applied = await journal.sync(local:["fixedCalories":.number(2900)],legacyStamp:0,read:read)
        XCTAssertEqual(applied?["fixedCalories"],.number(2900))
        XCTAssertEqual(applied?["micro"],.object(["magnesium":.number(320)]))
        XCTAssertEqual(writes,1); XCTAssertEqual(journal.state,.synced)
    }
}
