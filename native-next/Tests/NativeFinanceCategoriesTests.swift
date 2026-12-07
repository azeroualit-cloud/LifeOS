import XCTest
@testable import LifeOSProbe

/// IPA-102: expense areas are the final list (same as the site); the income list still comes from the site setting.
final class NativeFinanceCategoriesTests: XCTestCase {
    override func tearDown() { UserDefaults.standard.removeObject(forKey: NativeFinanceCategories.key); super.tearDown() }

    func testExpenseTreeIsFixedAndIncomeComesFromTheSite() {
        UserDefaults.standard.removeObject(forKey: NativeFinanceCategories.key)
        XCTAssertEqual(NativeExpenseGroups.order.map(\.group), NativeCategoryTree.areas.map(\.area))
        let doc: Record = ["groups": .array([
            .object(["name": .string("Regali"), "items": .array([.string("Regali")])]),
        ]), "income": .array([.string("Stipendio"), .string("Altre entrate")])]
        NativeFinanceCategories.store(doc)
        XCTAssertEqual(NativeExpenseGroups.order.map(\.group), NativeCategoryTree.areas.map(\.area), "the Admin document no longer changes the areas")
        XCTAssertEqual(NativeCategoryCatalog.choices(type: "Spesa", current: "Palestra").last, "Palestra", "an old category stays selectable on its movement")
        XCTAssertEqual(NativeCategoryCatalog.incomeChoices, ["Stipendio", "Altre entrate"])
        NativeFinanceCategories.store([:])
        XCTAssertNil(NativeFinanceCategories.current)
    }
}
