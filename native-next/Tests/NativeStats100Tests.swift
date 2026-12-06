import XCTest
@testable import LifeOSProbe

final class NativeStats100Tests: XCTestCase {
    private let today = "2026-12-05"
    private var types: NativeEventTypesDoc { NativeEventTypesDoc(NativeStats100.demoTypes) }
    private var corsa: NativeEventType { types.type("corsa") }

    func testPeriodPresets() {
        XCTAssertEqual(NativeStats100.period(preset: "30g", from: "", to: "", today: today, firstDay: nil), .init(from: "2026-11-06", to: today))
        XCTAssertEqual(NativeStats100.period(preset: "3m", from: "", to: "", today: today, firstDay: nil).from, "2026-10-01")
        XCTAssertEqual(NativeStats100.period(preset: "12m", from: "", to: "", today: today, firstDay: nil).from, "2026-01-01")
        XCTAssertEqual(NativeStats100.period(preset: "custom", from: "2026-11-01", to: "2026-11-10", today: today, firstDay: nil).count, 10)
        XCTAssertEqual(NativeStats100.period(preset: "custom", from: "2026-11-10", to: "2026-11-01", today: today, firstDay: nil).to, today, "date invertite: torna a 3 mesi")
        XCTAssertEqual(NativeStats100.period(preset: "all", from: "", to: "", today: today, firstDay: "2020-01-01").from, "2023-12-06", "al massimo 3 anni")
    }

    func testFutureTypeAppearsFromEntriesAlone() {
        let list = NativeStats100.types(doc: types, entries: [["id": .string("x"), "day": .string(today), "type": .string("tipo-futuro")]])
        XCTAssertEqual(list.last?.id, "tipo-futuro")
        XCTAssertTrue(list.last?.fields.isEmpty ?? false)
    }

    func testFieldNumbersAndRatingsIgnoreEmptyAndOutOfRange() {
        let f = NativeEventField(id: "r", name: "Voto", kind: "rating")
        let list: [Record] = [["values": .object(["r": .number(4)])], ["values": .object(["r": .number(9)])], ["values": .object([:])], ["values": .object(["r": .number(2)])]]
        XCTAssertEqual(NativeStats100.numbers(f, list), [4, 2])
    }

    func testMultiAndChoiceCounts() {
        let f = NativeEventField(id: "m", name: "Sens", kind: "multi", options: ["A", "B"])
        let list: [Record] = [["values": .object(["m": .array([.string("A"), .string("B")])])], ["values": .object(["m": .array([.string("A")])])]]
        XCTAssertEqual(NativeStats100.counts(f, list).map(\.label), ["A", "B"])
        XCTAssertEqual(NativeStats100.counts(f, list).map(\.count), [2, 1])
    }

    func testCompareByShiftMarksThinGroups() {
        let p = NativeStats100.Period(from: "2026-11-01", to: "2026-11-08")
        var data = NativeStats100.DayData()
        for (i, day) in p.days.enumerated() { data.shifts[day] = i < 6 ? "night" : "rest" }
        let list: [Record] = p.days.prefix(6).map { ["day": .string($0), "type": .string("corsa"), "values": .object(["f_fat": .number(4)])] }
        let fat = NativeStats100.metrics(corsa).first { $0.id == "f_fat" }!
        let rows = NativeStats100.compare(metric: fat, group: "turno", period: p, data: data, list: list)
        XCTAssertEqual(rows.map(\.key), ["night"])
        XCTAssertEqual(rows[0].text, "4")
        XCTAssertFalse(rows[0].dim)
        let count = NativeStats100.compare(metric: NativeStats100.metrics(corsa)[0], group: "turno", period: p, data: data, list: list)
        XCTAssertEqual(count.map(\.key), ["night", "rest"])
        XCTAssertTrue(count[1].dim, "2 giorni: barra spenta")
        XCTAssertTrue(NativeStats100.compare(metric: NativeStats100.metrics(corsa)[0], group: "pers", period: p, data: data, list: list).isEmpty)
    }

    func testBucketsAreWeeklyUpTo45DaysThenMonthly() {
        XCTAssertTrue(NativeStats100.buckets(.init(from: "2026-11-06", to: today)).weekly)
        let monthly = NativeStats100.buckets(.init(from: "2026-10-01", to: today))
        XCTAssertFalse(monthly.weekly)
        XCTAssertEqual(monthly.keys, ["2026-10", "2026-11", "2026-12"])
        XCTAssertEqual(NativeStats100.monday("2026-12-05"), "2026-11-30")
        XCTAssertEqual(NativeStats100.weekdayIndex("2026-12-06"), 6)
    }

    func testInsightsNeedEightEventsAndAClearDifference() {
        let p = NativeStats100.Period(from: "2026-10-01", to: "2026-12-05")
        let entries = NativeStats100.demoEntries(today: today)
        let data = NativeStats100.demoData(days: p.days)
        let lines = NativeStats100.insights(types: types.types, entries: entries, period: p, data: data)
        XCTAssertLessThanOrEqual(lines.count, 3)
        XCTAssertTrue(NativeStats100.insights(types: types.types, entries: [], period: p, data: data).isEmpty)
    }
}
