import XCTest
@testable import LifeOSProbe

@MainActor final class NativeFoodCatalogJournalTests: XCTestCase {
    private func row(_ name:String,_ token:String) -> Record {
        ["id":.string("fixture"),"name":.string(name),"family":.string("meal"),"basis":.string("g"),
         "kcal":.number(100),"protein":.number(5),"carbs":.number(10),"fat":.number(2),"fibre":.null,
         "micro":.object([:]),"aliases":.array([]),"note":.string(""),"app":.object([:]),"token":.string(token)]
    }
    func testStaleFoodEditSurvivesRelaunchAndRequiresExplicitResolution() async throws {
        let suite="food-journal-"+UUID().uuidString
        let defaults=try XCTUnwrap(UserDefaults(suiteName:suite))
        defer { defaults.removePersistentDomain(forName:suite) }
        defaults.set(true,forKey:NativeOnlineSync.foodsTransferredKey)
        var remote=row("Original","r1"),writes=0
        let read:NativeOnlineSync.Reader={ method,args in
            if method == "saveFood" {
                writes += 1
                XCTAssertEqual(args[1].string,remote.text("token"))
                remote=self.row(args[0].object.text("name"),"r3")
                return .object(["saved":.bool(true),"token":.string("r3")])
            }
            return .object(["full":.bool(true),"revisioned":.bool(true),"foods":.array([.object(remote)]),"stamp":.string("2026-12-24T10:00:00Z")])
        }
        var journal=NativeFoodCatalogJournal(defaults:defaults)
        try await journal.sync(read)
        let mine=try XCTUnwrap(NativeOnlineSync.food(row("Phone draft","r1")))
        let original=try XCTUnwrap(NativeOnlineSync.food(remote))
        journal.edited(old:[original],new:[mine],basedOn:["fixture":"r1"])
        // Crash before the local cache write: the exact journal payload is restored.
        remote=row("Web confirmed","r2")
        journal=NativeFoodCatalogJournal(defaults:defaults)
        try await journal.sync(read)
        XCTAssertEqual(journal.conflictIDs,["fixture"])
        XCTAssertEqual(writes,0)
        let retained=try JSONDecoder().decode([NativeGenericFood].self,from:XCTUnwrap(defaults.data(forKey:NativeOnlineSync.foodsKey)))
        XCTAssertEqual(retained.first?.name,"Phone draft")
        journal.resolve(id:"fixture",keepLocal:true)
        try await journal.sync(read)
        XCTAssertEqual(writes,1);XCTAssertEqual(remote.text("name"),"Phone draft")
        XCTAssertTrue(journal.conflictIDs.isEmpty)
    }
}
