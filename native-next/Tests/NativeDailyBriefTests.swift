import XCTest
@testable import LifeOSProbe

final class NativeDailyBriefTests: XCTestCase {
    private func at(_ hour: Int, _ minute: Int, _ shift: ShiftKind?, previous: ShiftKind? = nil) -> DailyBrief? {
        let now = CivilDate.calendar.date(bySettingHour: hour, minute: minute, second: 0, of: CivilDate.date("2027-01-01"))!
        return DailyBrief.moment(now, shift: shift, previous: previous, morningEnd: 1260, afternoonEnd: 1350, restEnd: 1320, nightEnd: 375)
    }

    func testNightAndYearBoundary() {
        XCTAssertNil(at(23, 30, .night))
        XCTAssertNil(at(6, 14, .rest, previous: .night))
        XCTAssertEqual(at(6, 15, .rest, previous: .night)?.id, "2026-12-31-end")
        XCTAssertNil(at(7, 0, .rest, previous: .night))
        XCTAssertEqual(at(12, 0, .rest, previous: .night)?.id, "2027-01-01-start")
    }

    func testLateBedtimeAndDifferentShifts() {
        XCTAssertEqual(at(4, 59, nil)?.id, "2026-12-31-end")
        XCTAssertEqual(at(5, 0, .morning)?.id, "2027-01-01-start")
        XCTAssertEqual(at(21, 0, .morning)?.closing, true)
        XCTAssertEqual(at(22, 0, .afternoon)?.closing, false)
        XCTAssertEqual(at(22, 30, .afternoon)?.closing, true)
        XCTAssertEqual(at(22, 0, .holiday)?.closing, true)
        XCTAssertEqual(at(21, 59, .rest)?.closing, false)
    }
}
