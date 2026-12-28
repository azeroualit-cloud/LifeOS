import XCTest
@testable import LifeOSProbe

final class NativeFlexibleHabitTests: XCTestCase {
    let day = "2026-12-28"
    func testActiveDayAndExactCommand() throws {
        let habit = NativeFlexibleDay.Habit(id: UUID().uuidString.lowercased(), name: "Test", firstDueDay: day,
            nextDueDay: "2027-01-04", token: String(repeating: "a", count: 64), intervalDays: 7, daysUntil: 7,
            lastCompletedDay: day, daysSince: 0, completedToday: true)
        let model = NativeFlexibleDay(day: day, activeDay: day, clientScope: "test", habits: [habit])
        XCTAssertNil(model.command(.complete, habit: habit))
        XCTAssertNil(model.command(.update, habit: habit, name: "Test", first: "2027-01-01"))
        let undo = try XCTUnwrap(model.command(.undo, habit: habit))
        XCTAssertEqual(Set(undo.keys), ["requestId", "day", "id", "type", "expectedToken"])
        XCTAssertEqual(undo.text("expectedToken"), habit.token)
        let past = NativeFlexibleDay(day: day, activeDay: "2026-12-29", clientScope: "test", habits: [habit])
        XCTAssertNil(past.command(.archive, habit: habit))
    }
    func testNewHabitUsesLowercaseUUIDAndValidInterval() throws {
        let model = NativeFlexibleDay(day: day, activeDay: day, clientScope: "test", habits: [])
        for invalid in [0,366] {
            XCTAssertNil(model.command(.create, habit: nil, name: "Test", interval: invalid, first: day))
        }
        let create = try XCTUnwrap(model.command(.create, habit: nil, name: "  Test ", interval: 365, first: day))
        XCTAssertEqual(create.text("name"), "Test")
        XCTAssertEqual(create.text("id"), create.text("id").lowercased())
        XCTAssertNil(create["expectedToken"])
    }
}
