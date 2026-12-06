import XCTest

/// Review screenshots: calendario degli orari (griglia 3x2) e Agenda. Never asserts.
final class NativeTimesAgendaShotsUITests: XCTestCase {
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
    func testTimesAndAgenda() {
        continueAfterFailure = true
        let app = XCUIApplication()
        app.launchArguments = ["--visual-test", "--busy-home", "--demo-diary", "--dark", "-AppleLanguages", "(it)", "-AppleLocale", "it_IT"]
        app.launch()
        _ = app.mainTabBar.buttons["Dashboard"].waitForExistence(timeout: 20)
        if tap(app.buttons["home-next-time"]), tap(app.buttons["times-month-open"]) { shot("01 Calendario degli orari", app) }
        app.terminate(); app.launch()
        _ = app.mainTabBar.buttons["Dashboard"].waitForExistence(timeout: 20)
        app.openMainTab("Calendario")
        if tap(app.buttons["calendar-view-agenda"]) { shot("02 Agenda oggi", app) }
    }
}
