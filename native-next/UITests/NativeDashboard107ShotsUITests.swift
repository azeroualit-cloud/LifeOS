import XCTest

/// Screenshots of the Dashboard for review (never asserts): top of the screen and scrolled to the end.
final class NativeDashboard107ShotsUITests: XCTestCase {
    func testDashboard() {
        continueAfterFailure = true
        let app = XCUIApplication()
        app.launchArguments = ["--visual-test", "--busy-home", "--demo-diary", "--dark", "-AppleLanguages", "(it)", "-AppleLocale", "it_IT"]
        app.launch()
        _ = app.mainTabBar.buttons["Dashboard"].waitForExistence(timeout: 20)
        Thread.sleep(forTimeInterval: 2)
        let top = XCTAttachment(screenshot: app.screenshot())
        top.name = "01 Dashboard"; top.lifetime = .keepAlways; add(top)
        app.swipeUp(velocity: .slow)
        Thread.sleep(forTimeInterval: 1)
        let end = XCTAttachment(screenshot: app.screenshot())
        end.name = "02 Dashboard scorrendo"; end.lifetime = .keepAlways; add(end)
    }
}
