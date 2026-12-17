import XCTest

final class Dashboard110UITests: XCTestCase {
    private func open(_ id: String, large: Bool = false) -> XCUIApplication {
        continueAfterFailure = false
        let app = XCUIApplication()
        app.launchArguments = ["--visual-test","--empty-home","--nutrition-ui-fixture","-AppleLanguages","(it)","-AppleLocale","it_IT"] + (large ? ["--large-text","--dark"] : [])
        app.launch()
        let button = app.buttons[id]
        let scroll = app.scrollViews["dashboard-scroll"]
        XCTAssertTrue(scroll.waitForExistence(timeout: 20))
        for _ in 0..<8 {
            if button.isHittable && button.frame.maxY <= app.mainTabBar.frame.minY { break }
            scroll.swipeUp(velocity: .slow)
        }
        XCTAssertTrue(button.isHittable)
        XCTAssertGreaterThanOrEqual(button.frame.height, 44)
        XCTAssertGreaterThanOrEqual(button.frame.width, 44)
        if !large {
            let nutrition = app.buttons["home-nutrition"], finance = app.buttons["home-finance"]
            XCTAssertTrue(nutrition.exists, "Missing nutrition button: " + app.buttons.allElementsBoundByIndex.map { $0.identifier }.joined(separator: ","))
            XCTAssertTrue(finance.exists, "Missing finance button")
            XCTAssertTrue(nutrition.frame.contains(app.buttons["quick-nutrition-open"].frame.midpoint110))
            XCTAssertTrue(finance.frame.contains(app.buttons["quick-expense-open"].frame.midpoint110))
            XCTAssertGreaterThanOrEqual(app.buttons["quick-weight-open"].frame.minY, finance.frame.maxY - 1)
        }
        button.tap()
        return app
    }
    func testFood() {
        let app = open("quick-nutrition-open")
        XCTAssertTrue(app.buttons["food-quick-manual"].firstMatch.waitForExistence(timeout: 15))
    }
    func testExpense() {
        let app = open("quick-expense-open")
        XCTAssertTrue(app.textFields["movement-amount"].waitForExistence(timeout: 15))
    }
    func testWeightLargeText() {
        let app = open("quick-weight-open", large: true)
        XCTAssertTrue(app.textFields["health-new-weight"].waitForExistence(timeout: 15))
    }
}

private extension CGRect {
    var midpoint110: CGPoint { CGPoint(x: midX, y: midY) }
}
