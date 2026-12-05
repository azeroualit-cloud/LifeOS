import XCTest
@testable import LifeOSProbe

final class NativeHabitRemindersTests: XCTestCase {
    private func habit(checked: Bool, mode: String = "daily", weekdays: [Int] = []) -> Record {
        ["id": .int(7), "title": .string("Vitamine"), "checked": .bool(checked),
         "schedule": .object(["mode": .string(mode), "intervalDays": .int(1), "weekdays": .array(weekdays.map(JSONValue.int)), "startDate": .string("")])]
    }
    private let now = CivilDate.calendar.date(bySettingHour: 10, minute: 0, second: 0, of: CivilDate.date("2026-12-05"))!

    func testPlansOnlyHabitsWithAReminderAtTheirTime() {
        let plan = NativeHabitReminders.plan(routines: [habit(checked: false)], reminders: [7: "20:30"], now: now, days: 3)
        XCTAssertEqual(plan.map(\.id), ["habit-7-2026-12-05", "habit-7-2026-12-06", "habit-7-2026-12-07"])
        XCTAssertEqual(CivilDate.calendar.component(.minute, from: plan[0].date), 30)
        XCTAssertTrue(NativeHabitReminders.plan(routines: [habit(checked: false)], reminders: [:], now: now).isEmpty)
    }
    func testTodayIsSkippedOnceTheHabitIsDone() {
        let plan = NativeHabitReminders.plan(routines: [habit(checked: true)], reminders: [7: "20:00"], now: now, days: 2)
        XCTAssertEqual(plan.map(\.id), ["habit-7-2026-12-06"])
    }
    func testPassedTimeAndOffDaysAreSkipped() {
        let late = CivilDate.calendar.date(bySettingHour: 21, minute: 0, second: 0, of: CivilDate.date("2026-12-05"))!
        XCTAssertEqual(NativeHabitReminders.plan(routines: [habit(checked: false)], reminders: [7: "20:00"], now: late, days: 1).count, 0)
        // 2026-12-05 is a Saturday (6): a Monday-only habit has nothing in the next 2 days.
        XCTAssertTrue(NativeHabitReminders.plan(routines: [habit(checked: false, mode: "weekdays", weekdays: [1])], reminders: [7: "20:00"], now: now, days: 2).isEmpty)
    }
    func testStorageRoundTrip() {
        let defaults = UserDefaults(suiteName: "habit-reminders-test")!; defaults.removePersistentDomain(forName: "habit-reminders-test")
        NativeHabitReminders.set(7, time: "08:15", defaults)
        XCTAssertEqual(NativeHabitReminders.time(for: 7, defaults), "08:15")
        NativeHabitReminders.set(7, time: nil, defaults)
        XCTAssertNil(NativeHabitReminders.time(for: 7, defaults))
    }
}
