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
        app.openOtherDestination("Calendario")
        if tap(app.buttons["primary-add"]) { shot("04 Calendario nuova attivita", app); close(app) }
        let f = DateFormatter(); f.dateFormat = "yyyy-MM-dd"; f.locale = Locale(identifier: "en_US_POSIX"); f.timeZone = TimeZone(identifier: "Europe/Rome")
        shot("05a Calendario mese", app)
        let dayID = "calendar-day-" + f.string(from: Date())
        let cell = app.descendants(matching: .any)[dayID]
        if cell.waitForExistence(timeout: 6) {
            cell.firstMatch.coordinate(withNormalizedOffset: CGVector(dx: 0.5, dy: 0.5)).tap()
            shot("05b Calendario giorno", app)
            if tap(app.buttons["calendar-add-event"]) { shot("05c Calendario menu aggiungi", app)
                if tap(app.buttons["Evento"]) || tap(app.menuItems["Evento"]) { shot("06 Calendario nuovo evento", app); close(app) } else { app.swipeDown() } }
        }
        app.mainTabBar.buttons["Attività"].tap()
        if tap(app.buttons["task-quick-add"]) { shot("07 Attivita nuova", app); close(app) }
        app.openOtherDestination("Finanza")
        if tap(app.buttons["primary-add"]) { shot("08 Finanza nuovo movimento", app); close(app) }
        if tap(app.buttons["finance-new-plan"]) { shot("09 Finanza piani", app)
            if tap(app.descendants(matching: .any)["plans-add"]) || tap(app.buttons["Nuovo piano"]) { shot("10 Finanza nuovo piano", app); close(app) } }
    }
}
