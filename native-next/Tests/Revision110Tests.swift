import XCTest
@testable import LifeOSProbe

final class Revision110Tests: XCTestCase {
    func testStampIsScopedAndSelective() throws {
        var stamp: Record = ["scope": .string("session"), "day": .string("2026-12-17"), "food": .int(1), "bloom": .int(2)]
        func key(_ origin: String = "one") -> String? {
            ReportRevision110.key(stamp, method: "getBloom", args: [], origin: origin)
        }
        let first = try XCTUnwrap(key())
        XCTAssertNotEqual(first, key("two"))
        stamp["food"] = .int(2)
        XCTAssertEqual(first, key())
        stamp["bloom"] = .int(3)
        XCTAssertNotEqual(first, key())
        stamp.removeValue(forKey: "scope")
        XCTAssertNil(key())
    }

    func testReportDistinguishesEmptyAndUnrequestedMonths() {
        let rows: [Record] = [["date": .string("2026-12-31")], ["date": .string("2027-01-01")], ["date": .string("2027-03-01")]]
        let split = ReportRevision110.monthly(rows, months: ["2026-12","2027-01","2027-02"])
        XCTAssertEqual(split["2026-12"], [rows[0]])
        XCTAssertEqual(split["2027-01"], [rows[1]])
        XCTAssertEqual(split["2027-02"], [])
        XCTAssertNil(split["2027-03"])
    }
}
