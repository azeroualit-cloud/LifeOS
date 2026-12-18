import XCTest
@testable import LifeOSProbe

/// SIRI-109: «Segna pasto» finds the same food the app search finds, never a cocktail or a supplement.
@MainActor final class NativeSiriIntentsTests: XCTestCase {
    func testDictatedWeightKeepsDecimalDigits() {
        for text in ["82,5", "82.5", "82 virgola cinque", "82 punto 5 kg", "82, 50 chili"] {
            XCTAssertEqual(NativeVoiceInput.weight(text), 82.5, text)
        }
        XCTAssertEqual(NativeVoiceInput.weight("80 virgola 05"), 80.05)
        XCTAssertEqual(NativeVoiceInput.weight("80"), 80)
        XCTAssertEqual(NativeVoiceInput.weight("82 virgola zero cinque"), 82.05)
        XCTAssertNil(NativeVoiceInput.weight("82 virgola cinque sei sette"))
        for bad in ["80,", "80 5", "80.5.2", "0", "-1", "501", "80 libbre"] {
            XCTAssertNil(NativeVoiceInput.weight(bad), bad)
        }
    }

    func testDictatedMealHasOneQuantityAndFood() {
        for text in ["150 grammi di pollo", "150g pollo", "pollo 150 g", "pollo 150", "150 pollo", "Ho mangiato 150 grammi di pollo.", "Aggiungi pollo 150 g"] {
            XCTAssertEqual(NativeVoiceInput.meal(text)?.name, "pollo", text)
            XCTAssertEqual(NativeVoiceInput.meal(text)?.grams, 150, text)
        }
        for bad in ["pollo", "0 pollo", "2 kg di pollo", "150 g", "100 pollo 200 riso", "1,5 pollo", "10000 pollo"] {
            XCTAssertNil(NativeVoiceInput.meal(bad), bad)
        }
    }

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
