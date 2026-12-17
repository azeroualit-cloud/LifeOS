import XCTest
@testable import LifeOSProbe

final class MovementReview110Tests: XCTestCase {
    let saved: Record = ["name": .string("Test"), "date": .string("2026-12-17"), "amount": .number(50.01), "type": .string("Spesa"), "account": .string("Trade Republic"), "category": .string("Altro"), "budgetTreatment": .string("recovery"), "recoveryMonths": .string("2027-01, 2027-02"), "recoveryAmount": .number(50.01)]
    func testReversalMatchesOnlyUnchangedFields() {
        var current = saved
        current["amount"] = .number(-50.01)
        current["description"] = current.removeValue(forKey: "name")
        current["actual_date"] = current.removeValue(forKey: "date")
        current["movement_type"] = current.removeValue(forKey: "type")
        XCTAssertTrue(MovementReview110.matches(current,saved))
        for key in ["notes","account","category","movement_type","recoveryMonths","budgetTreatment"] {
            var changed = current
            changed[key] = .string("diverso")
            XCTAssertFalse(MovementReview110.matches(changed,saved))
        }
        current["amount"] = .number(-50)
        XCTAssertFalse(MovementReview110.matches(current,saved))
    }
    func testRestorationAndPlanSimulationPreserveCents() throws {
        let split = try XCTUnwrap(MovementReview110.restoredSplit(saved))
        func amount(_ month: String, _ destination: String, _ available: Int) -> Int {
            MovementReview110.impact(cents: 5001, available: available, destination: destination, bill: false, split: split, day: "2026-12-17", month: month)
        }
        XCTAssertEqual(amount("2026-12", NativeExpenseRouting.ordinary, 0), 0)
        XCTAssertEqual(amount("2027-01", NativeExpenseRouting.ordinary, 0), 2501)
        XCTAssertEqual(amount("2027-02", NativeExpenseRouting.ordinary, 0), 2500)
        XCTAssertEqual(amount("2027-01", "plan", 3000), 1001)
        XCTAssertEqual(amount("2027-01", NativeExpenseRouting.savings, 0), 0)
        var duplicate = saved
        duplicate["recoveryMonths"] = .string("2027-01, 2027-01")
        XCTAssertNil(MovementReview110.restoredSplit(duplicate))
    }
    func testDeletionRequiresActualReceipt() {
        XCTAssertTrue(MovementReview110.deletionConfirmed(.object(["deleted": .int(1)])))
        XCTAssertFalse(MovementReview110.deletionConfirmed(.object(["deleted": .int(0)])))
        XCTAssertFalse(MovementReview110.deletionConfirmed(.object([:])))
        XCTAssertFalse(NativeOfflinePolicy.cacheable("getMovementIdentity110"))
        XCTAssertFalse(NativeOfflinePolicy.cacheable("getRevisions110"))
    }
    @MainActor func testHistorySurvivesRestartAndReplacesRestoredRecord() async throws {
        let directory = FileManager.default.temporaryDirectory.appendingPathComponent(UUID().uuidString)
        try FileManager.default.createDirectory(at: directory, withIntermediateDirectories: true)
        defer { try? FileManager.default.removeItem(at: directory) }
        let store = NativeStore(directory: directory, migrateLegacy: false, automaticallySyncsWrites: false)
        try store.logMovement(before: saved, after: [:])
        let next = NativeStore(directory: directory, migrateLegacy: false, automaticallySyncsWrites: false)
        let first = try XCTUnwrap(next.state.changes110.first)
        XCTAssertEqual(first.record("before"), saved)
        try next.logMovement(before: [:], after: saved, replacing: first.text("id"))
        XCTAssertEqual(next.state.changes110.count, 1)
        XCTAssertEqual(next.state.changes110.first?.record("after"), saved)
    }
}
