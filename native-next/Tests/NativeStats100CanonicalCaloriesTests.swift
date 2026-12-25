import Foundation
import XCTest
@testable import LifeOSProbe

final class NativeStats100CanonicalCaloriesTests: XCTestCase {
    private var period: NativeStats100.Period { .init(from: "2026-12-01", to: "2026-12-03") }
    private var local: NativeStats100.DayData {
        var result = NativeStats100.DayData()
        // Existing Stats100 path uses local sums and overwrites with positive HealthKit energy.
        result.kcal = ["2026-12-01": 790, "2026-12-02": 90, "2026-12-03": 1200]
        result.shifts = ["2026-12-01": "morning", "2026-12-02": "night", "2026-12-03": "rest"]
        result.steps = ["2026-12-01": 5000]
        result.spend = ["2026-12-01": 54]
        return result
    }
    private func snapshot() throws -> NativeNutritionPeriodSnapshot {
        let source = """
        {"from":"2026-12-01","to":"2026-12-03","daysWithEntries":2,"days":[
        {"day":"2026-12-01","entries":1,"macros":{"calories":{"amount":520,"goal":2200},"protein":{"amount":20,"goal":100},"carbohydrate":{"amount":30,"goal":200},"fat":{"amount":10,"goal":70},"fibre":{"amount":null,"goal":25}},"nutrients":{}},
        {"day":"2026-12-02","entries":1,"macros":{"calories":{"amount":0,"goal":2200},"protein":{"amount":0,"goal":100},"carbohydrate":{"amount":0,"goal":200},"fat":{"amount":0,"goal":70},"fibre":{"amount":0,"goal":25}},"nutrients":{}},
        {"day":"2026-12-03","entries":0,"macros":{"calories":{"amount":null,"goal":2200},"protein":{"amount":null,"goal":100},"carbohydrate":{"amount":null,"goal":200},"fat":{"amount":null,"goal":70},"fibre":{"amount":null,"goal":25}},"nutrients":{}}],"nutrients":[]}
        """
        let decoded = try JSONDecoder().decode(NativeCanonicalNutritionPeriod.self, from: Data(source.utf8))
        return try NativeNutritionPeriodSnapshot(periods: [decoded])
    }
    func testConnectedPeriodUsesDeclaredEnergyAndKnownZeroNotLocalHealthOverride() throws {
        let result = NativeStats100.withNutrition(local, canonical: try snapshot(), useCanonical: true, period: period)
        XCTAssertEqual(result.kcal, ["2026-12-01": 520, "2026-12-02": 0])
        XCTAssertEqual(NativeStats100.averageCalories(period.days, data: result), 260)
        XCTAssertEqual(result.steps, local.steps)
        XCTAssertEqual(result.spend, local.spend)
        let metric = NativeStats100.Metric(id: "__kcal", name: "Calorie al giorno", kind: .kcal)
        let rows = NativeStats100.compare(metric: metric, group: "turno", period: period, data: result, list: [])
        XCTAssertEqual(rows.map(\.key), ["morning", "night"])
        XCTAssertEqual(rows[1].text, "0 kcal")
        XCTAssertEqual(rows[1].n, 1)
    }
    func testUnavailableConnectedSnapshotNeverSubstitutesLocalPositiveCalories() {
        let result = NativeStats100.withNutrition(local, canonical: nil, useCanonical: true, period: period)
        XCTAssertTrue(result.kcal.isEmpty)
        XCTAssertNil(NativeStats100.averageCalories(period.days, data: result))
        let metric = NativeStats100.Metric(id: "__kcal", name: "Calorie al giorno", kind: .kcal)
        XCTAssertTrue(NativeStats100.compare(metric: metric, group: "turno", period: period, data: result, list: []).isEmpty)
    }
    func testMismatchedRangeAndStandaloneBehavior() throws {
        let outside = NativeStats100.Period(from: "2026-11-28", to: "2026-11-30")
        let result = NativeStats100.withNutrition(local, canonical: try snapshot(), useCanonical: true, period: outside)
        XCTAssertTrue(result.kcal.isEmpty)
        XCTAssertNil(NativeStats100.averageCalories(outside.days, data: result))
        let partlyOverlapping = NativeStats100.Period(from: "2026-11-30", to: "2026-12-01")
        XCTAssertTrue(NativeStats100.withNutrition(local, canonical: try snapshot(), useCanonical: true, period: partlyOverlapping).kcal.isEmpty)
        var standalone = local; standalone.kcal["2026-12-02"] = 0
        XCTAssertEqual(NativeStats100.withNutrition(standalone, canonical: nil, useCanonical: false, period: period), standalone)
        XCTAssertEqual(NativeStats100.averageCalories(period.days, data: standalone), 995)
    }
}
