import Foundation
import XCTest
@testable import LifeOSProbe

final class NativeWrappedCanonicalNutritionTests: XCTestCase {
    private func snapshot(from: String, to: String, energy: [String: Double], missingMacros: Set<String> = []) throws -> NativeNutritionPeriodSnapshot {
        let days = NativeWrapped.days(from, to).map { day -> [String: Any] in
            let amount: Any = energy[day].map { $0 as Any } ?? NSNull()
            let macro: Any = energy[day] != nil && !missingMacros.contains(day) ? (20 as Any) : NSNull()
            return ["day": day, "entries": energy[day] == nil ? 0 : 1,
                    "macros": ["calories": ["amount": amount, "goal": 2200], "protein": ["amount": macro, "goal": 100],
                               "carbohydrate": ["amount": macro, "goal": 200], "fat": ["amount": macro, "goal": 70], "fibre": ["amount": NSNull(), "goal": 25]], "nutrients": [:]]
        }
        let raw: [String: Any] = ["from": from, "to": to, "daysWithEntries": energy.count, "days": days, "nutrients": []]
        let encoded = try JSONSerialization.data(withJSONObject: raw)
        return try NativeNutritionPeriodSnapshot(periods: [JSONDecoder().decode(NativeCanonicalNutritionPeriod.self, from: encoded)])
    }
    private func legacy(from: String, to: String) -> NativeWrappedInput {
        var result = NativeWrappedInput()
        for day in NativeWrapped.days(from, to) { result.days[day] = NativeWrappedDay(spend: 12, kcal: 1900, protein: 88, carbs: 88, fat: 88, meals: 3, steps: 7000) }
        result.foods = ["Supplement fixture": 10]
        return result
    }
    func testWeeklyConnectedMeanIncludesKnownZeroAndRejectsLegacyDietaryOverride() throws {
        let from = "2026-12-07", to = "2026-12-13"
        let baseline = legacy(from: from, to: to)
        let result = try baseline.applyingCanonicalNutrition(snapshot(from: from, to: to, energy: [from: 520, "2026-12-08": 0], missingMacros: [from]), from: from, to: to)
        XCTAssertEqual(result.days[from]?.recordedNutrition?.calories, 520)
        XCTAssertNil(result.days[from]?.recordedNutrition?.protein)
        XCTAssertEqual(result.days["2026-12-08"]?.recordedNutrition?.calories, 0)
        XCTAssertNil(result.days["2026-12-09"]?.recordedNutrition)
        XCTAssertTrue(result.foods.isEmpty)
        XCTAssertTrue(result.days.values.allSatisfy { $0.meals == 0 })
        XCTAssertEqual(result.days[from]?.spend, 12)
        XCTAssertEqual(result.days[from]?.steps, 7000)
        let food = try XCTUnwrap(NativeWrapped.week(from, result).slides.first { $0.id == "food" })
        XCTAssertEqual(food.value, 260)
        XCTAssertTrue(food.caption.contains("2 giorni"))
        XCTAssertEqual(NativeWrapped.week(from, baseline).slides.first { $0.id == "food" }?.value, 1900)
    }
    func testAnnualExact365DaysIncludesLowAndZeroButNotAbsentOrSupplementNames() throws {
        let from = "2025-01-01", to = "2025-12-31"
        let amounts: [Double] = [520, 0, 100, 200, 300, 400, 480]
        let observed = Dictionary(uniqueKeysWithValues: zip(NativeWrapped.days(from, to).prefix(7), amounts))
        let snapshot = try snapshot(from: from, to: to, energy: observed)
        let result = try legacy(from: from, to: to).applyingCanonicalNutrition(snapshot, from: from, to: to)
        XCTAssertEqual(result.days.count, 365)
        XCTAssertEqual(result.days.values.compactMap(\.recordedNutrition).count, 7)
        let food = try XCTUnwrap(NativeWrapped.year(2025, result).first { $0.id == "food" })
        XCTAssertEqual(food.value, 286, "2,000 kcal divided by all 7 observed days, rounded")
        XCTAssertTrue(food.caption.contains("7 giorni"))
        XCTAssertFalse(food.footnote.contains("Supplement fixture"))
        XCTAssertTrue(food.footnote.contains("non disponibile"))
    }
    func testExactCoverageRejectsMissingWrongOrOverlappingSnapshotAndLeapYear() throws {
        let baseline = legacy(from: "2028-01-01", to: "2028-12-31")
        let full = try snapshot(from: "2028-01-01", to: "2028-12-31", energy: ["2028-02-29": 0])
        let result = try baseline.applyingCanonicalNutrition(full, from: "2028-01-01", to: "2028-12-31")
        XCTAssertEqual(result.days.count, 366)
        XCTAssertEqual(result.days["2028-02-29"]?.recordedNutrition?.calories, 0)
        XCTAssertThrowsError(try baseline.applyingCanonicalNutrition(nil, from: "2028-01-01", to: "2028-12-31"))
        let partial = try snapshot(from: "2028-01-02", to: "2028-12-31", energy: [:])
        XCTAssertThrowsError(try baseline.applyingCanonicalNutrition(partial, from: "2028-01-01", to: "2028-12-31"))
        XCTAssertThrowsError(try baseline.applyingCanonicalNutrition(full, from: "2027-01-01", to: "2027-12-31"))
    }
}
