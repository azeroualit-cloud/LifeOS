import XCTest
@testable import LifeOSProbe

/// SIRI-109: «Segna pasto» finds the same food the app search finds, never a cocktail or a supplement.
@MainActor final class NativeSiriIntentsTests: XCTestCase {
    func testSpokenNameFindsACatalogFood() {
        let food = LogMealIntent.match("pollo", personal: [])
        XCTAssertNotNil(food)
        XCTAssertNil(food?.cocktail)
        XCTAssertNotEqual(food?.family, .supplement)
    }
    func testUnknownNameFindsNothing() {
        XCTAssertNil(LogMealIntent.match("zzzzqqqqxx", personal: []))
    }
    func testGramsBuildAnEntry() throws {
        let food = try XCTUnwrap(LogMealIntent.match("pollo", personal: []))
        let entry = food.portion(id: UUID(), date: .now, grams: 150)
        XCTAssertEqual(entry?.foodName, food.name)
    }
}
