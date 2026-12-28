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
        XCTAssertEqual(NativeStatsPeriod.week.offset(containing: day(2026, 12, 20), now: now), 0, "weight stays in the past")
        let planned = day(2026, 12, 20)
        let offset = NativeStatsPeriod.week.offset(containing: planned, now: now, allowFuture: true)
        XCTAssertGreaterThan(offset, 0)
        XCTAssertEqual(NativeStatsPeriod.week.interval(offset: offset, now: now).end, planned)
        let span = NativeHistoryDays.span(.custom, from: planned, to: now, now: now)
        XCTAssertEqual(span.end, planned)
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

extension NativeNutritionStatsTests {
    private func canonicalPeriod(energy: Double = 520) throws -> NativeCanonicalNutritionPeriod {
        let source = """
        {"from":"2026-12-01","to":"2026-12-03","daysWithEntries":2,
         "days":[
          {"day":"2026-12-01","entries":1,"macros":{"calories":{"amount":\(energy),"goal":2200},"protein":{"amount":20,"goal":100},"carbohydrate":{"amount":30,"goal":200},"fat":{"amount":10,"goal":70},"fibre":{"amount":null,"goal":25}},"nutrients":{"magnesium":42,"zinc":null}},
          {"day":"2026-12-02","entries":1,"macros":{"calories":{"amount":0,"goal":2200},"protein":{"amount":0,"goal":100},"carbohydrate":{"amount":0,"goal":200},"fat":{"amount":0,"goal":70},"fibre":{"amount":0,"goal":25}},"nutrients":{"magnesium":0,"zinc":null}},
          {"day":"2026-12-03","entries":0,"macros":{"calories":{"amount":null,"goal":2200},"protein":{"amount":null,"goal":100},"carbohydrate":{"amount":null,"goal":200},"fat":{"amount":null,"goal":70},"fibre":{"amount":null,"goal":25}},"nutrients":{"magnesium":null,"zinc":null}}],
         "nutrients":[{"key":"magnesium","goal":400,"amount":21,"percent":5,"partial":false,"estimated":false},{"key":"zinc","goal":10,"amount":null,"percent":null,"partial":true,"estimated":false}]}
        """
        return try JSONDecoder().decode(NativeCanonicalNutritionPeriod.self, from: Data(source.utf8))
    }

    @MainActor func testCanonicalHistoryKeepsDeclaredEnergyAndRecordedZeroSeparateFromMissing() throws {
        let snapshot = try NativeNutritionPeriodSnapshot(periods: [canonicalPeriod()])
        let first = day(2026, 12, 1), second = day(2026, 12, 2), third = day(2026, 12, 3)
        XCTAssertEqual(snapshot.value(.calories, day: first), 520)
        XCTAssertEqual(snapshot.value(.calories, day: second), 0)
        XCTAssertNil(snapshot.value(.calories, day: third))
        XCTAssertNil(snapshot.value(.fibre, day: first))
        XCTAssertEqual(snapshot.value(.fibre, day: second), 0)
        XCTAssertEqual(snapshot.value(.init(id: "magnesium"), day: first), 42)
        XCTAssertEqual(snapshot.goal(.init(id: "magnesium")), 400)
        let history = NativeHistoryDays.average(snapshot.macroDays, start: first, end: third, name: "Period")
        XCTAssertEqual(history.days, 2)
        XCTAssertEqual(history.calories, 260, accuracy: 0.001, "Use label energy, not 4/4/9, and count recorded zero")
        let data = NativeStatsData(health: NativeHealthStore(), entries: [], canonical: snapshot, useCanonical: true)
        XCTAssertEqual(data.summary(.calories, start: first, end: third).average, 260)
        XCTAssertEqual(data.summary(.calories, start: first, end: third).recorded, 2)
        XCTAssertEqual(data.goal(.calories), 2200)
    }

    @MainActor func testMissingCanonicalPeriodNeverSubstitutesLocalDiaryOrHealthKit() throws {
        let first = day(2026, 12, 1)
        let local = NativeNutritionEntry(id: UUID(), revision: 1, date: first, protein: 20, carbohydrate: 50, fat: 10, confirmed: true, labelCalories: 370, nutrientValues: ["magnesium": .init(amount: 42, estimateSource: nil)])
        let data = NativeStatsData(health: NativeHealthStore(), entries: [local], canonical: nil, useCanonical: true)
        XCTAssertNil(data.value(.calories, on: first))
        XCTAssertNil(data.value(.init(id: "magnesium"), on: first))
        XCTAssertNil(data.goal(.calories))
        XCTAssertThrowsError(try NativeNutritionPeriodSnapshot(periods: [canonicalPeriod(), canonicalPeriod()]))
    }
}
