import XCTest
@testable import LifeOSProbe

final class NativeCorrectionContractTests: XCTestCase {
    typealias Row = NativeCorrectionLedger.Movement

    private func movement(ordinary: Bool = false, fund: Row.Fund? = nil, utility: Row.Utility? = nil) -> Row {
        Row(row: 8, amountCents: -5000, date: "2020-03-20", versionToken: String(repeating: "a", count: 64),
            description: "Test", historicalWriteBlocked: true, closedCorrectionEligible: ordinary,
            closedLinkedFundCorrection: fund, closedLinkedUtilityCorrection: utility)
    }

    func testEligibilityAndRevisionAreNeverInferredFromDescription() throws {
        let row = movement(ordinary: true)
        let draft = try XCTUnwrap(row.draft(revision: 7, amount: 5400, month: CivilDate.month(), shares: [:], requestID: "test-ordinary"))
        XCTAssertEqual(draft.integer("expectedRevision"), 7)
        XCTAssertEqual(draft.text("expectedToken"), row.versionToken)
        XCTAssertEqual(draft.record("settlement").records("allocations").first?["cents"], .int(400))
        XCTAssertNil(row.draft(revision: 7, amount: 5400, month: "2020-03", shares: [:], requestID: "test-closed"))
        XCTAssertFalse(movement().eligible)
        let savings = try XCTUnwrap(row.draft(revision: 7, amount: 4800, month: nil, shares: [:], requestID: "test-savings"))
        XCTAssertEqual(savings.record("settlement").integer("savingsCents"), -200)
    }

    func testMovingIntoOpenMonthSettlesOnlyOldClosedAmount() throws {
        let row = movement(ordinary: true)
        let first = CivilDate.month(), next = NativePlanRules.adding(1, to: first)
        let command = try XCTUnwrap(row.draft(revision: 7, amount: 5400, month: first, shares: [:],
            requestID: "test-forward", newDate: CivilDate.day(),
            distribution: [.init(month: next, amount: "32.99"), .init(month: first, amount: "17.01")]))
        XCTAssertEqual(command.record("settlement").records("allocations").map { $0.integer("cents") }, [-1701, -3299])
        XCTAssertNil(row.draft(revision: 7, amount: 5400, month: first, shares: [:],
            requestID: "test-wrong-sum", newDate: CivilDate.day(), distribution: [.init(month: first, amount: "54")]))
    }

    func testLinkedFundKeepsPaymentIdentityAndHasNoSettlement() throws {
        let fund = Row.Fund(planRevision: 11, paymentId: "payment", planId: "fund", planName: "Test")
        XCTAssertFalse(movement(ordinary: true, fund: fund).eligible)
        let command = try XCTUnwrap(movement(fund: fund).draft(revision: 7, amount: 5200, month: nil, shares: [:], requestID: "test-fund"))
        XCTAssertEqual(command.text("expectedPaymentId"), "payment")
        XCTAssertEqual(command.integer("expectedPlanRevision"), 11)
        XCTAssertNil(command["settlement"])
    }

    func testUtilityRequiresExactSharesAndPreservesLockedSavings() throws {
        let month = CivilDate.month()
        let bill = Row.Utility(planRevision: 9, utilitySavingsCents: 500, billId: "bill", planName: "Test",
                               budgetAllocations: [.init(month: "2020-03", cents: 2000), .init(month: month, cents: 2500)])
        let row = movement(utility: bill)
        XCTAssertNil(row.draft(revision: 7, amount: 5400, month: month, shares: [:], requestID: "test-incomplete"))
        let command = try XCTUnwrap(row.draft(revision: 7, amount: 5400, month: month,
                                             shares: ["2020-03": "23,01", month: "25,99"], requestID: "test-utility"))
        XCTAssertEqual(command.text("expectedBillId"), "bill")
        XCTAssertEqual(command.records("billAllocations").count, 2)
        XCTAssertEqual(command.record("settlement").records("allocations").first?["cents"], .int(301))
    }

    func testExplicitUtilityRoleTakesPrecedenceOverLegacyNames() {
        XCTAssertTrue(NativeUtilityPeriodDraft.isCostFund(["utilityCostFund": .bool(true), "category": .string("Nuovo nome")]))
        XCTAssertFalse(NativeUtilityPeriodDraft.isCostFund(["utilityCostFund": .bool(false), "kind": .string("fund"), "category": .string("Gas")]))
    }
}
