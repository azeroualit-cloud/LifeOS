import XCTest
@testable import LifeOSProbe
final class NativeCategoryReportV2Tests:XCTestCase {
    func testCanonicalReportConsumesServerAveragesAndStableIds()throws {
        let source="""
        {"version":2,"revision":7,"months":[{"month":"2026-10"},{"month":"2026-11"},{"month":"2026-12"}],"summary":{"reference":"closed-observed-complete","requestedMonths":3,"observedMonths":2,"rows":[{"id":"fuel","name":"Carburante","totalCents":43500,"averageCents":21750,"observations":2,"normal":true},{"id":"other","name":"Altro","totalCents":3000,"averageCents":3000,"observations":1,"normal":true}],"normal":{"complete":true,"totalCents":46500,"averageCents":23250,"top":[{"id":"fuel","name":"Carburante","averageCents":21750}]}}}
        """
        let value=try JSONDecoder().decode(JSONValue.self,from:Data(source.utf8)),months=["2026-10","2026-11","2026-12"]
        let report=try NativeCategoryReportV2(value,expectedMonths:months,revision:7)
        XCTAssertEqual(report.rows.first?.text("id"),"fuel");XCTAssertEqual(report.rows.first?.amount("averageAmount"),217.5)
        XCTAssertEqual(report.rows.last?.amount("averageAmount"),30);XCTAssertEqual(report.rows.last?.integer("observations"),1)
        XCTAssertEqual(report.normal.amount("averageAmount"),232.5);XCTAssertEqual(report.observedMonths,2)
        XCTAssertThrowsError(try NativeCategoryReportV2(value,expectedMonths:months,revision:8))
        XCTAssertThrowsError(try NativeCategoryReportV2(value,expectedMonths:Array(months.reversed()),revision:7))
    }
}
