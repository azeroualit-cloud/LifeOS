import XCTest
@testable import LifeOSProbe

/// Keep historical keys selectable while the active list follows the site.
final class NativeFinanceCategoriesTests: XCTestCase {
    override func tearDown() { UserDefaults.standard.removeObject(forKey: NativeFinanceCategories.key); super.tearDown() }

    func testExpenseTreeAndIncomeFollowTheSite() {
        UserDefaults.standard.removeObject(forKey: NativeFinanceCategories.key)
        XCTAssertEqual(NativeExpenseGroups.order.map(\.group), NativeCategoryTree.areas.map(\.area))
        let doc: Record = ["groups": .array([
            .object(["name": .string("Regali"), "items": .array([.string("Regali")])]),
        ]), "income": .array([.string("Stipendio"), .string("Altre entrate")])]
        NativeFinanceCategories.store(doc)
        XCTAssertEqual(NativeExpenseGroups.order.map(\.group), ["Regali"])
        XCTAssertEqual(NativeCategoryTree.area("Regali"), "Regali")
        XCTAssertEqual(NativeFinanceCategories.expenseChoices, ["Regali"])
        XCTAssertNil(NativeCategoryTree.guess("Esso Pontedera"))
        XCTAssertEqual(NativeCategoryCatalog.choices(type: "Spesa", current: "Palestra").last, "Palestra", "an old category stays selectable on its movement")
        XCTAssertEqual(NativeCategoryCatalog.incomeChoices, ["Stipendio", "Altre entrate"])
        // Missing/malformed transport is not an authoritative catalog reset.
        let confirmed = NativeFinanceCategories.current
        NativeFinanceCategories.store([:])
        XCTAssertEqual(NativeFinanceCategories.current, confirmed)
        NativeFinanceCategories.store(["groups": .string("invalid")])
        XCTAssertEqual(NativeFinanceCategories.current, confirmed)
        XCTAssertNil(NativeCategoryTree.guess("Esso Pontedera"))
        // A well-formed explicit empty legacy catalog retains the original reset behavior.
        NativeFinanceCategories.store(["groups": .array([])])
        XCTAssertNil(NativeFinanceCategories.current)
        XCTAssertEqual(NativeCategoryTree.guess("Esso Pontedera"), "Benzina")
    }
}
