import XCTest
@testable import LifeOSProbe

/// WRAPPED-109: the numbers behind «Il tuo anno» and «La tua settimana» (same rules as the site, web/tests/wrapped109.mjs).
final class NativeWrappedTests: XCTestCase {
    private func health(_ day: String, _ type: String, _ sum: Double, _ count: Double = 1) -> Record {
        ["day": .string(day), "type": .string("HKQuantityTypeIdentifier" + type), "sum": .number(sum), "count": .number(count)]
    }

    func testBuildKeepsOnlyRealOutflowsAndPrefersTheDiary() {
        let tx: [Record] = [
            ["date": .string("2026-03-02"), "amount": .number(-400), "type": .string("Investimento")],
            ["date": .string("2026-03-02"), "amount": .number(-100), "type": .string("Altro")],
            ["date": .string("2026-03-02"), "amount": .number(-650), "type": .string("Spesa"), "category": .string("Affitto")],
            ["date": .string("2026-03-02"), "amount": .number(2100), "type": .string("Entrata"), "category": .string("Stipendio")],
            ["date": .string("2026-03-03"), "amount": .number(-300), "type": .string("Trasferimento")],
            ["date": .string("2026-03-03"), "amount": .number(-12.5), "type": .string("Spesa"), "category": .string("Bar")],
        ]
        let rows = [health("2026-03-02", "StepCount", 8000), health("2026-03-02", "BodyMass", 160, 2), health("2026-03-02", "DietaryEnergyConsumed", 2100),
                    ["day": .string("2026-03-03"), "type": .string("HKWorkoutTypeIdentifier"), "sum": .number(45), "count": .number(1)]]
        let input = NativeWrappedInput.build(from: "2026-03-01", to: "2026-03-07", health: rows, diary: [], transactions: tx,
                                             shifts: [["day": .string("2026-03-02"), "kind": .string("night")]],
                                             bloom: [["place": .string(#"{"latitude":45.46,"longitude":9.19,"kind":"Bar"}"#)], ["archived": .bool(true), "place": .string(#"{"latitude":1,"longitude":1}"#)]])
        XCTAssertEqual(input.days.count, 7)
        XCTAssertEqual(input.days["2026-03-02"]?.spend, 650)
        XCTAssertEqual(input.days["2026-03-03"]?.spend, 12.5)
        XCTAssertEqual(input.movements, 2)
        XCTAssertNil(input.categories["Stipendio"])
        XCTAssertEqual(input.days["2026-03-02"]?.weight, 80)
        XCTAssertEqual(input.days["2026-03-02"]?.kcal, 2100)
        XCTAssertEqual(input.days["2026-03-03"]?.workouts, 1)
        XCTAssertEqual(input.days["2026-03-02"]?.shift, "night")
        XCTAssertEqual(input.places.count, 1)
    }

    func testYearSkipsStoriesWithoutData() {
        var input = NativeWrappedInput()
        for day in NativeWrapped.days("2026-01-01", "2026-01-10") { var row = NativeWrappedDay(); row.spend = 10; input.days[day] = row }
        input.movements = 10
        XCTAssertEqual(NativeWrapped.year(2026, input).map(\.id), ["intro", "spend", "end"])
    }

    func testDemoYearHasEveryStory() {
        let slides = NativeWrapped.year(2026, NativeWrapped.demo(from: "2026-01-01", to: "2026-12-14"))
        XCTAssertEqual(slides.map(\.id), ["intro", "spend", "food", "weight", "train", "steps", "shifts", "places", "end"])
        XCTAssertEqual(slides[1].prefix, "€ ")
    }

    func testWeekIsTheMondayBeforeAndSameDataGivesSameArt() {
        XCTAssertEqual(NativeWrapped.lastMonday(today: "2026-12-14"), "2026-12-07")
        XCTAssertEqual(NativeWrapped.lastMonday(today: "2026-12-20"), "2026-12-07")
        let input = NativeWrapped.demo(from: "2026-11-09", to: "2026-12-13")
        let a = NativeWrapped.week("2026-12-07", input), b = NativeWrapped.week("2026-12-07", input)
        XCTAssertEqual(a.week.seed, b.week.seed)
        XCTAssertEqual(a.week.rows.count, 7)
        XCTAssertEqual(a.slides.first?.id, "cover")
        XCTAssertEqual(a.slides.last?.id, "end")
        XCTAssertNotEqual(a.week.seed, NativeWrapped.week("2026-11-30", input).week.seed)
    }

    func testYearBoundariesAndShiftWindows() {
        let months = NativeFinanceAnalysis93.months(from: "2026-12", to: "2027-11")
        XCTAssertEqual(NativeWrapped.shiftWindows(months), ["2027-01","2027-04","2027-07","2027-10"])
        XCTAssertEqual(NativeWrapped.shiftWindows(Array(months.prefix(4))), ["2027-01","2027-03"])
        XCTAssertEqual(NativeWrapped.shiftWindows([]), [])
        XCTAssertEqual(NativeWrapped.yearOnShow(today: "2027-02-01"), 2027)
        XCTAssertEqual(NativeWrapped.days("2028-02-28","2028-03-01").count, 3)
    }

    func testChangesUpdateBothSummariesAndArtwork() {
        var input = NativeWrappedInput()
        let monday = "2027-03-01"
        input.days[monday] = NativeWrappedDay(spend: 12.31, kcal: 1600)
        let first = NativeWrapped.week(monday, input)
        XCTAssertEqual(first.week.maxEnergy, 1600)
        input.days[monday]?.spend = 12.32
        let changed = NativeWrapped.week(monday, input)
        XCTAssertNotEqual(first.week.seed, changed.week.seed)
        XCTAssertEqual(changed.slides.first { $0.id == "spend" }?.value, 12.32)
        XCTAssertEqual(NativeWrapped.year(2027, input).first { $0.id == "spend" }?.value, 12.32)
    }

    func testYearOnShowAndSeason() {
        XCTAssertEqual(NativeWrapped.yearOnShow(today: "2026-12-01"), 2026)
        XCTAssertEqual(NativeWrapped.yearOnShow(today: "2027-01-20"), 2026)
        XCTAssertTrue(NativeWrapped.bannerSeason(today: "2027-01-31"))
        XCTAssertFalse(NativeWrapped.bannerSeason(today: "2027-02-01"))
        XCTAssertEqual(NativeWrapped.number(-4.8, 1), "−4,8")
        XCTAssertEqual(NativeWrapped.number(18420), "18.420")
    }
}
