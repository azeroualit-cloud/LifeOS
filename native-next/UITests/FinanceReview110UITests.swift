import XCTest

final class FinanceReview110UITests: XCTestCase {
    func testOpenHistoryFromDashboard() {
        continueAfterFailure = false
        let app = XCUIApplication()
        app.launchArguments = ["--visual-test","--empty-home","--expense-routing","-AppleLanguages","(it)","-AppleLocale","it_IT"]
        app.launch()
        XCTAssertTrue(app.scrollViews["dashboard-scroll"].waitForExistence(timeout: 30))
        app.openOtherDestination("Finanza")
        let tools = app.buttons["finance-tools-110"]
        let scroll = app.scrollViews["finance-scroll"]
        XCTAssertTrue(scroll.waitForExistence(timeout: 20))
        if !tools.exists && app.buttons["finance-hide-amounts"].isHittable {
            app.buttons["finance-hide-amounts"].tap()
        }
        for _ in 0..<6 where !tools.isHittable { scroll.swipeUp(velocity: .slow) }
        XCTAssertTrue(tools.isHittable)
        tools.tap()
        let history = app.buttons["finance-history-110"]
        XCTAssertTrue(history.waitForExistence(timeout: 20))
        history.tap()
        XCTAssertTrue(app.switches["history-trash-110"].firstMatch.waitForExistence(timeout: 20))
    }
}
