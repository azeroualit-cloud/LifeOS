import XCTest
@testable import LifeOSProbe

final class Native110Tests: XCTestCase {
    func testCalendarUsesRecordedCentsAndDetectsUnevenShares() {
        var policy: Record = ["treatment": .string("recovery"), "status": .string("Eseguito"), "amount": .number(-50.01), "actual_date": .string("2026-12-01"), "recovery_json": .string(#"[{"month":"2027-02","amount_cents":2500},{"month":"2027-01","amount_cents":2501}]"#)]
        let result = Recovery110.read([policy])
        XCTAssertEqual(result.items.map(\.cents), [2501,2500])
        XCTAssertTrue(result.issues.isEmpty)
        policy["amount"] = .number(-50)
        XCTAssertEqual(Recovery110.read([policy]).issues.count, 1)
    }
    func testCSVIncludesBothEndsEscapesQuotesAndRejectsDuplicates() throws {
        let rows: [Record] = (1...3).map { ["row": .int($0), "date": .string("2026-10-0\($0)"), "amount": .number(-12.34), "name": .string(" =A\"B")] }
        let csv = try FinanceCSV110(rows: rows, from: "2026-10-01", to: "2026-10-02")
        let content = String(decoding: csv.bytes, as: UTF8.self)
        XCTAssertTrue(content.contains("'=A\"\"B"))
        XCTAssertTrue(content.contains("2026-10-01"))
        XCTAssertTrue(content.contains("2026-10-02"))
        XCTAssertFalse(content.contains("2026-10-03"))
        XCTAssertThrowsError(try FinanceCSV110(rows: rows + rows, from: "2026-10-01", to: "2026-10-02"))
    }
    func testSharedRuleHonorsFractionalAndLargeThresholds() {
        let rule: Record = ["type": .string("recurringOver"), "params": .object(["percent": .number(65.5), "euro": .number(65.55)])]
        let settings = NativeFinanceAlertRules.settings(rule)
        let finance: Record = ["recurring": .array([.object(["name": .string("Test"), "estimate": .number(100)])])]
        func count(_ amount: Double) -> Int {
            let tx: Record = ["date": .string("2026-10-04"), "category": .string("Test"), "amount": .number(-amount)]
            return NativeFinanceAlertRules.candidates(finance: finance, transactions: [tx], settings: settings, month: "2026-10").count
        }
        XCTAssertEqual(count(165.54), 0)
        XCTAssertEqual(count(165.55), 1)
    }
    func testArchiveKeepsUncertainFlagAndHistory() throws {
        var archive = NativeArchive()
        archive.pending = [PendingWrite(id: "1", method: "deleteMovement", payload: [:], awaitingVerification: true)]
        archive.changes110 = [["id": .string("demo")]]
        let saved = try NativeArchive.fast(archive.fastData())
        XCTAssertEqual(saved.pending.first?.awaitingVerification, true)
        XCTAssertEqual(saved.changes110, archive.changes110)
    }
    @MainActor func testMissingDaysDoNotBecomeZero() async {
        XCTAssertEqual(NativeCross110.average(["a","b","c"], ["a": 0,"c": 20]), 10)
        XCTAssertNil(NativeCross110.average(["a"], [:]))
    }
}
