import XCTest
@testable import LifeOSProbe

final class NativeHabitDayTests: XCTestCase {
    private func at(_ day: String, _ h: Int, _ m: Int) -> Date {
        CivilDate.calendar.date(bySettingHour: h, minute: m, second: 0, of: CivilDate.date(day))!
    }

    func testGlobalBoundaryAcrossYearsAndDST() {
        for day in ["2027-01-01", "2027-03-28", "2027-10-31"] {
            let previous = CivilDate.adding(-1, to: day)
            for shift in [ShiftKind.morning, .afternoon, .rest, .holiday, .erase] {
                XCTAssertEqual(NativeHabitDay.day(at(day, 4, 59), previous: shift), previous)
                XCTAssertEqual(NativeHabitDay.day(at(day, 5, 0), previous: shift), day)
            }
            XCTAssertEqual(NativeHabitDay.day(at(day, 4, 59), previous: nil), previous)
            XCTAssertEqual(NativeHabitDay.day(at(day, 6, 59), previous: .night), previous)
            XCTAssertEqual(NativeHabitDay.day(at(day, 7, 0), previous: .night), day)
        }
    }

    func testConsecutiveNightsAndLateDelivery() throws {
        let shifts: [Record] = ["2026-12-31","2027-01-01"].map { ["kind": .string("night"),"day": .string($0)] }
        XCTAssertEqual(NativeHabitDay.day(at("2027-01-01", 6, 59), shifts: shifts), "2026-12-31")
        XCTAssertEqual(NativeHabitDay.day(at("2027-01-02", 6, 59), shifts: shifts), "2027-01-01")
        var life: Record = ["today": .string("2027-01-02"), "routines": .array([.object(["id": .int(1), "checked": .bool(false)])])]
        try LocalLifeMutation.apply("setRoutineCheck", ["id": .int(1), "checked": .bool(true), "day": .string("2027-01-01")], to: &life)
        XCTAssertTrue(NativeHabitDay.rows(life, day: "2027-01-01")[0].flag("checked"))
        XCTAssertFalse(NativeHabitDay.rows(life, day: "2027-01-02")[0].flag("checked"))
        XCTAssertEqual(life.text("today"), "2027-01-02")
    }

    func testEarlyReminderUsesPreviousCheck() {
        let night: Record = ["kind": .string("night"),"day": .string("2026-12-31")]
        let habit: Record = ["id": .int(7),"previousChecked": .bool(true),"checked": .bool(false)]
        let now = at("2027-01-01",5,15)
        XCTAssertTrue(NativeHabitReminders.plan(routines:[habit],reminders:[7:"06:30"],now:now,days:1,shifts:[night]).isEmpty)
        XCTAssertEqual(NativeHabitReminders.plan(routines:[habit],reminders:[7:"07:00"],now:now,days:1,shifts:[night]).count,1)
    }
}
