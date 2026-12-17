import XCTest

final class Dashboard110PreviewUITests: XCTestCase {
    private func capture(_ name: String, _ app: XCUIApplication) {
        Thread.sleep(forTimeInterval: 1.5)
        let image = XCTAttachment(screenshot: app.screenshot())
        image.name = name
        image.lifetime = .keepAlways
        add(image)
    }
    private func preview(_ theme: String) {
        let app = XCUIApplication()
        app.launchArguments = ["--visual-test","--busy-home","--expense-routing","--demo-diary", "--" + theme,"-AppleLanguages","(it)","-AppleLocale","it_IT"]
        app.launch()
        let scroll = app.scrollViews["dashboard-scroll"]
        XCTAssertTrue(scroll.waitForExistence(timeout: 30))
        capture(theme + "-home", app)
        let weight = app.buttons["quick-weight-open"]
        for _ in 0..<6 {
            if weight.isHittable && weight.frame.maxY <= app.mainTabBar.frame.minY { break }
            scroll.swipeUp(velocity: .slow)
        }
        capture(theme + "-actions", app)
        let targets = [("quick-nutrition-open","food"),("quick-expense-open","expense"),("quick-weight-open","weight")]
        for (id, name) in targets where theme == "light" && app.buttons[id].isHittable {
            app.buttons[id].tap()
            capture(theme + "-" + name, app)
            if app.sheets.firstMatch.exists { app.sheets.firstMatch.swipeDown() }
            else { app.swipeDown() }
        }
    }
    func testLightPreview() { preview("light") }
    func testDarkPreview() { preview("dark") }
}
