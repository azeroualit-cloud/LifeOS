import XCTest
@testable import LifeOSProbe

/// NUTRITION-STATS-103: Statistiche periods (S / M / 6M / A, swipe back) and the pinned values.
final class NativeNutritionStatsTests: XCTestCase {
    private var calendar: Calendar { NativeHealthWeek.calendar }
    private func day(_ year: Int, _ month: Int, _ day: Int) -> Date {
        calendar.date(from: DateComponents(year: year, month: month, day: day))!
    }

    func testWeekRunsMondayToSundayAndSwipesBack() {
        let now = day(2026, 12, 9) // Wednesday
        let current = NativeStatsPeriod.week.interval(offset: 0, now: now)
        XCTAssertEqual(current.start, day(2026, 12, 7))
        XCTAssertEqual(current.end, day(2026, 12, 13))
        let previous = NativeStatsPeriod.week.interval(offset: -1, now: now)
        XCTAssertEqual(previous.start, day(2026, 11, 30))
        XCTAssertEqual(previous.end, day(2026, 12, 6))
    }

    func testMonthHalfAndYearIntervals() {
        let now = day(2026, 12, 9)
        let month = NativeStatsPeriod.month.interval(offset: -1, now: now)
        XCTAssertEqual(month.start, day(2026, 11, 1)); XCTAssertEqual(month.end, day(2026, 11, 30))
        let half = NativeStatsPeriod.half.interval(offset: 0, now: now)
        XCTAssertEqual(half.start, day(2026, 7, 1)); XCTAssertEqual(half.end, day(2026, 12, 31))
        let year = NativeStatsPeriod.year.interval(offset: -1, now: now)
        XCTAssertEqual(year.start, day(2025, 1, 1)); XCTAssertEqual(year.end, day(2025, 12, 31))
        XCTAssertTrue(NativeStatsPeriod.half.weekly); XCTAssertFalse(NativeStatsPeriod.month.weekly)
    }

    func testDetailOpensOnThePeriodOfThePastDay() {
        let now = day(2026, 12, 9)
        XCTAssertEqual(NativeStatsPeriod.week.offset(containing: day(2026, 12, 6), now: now), -1)
        XCTAssertEqual(NativeStatsPeriod.week.offset(containing: day(2026, 12, 7), now: now), 0)
        XCTAssertEqual(NativeStatsPeriod.month.offset(containing: day(2026, 10, 31), now: now), -2)
        XCTAssertEqual(NativeStatsPeriod.week.offset(containing: day(2026, 12, 20), now: now), 0, "never a future period")
    }

    func testPinsDefaultToWeightCaloriesProteinFibreAndStarredMicronutrients() {
        let pins = NativeStatsPins.metrics("", favorites: "vitaminC,zinc").map(\.id)
        XCTAssertEqual(pins, ["weight", "calories", "protein", "fibre", "vitaminC", "zinc"])
    }

    func testPinsKeepOrderDropUnknownAndDuplicates() {
        let pins = NativeStatsPins.metrics("magnesium,calories,unknown,calories,weight", favorites: "")
        XCTAssertEqual(pins.map(\.id), ["magnesium", "calories", "weight"])
        XCTAssertEqual(NativeStatsPins.encode(pins), "magnesium,calories,weight")
    }

    func testMetricTitlesUnitsAndOverGoal() {
        XCTAssertEqual(NativeStatsMetric.weight.unit, "kg")
        XCTAssertEqual(NativeStatsMetric.fibre.title, "Fibre")
        XCTAssertEqual(NativeStatsMetric(id: "magnesium").title, "Magnesio")
        XCTAssertTrue(NativeStatsMetric.fat.isOver(200, goal: 70))
        XCTAssertFalse(NativeStatsMetric.fat.isOver(80, goal: 70))
        XCTAssertFalse(NativeStatsMetric.weight.isOver(90, goal: 70))
        XCTAssertEqual(NativeStatsMetric.calories.format(nil), "—")
    }
}
