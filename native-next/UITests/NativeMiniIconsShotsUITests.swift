import XCTest

/// Screenshots of Calendario and Bloom Libreria (review material, never asserts). Same file runs on the build 93 base and on the new code.
final class NativeMiniIconsShotsUITests: XCTestCase {
    private func launch() -> XCUIApplication {
        continueAfterFailure = true
        let app = XCUIApplication()
        app.launchArguments = ["--visual-test", "--busy-home", "--demo-diary", "--dark", "-AppleLanguages", "(it)", "-AppleLocale", "it_IT"]
        app.launch()
        _ = app.mainTabBar.buttons["Dashboard"].waitForExistence(timeout: 20)
        return app
    }
    private func shot(_ name: String, _ app: XCUIApplication) {
        Thread.sleep(forTimeInterval: 1.0)
        let image = XCTAttachment(screenshot: app.screenshot())
        image.name = name; image.lifetime = .keepAlways; add(image)
    }
    @discardableResult private func tap(_ element: XCUIElement) -> Bool {
        let first = element.firstMatch
        guard first.waitForExistence(timeout: 8) else { return false }
        if first.isHittable { first.tap() } else { first.coordinate(withNormalizedOffset: CGVector(dx: 0.5, dy: 0.5)).tap() }
        return true
    }
    func testCalendarAndBloom() {
        let app = launch()
        app.openMainTab("Calendario")
        shot("01 Calendario mese", app)
        if tap(app.buttons["calendar-month-menu"]) { shot("02 Calendario menu mese", app); app.swipeDown(velocity: .fast) }
        if tap(app.buttons["toggle-shift-paint"]) { shot("03 Calendario pennello attivo", app); _ = tap(app.buttons["toggle-shift-paint"]) }
        app.openMainTab("Bloom")
        shot("04 Bloom Libreria", app)
        if tap(app.buttons["floating-layout"]) { shot("05 Bloom Libreria elenco", app) }
    }
}
