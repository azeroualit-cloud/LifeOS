import XCTest

/// Screenshots of the popups (review material, never asserts). Same file runs on the base and on the Grafite sheets code.
final class NativeSheetsShotsUITests: XCTestCase {
    private func launch() -> XCUIApplication {
        continueAfterFailure = true
        let app = XCUIApplication()
        app.launchArguments = ["--visual-test", "--busy-home", "--demo-diary", "--dark", "-AppleLanguages", "(it)", "-AppleLocale", "it_IT"]
        app.launch()
        _ = app.mainTabBar.buttons["Dashboard"].waitForExistence(timeout: 20)
        return app
    }
    private func shot(_ name: String, _ app: XCUIApplication) {
        Thread.sleep(forTimeInterval: 1.2)
        let image = XCTAttachment(screenshot: app.screenshot())
        image.name = name; image.lifetime = .keepAlways; add(image)
    }
    @discardableResult private func tap(_ element: XCUIElement) -> Bool {
        let first = element.firstMatch
        guard first.waitForExistence(timeout: 6) else { return false }
        if first.isHittable { first.tap() } else { first.coordinate(withNormalizedOffset: CGVector(dx: 0.5, dy: 0.5)).tap() }
        return true
    }
    private func close(_ app: XCUIApplication) {
        for label in ["Annulla", "Chiudi", "Fine"] where app.buttons[label].exists && app.buttons[label].isHittable { app.buttons[label].tap(); Thread.sleep(forTimeInterval: 0.8); return }
        app.swipeDown(velocity: .fast); Thread.sleep(forTimeInterval: 0.8)
    }
    func testSheets() {
        let app = launch()
        if tap(app.buttons["home-next-time"]) { shot("01 Dashboard orari", app); close(app) }
        app.mainTabBar.buttons["Salute"].tap()
        if tap(app.buttons["quick-nutrition-open"]) || tap(app.buttons["health-add-nutrition"]) { shot("02 Salute aggiungi alimento", app); close(app) }
        if tap(app.buttons["health-add-weight"]) || tap(app.buttons["health-new-weight"]) { shot("03 Salute peso", app); close(app) }
        app.mainTabBar.buttons["Calendario"].tap()
        if tap(app.buttons["calendar-add-event"]) { shot("04 Calendario menu aggiungi", app)
            if tap(app.buttons["calendar-add-event-item"]) { shot("05 Calendario nuovo evento", app); close(app) } else { close(app) } }
        app.mainTabBar.buttons["Attività"].tap()
        if tap(app.buttons["task-quick-add"]) || tap(app.buttons["primary-add"]) { shot("06 Attività nuova", app); close(app) }
        app.mainTabBar.buttons["Finanza"].tap()
        if tap(app.buttons["finance-new-plan"]) || tap(app.buttons["primary-add"]) { shot("07 Finanza nuovo", app); close(app) }
    }
}
