import XCTest

/// Review material for the Apple polish (never asserts): Dashboard, Salute, Finanza, Calendario,
/// Attività and the floating pill, in dark and light.
final class NativeApple109ShotsUITests: XCTestCase {
    private func shot(_ name: String, _ app: XCUIApplication) {
        Thread.sleep(forTimeInterval: 1.0)
        let image = XCTAttachment(screenshot: app.screenshot())
        image.name = name; image.lifetime = .keepAlways; add(image)
    }
    private func scrollUp(_ app: XCUIApplication) {
        let view = app.scrollViews.firstMatch.exists ? app.scrollViews.firstMatch : app.collectionViews.firstMatch
        if view.exists { view.swipeUp(velocity: .slow) } else { app.swipeUp(velocity: .slow) }
    }
    private func dismissLocation() {
        let springboard = XCUIApplication(bundleIdentifier: "com.apple.springboard")
        for name in ["Allow While Using App", "Consenti mentre usi l’app", "Don’t Allow", "Non consentire"] {
            let button = springboard.alerts.buttons[name]
            if button.waitForExistence(timeout: 3) { button.tap(); break }
        }
    }
    private func tour(_ theme: String, _ prefix: String) {
        continueAfterFailure = true
        let app = XCUIApplication()
        app.launchArguments = ["--visual-test", "--busy-home", "--expense-routing", "--demo-diary", theme, "-AppleLanguages", "(it)", "-AppleLocale", "it_IT"]
        app.launch()
        _ = app.mainTabBar.buttons["Dashboard"].waitForExistence(timeout: 20)
        dismissLocation()
        Thread.sleep(forTimeInterval: 2.5)
        shot(prefix + " 01 Dashboard", app)
        let pill = app.otherElements["floating-actions"].firstMatch
        if pill.waitForExistence(timeout: 3) {
            let image = XCTAttachment(screenshot: pill.screenshot())
            image.name = prefix + " 02 Pillola"; image.lifetime = .keepAlways; add(image)
        }
        scrollUp(app); shot(prefix + " 03 Dashboard sotto", app)
        app.mainTabBar.buttons["Salute"].tap()
        shot(prefix + " 04 Salute", app)
        scrollUp(app); shot(prefix + " 05 Salute sotto", app)
        if app.mainTabBar.buttons["Finanza"].exists { app.mainTabBar.buttons["Finanza"].tap() } else { app.openOtherDestination("Finanza") }
        shot(prefix + " 06 Finanza", app)
        scrollUp(app); shot(prefix + " 07 Finanza sotto", app)
        app.mainTabBar.buttons["Calendario"].tap()
        shot(prefix + " 08 Calendario", app)
        app.mainTabBar.buttons["Attività"].tap()
        shot(prefix + " 09 Attività", app)
    }
    func testDark() { tour("--dark", "S") }
    func testLight() { tour("--light", "C") }
}
