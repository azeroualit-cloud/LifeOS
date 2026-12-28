import XCTest
@testable import LifeOSProbe

final class NativeConnectedSalaryAllocationTests: XCTestCase {
    private func row(_ kind: String, _ cents: Int, category: String? = nil, group: String? = nil, title: String? = nil,
                     groupName: String? = nil, plan: String? = nil, planKind: String? = nil) -> JSONValue {
        var r: Record = ["kind": .string(kind), "cents": .int(cents), "categoryId": category.map(JSONValue.string) ?? .null,
                         "categoryName": title.map(JSONValue.string) ?? .null, "groupId": group.map(JSONValue.string) ?? .null,
                         "groupName": groupName.map(JSONValue.string) ?? .null]
        if let plan { r["planId"] = .string(plan); r["planKind"] = planKind.map(JSONValue.string) ?? .null; r["name"] = .string("Spesa") }
        return .object(r)
    }
    private func fixture(salary: Int? = 180000, committed: Int = 55000, spent: Int = 10000, remaining: Int? = 115000,
                         commitments: [JSONValue]? = nil, spending: [JSONValue]? = nil, month: String = "2026-10", complete: Bool = true) -> Record {
        ["monthlySalary": .number(Double(salary ?? 0) / 100), "salaryObservationAvailable": .bool(salary != nil),
         "monthlyCommitted": .number(Double(committed) / 100), "monthlySpent": .number(Double(spent) / 100),
         "monthlyRemaining": .number(Double(remaining ?? -committed - spent) / 100),
         "salaryAllocation": .object(["version": .int(1), "month": .string(month), "asOfDay": .string("2026-10-25"),
            "revision": .int(7), "profileRevision": .int(3), "complete": .bool(complete),
            "salaryCents": salary.map(JSONValue.int) ?? .null, "committedCents": .int(committed), "spentCents": .int(spent),
            "remainingCents": remaining.map(JSONValue.int) ?? .null, "unknownCount": .int(0), "unknownCents": .int(0),
            "coverage": .object(["profileVerified": .bool(true), "unknownIncome": .bool(false)]),
            "commitments": .array(commitments ?? [row("fixed", 50000, category: "rent", group: "home", title: "Affitto", groupName: "Casa"), row("fixed", 5000, category: "water", group: "home", title: "Acqua", groupName: "Casa")]),
            "spending": .array(spending ?? [row("ordinary", 10000, category: "food", group: "custom", title: "Spesa", groupName: "Mobilità")])])]
    }
    func testExactPositivePartitionUsesDynamicGroupsAndNeverRescales() throws {
        let result = NativeConnectedSalaryPresentation(summary: fixture(), month: "2026-10")
        let groups = try XCTUnwrap(result.groups(mode: .area))
        XCTAssertEqual(result.totals.salary, 180000)
        XCTAssertEqual(groups.map(\.cents).reduce(0,+), 180000)
        XCTAssertEqual(groups.first { $0.id == "area:custom" }?.label, "Mobilità")
        XCTAssertEqual(groups.first { $0.id == "area:custom" }?.cents, 10000)
        XCTAssertEqual(groups.first { $0.id == "area:home" }?.cents, 55000)
        XCTAssertEqual(groups.first { $0.id == "remaining" }?.cents, 115000)
    }
    func testSignedRefundAndDeficitRemainVisibleWithoutFakePartition() throws {
        let r = NativeConnectedSalaryPresentation(summary: fixture(committed: 0, spent: -10000, remaining: 190000, commitments: [],
            spending: [row("ordinary", 10000, category: "food", group: "custom", title: "Spesa", groupName: "Mobilità"), row("refund", -20000, category: "refund", group: "income", title: "Rimborso", groupName: "Entrate")]), month: "2026-10")
        XCTAssertNil(r.groups(mode: .natura))
        XCTAssertEqual(r.totals.spent, -10000)
        XCTAssertEqual(r.signedAdjustments.map(\.cents), [-20000])
        let deficit = NativeConnectedSalaryPresentation(summary: fixture(salary: 5000, committed: 0, spent: 10000, remaining: -5000, commitments: []), month: "2026-10")
        XCTAssertNil(deficit.groups(mode: .area)); XCTAssertEqual(deficit.totals.remaining, -5000)
    }
    func testUnknownSalaryAndMalformedOrOldAllocationNeverUseCategoryTotals() {
        let unknown = NativeConnectedSalaryPresentation(summary: fixture(salary: nil, committed: 0, spent: 10000, remaining: nil, commitments: [], complete: false), month: "2026-10")
        XCTAssertNil(unknown.totals.salary); XCTAssertNil(unknown.totals.remaining); XCTAssertEqual(unknown.totals.spent, 10000)
        XCTAssertNil(unknown.groups(mode: .area))
        var legacy = fixture(); legacy.removeValue(forKey: "salaryAllocation")
        let old = NativeConnectedSalaryPresentation(summary: legacy, month: "2026-10")
        XCTAssertEqual(old.totals.salary, 180000); XCTAssertNil(old.groups(mode: .area))
        let mismatched = NativeConnectedSalaryPresentation(summary: fixture(month: "2026-09"), month: "2026-10")
        XCTAssertNil(mismatched.groups(mode: .area))
        let bad = NativeConnectedSalaryPresentation(summary: fixture(spending: [row("ordinary", 9999)]), month: "2026-10")
        XCTAssertEqual(bad.totals.spent, 10000); XCTAssertNil(bad.groups(mode: .area))
    }
    func testSameNamePlanAndExpenseRetainSeparateExactEntriesAndStableGroup() throws {
        let r = NativeConnectedSalaryPresentation(summary: fixture(committed: 3001, spent: 10000, remaining: 166999,
            commitments: [row("plan", 3001, category: "goal", group: "custom", title: "Obiettivo", groupName: "Mobilità", plan: "p1", planKind: "fund")]), month: "2026-10")
        let group = try XCTUnwrap(r.groups(mode: .area)?.first { $0.id == "area:custom" })
        XCTAssertEqual(group.cents, 13001)
        XCTAssertEqual(group.entries.map(\.label), ["Spesa", "Spesa"])
        XCTAssertEqual(Set(group.entries.map(\.id)).count, 2)
        XCTAssertEqual(r.groups(mode: .natura)?.first { $0.id == "nature:savings" }?.cents, 3001)
    }
    func testBudgetHeroSignedRefundShowsCreditAndExactDenominator() {
        let p = NativeConnectedSalaryPresentation(summary: fixture(committed: 0, spent: -10000, remaining: 190000, commitments: [],
            spending: [row("ordinary", 10000), row("refund", -20000)]), month: "2026-10")
        XCTAssertEqual(p.totals.spent, -10000)
        XCTAssertEqual(p.totals.remaining, 190000)
        XCTAssertEqual(p.budgetTotalCents, 180000)
        XCTAssertFalse(p.canShowBudgetBar)
    }
    func testBudgetHeroUnknownIncomeDoesNotFabricateRemainingOrDenominator() {
        let p = NativeConnectedSalaryPresentation(summary: fixture(salary: nil, committed: 0, spent: 10000, remaining: nil, commitments: [], complete: false), month: "2026-10")
        XCTAssertEqual(p.totals.spent, 10000)
        XCTAssertNil(p.totals.remaining)
        XCTAssertNil(p.budgetTotalCents)
        XCTAssertFalse(p.canShowBudgetBar)
    }
    func testBudgetHeroDeficitAndZeroKeepExactDenominator() {
        let deficit = NativeConnectedSalaryPresentation(summary: fixture(salary: 5000, committed: 0, spent: 10000, remaining: -5000, commitments: []), month: "2026-10")
        XCTAssertEqual(deficit.budgetTotalCents, 5000)
        XCTAssertTrue(deficit.canShowBudgetBar)
        let zero = NativeConnectedSalaryPresentation(summary: fixture(salary: 0, committed: 0, spent: 0, remaining: 0, commitments: [], spending: []), month: "2026-10")
        XCTAssertEqual(zero.budgetTotalCents, 0)
        XCTAssertEqual(zero.totals.remaining, 0)
        XCTAssertFalse(zero.canShowBudgetBar)
    }

}
