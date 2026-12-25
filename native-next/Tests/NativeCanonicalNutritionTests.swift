import XCTest
@testable import LifeOSProbe

final class NativeCanonicalNutritionTests: XCTestCase {
    func testCanonicalDayCountsFutureMealsAndDoesNotAddHealthMirror() throws {
        let response = """
        {"day":"2026-09-11","entries":[{"at":"2026-09-11T13:00:00+01:00"}],"macros":{"calories":{"amount":731,"goal":2400},"protein":{"amount":42,"goal":100},"carbohydrate":{"amount":80,"goal":250},"fat":{"amount":25,"goal":80},"fibre":{"amount":null,"goal":30,"partial":true}},"nutrients":[{"key":"magnesium","amount":70,"goal":350,"percent":20,"partial":true,"estimated":false}],"health":{"calories":{"mirrored":731,"external":20,"observedTotal":751}}}
        """
        let value = try JSONDecoder().decode(NativeCanonicalNutritionDay.self, from: Data(response.utf8))
        XCTAssertEqual(value.day, "2026-09-11")
        XCTAssertEqual(value.macros.calories.amount, 731)
        XCTAssertEqual(value.macros.protein.amount, 42)
        XCTAssertNil(value.macros.fibre.amount)
        XCTAssertEqual(value.nutrient("magnesium")?.percent, 20)
    }
    func testMissingAndZeroAreDistinctAndInvalidNumbersRejected() throws {
        let decoder = JSONDecoder()
        XCTAssertNil(try decoder.decode(NativeCanonicalMetric.self, from: Data(#"{"amount":null,"goal":30}"#.utf8)).amount)
        XCTAssertEqual(try decoder.decode(NativeCanonicalMetric.self, from: Data(#"{"amount":0,"goal":30}"#.utf8)).amount, 0)
        XCTAssertThrowsError(try decoder.decode(NativeCanonicalMetric.self, from: Data(#"{"amount":-2,"goal":30}"#.utf8)))
        XCTAssertThrowsError(try decoder.decode(NativeCanonicalMetric.self, from: Data(#"{"goal":30}"#.utf8)))
        XCTAssertThrowsError(try decoder.decode(NativeCanonicalMetric.self, from: Data(#"{"amount":"4","goal":30}"#.utf8)))
    }
}
