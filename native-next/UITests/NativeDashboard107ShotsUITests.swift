import XCTest

/// Screenshots of the Dashboard for review (never asserts): top of the screen and scrolled to the end.
final class NativeDashboard107ShotsUITests: XCTestCase {
    func testDashboard() {
        continueAfterFailure = true
        addUIInterruptionMonitor(withDescription: "Posizione") { alert in
            for name in ["Allow While Using App", "Consenti mentre usi l’app", "Don’t Allow"] where alert.buttons[name].exists { alert.buttons[name].tap(); return true }
            return false
        }
        let app = XCUIApplication()
        app.launchArguments = ["--visual-test", "--demo-diary", "--dark", "-AppleLanguages", "(it)", "-AppleLocale", "it_IT"]
        app.launch()
        _ = app.mainTabBar.buttons["Dashboard"].waitForExistence(timeout: 20)
        Thread.sleep(forTimeInterval: 2)
        let springboard = XCUIApplication(bundleIdentifier: "com.apple.springboard")
        for name in ["Allow While Using App", "Consenti mentre usi l’app", "Don’t Allow", "Non consentire"] {
            let button = springboard.alerts.buttons[name]
            if button.waitForExistence(timeout: 3) { button.tap(); break }
        }
        Thread.sleep(forTimeInterval: 1)
        let top = XCTAttachment(screenshot: app.screenshot())
        top.name = "01 Dashboard"; top.lifetime = .keepAlways; add(top)
        for _ in 0..<6 where !app.buttons["home-finance"].isHittable { app.swipeUp(velocity: .slow) }
        Thread.sleep(forTimeInterval: 1)
        let end = XCTAttachment(screenshot: app.screenshot())
        end.name = "02 Dashboard scorrendo"; end.lifetime = .keepAlways; add(end)
    }
}
