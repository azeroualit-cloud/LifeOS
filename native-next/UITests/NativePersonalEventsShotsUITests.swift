import XCTest

/// Screenshots of the personal events screens (review material, never asserts). The same file runs on the build 93 base and on the new
/// code: it taps whichever entry point exists (old «calendar-private» button or the new personal agenda row).
final class NativePersonalEventsShotsUITests: XCTestCase {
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
    private func personalRow(_ app: XCUIApplication) -> XCUIElement {
        app.buttons.matching(NSPredicate(format: "identifier BEGINSWITH %@", "calendar-timeline-personal:")).firstMatch
    }
    private func close(_ app: XCUIApplication) {
        for label in ["Annulla", "Chiudi", "Fine"] where app.buttons[label].exists && app.buttons[label].isHittable { app.buttons[label].tap(); return }
        app.swipeDown(velocity: .fast)
    }

    func testPersonalEvents() {
        let app = launch()
        app.openMainTab("Calendario")
        shot("01 Calendario mese", app)
        tap(app.buttons["calendar-view-agenda"])
        shot("02 Agenda del giorno", app)
        // Entry point: new personal row, or the old «Personali» button.
        if !tap(personalRow(app)) { tap(app.buttons["calendar-private"]) }
        shot("03 Foglio eventi personali", app)
        tap(app.buttons["private-unlock"])
        shot("04 Foglio dopo Face ID (rivelato)", app)
        // Edit the first entry (new code) / scroll to the form (old code).
        let entry = app.buttons.matching(NSPredicate(format: "identifier BEGINSWITH %@", "private-entry-")).firstMatch
        if tap(entry) { shot("05 Modifica evento", app) } else { app.swipeUp(velocity: .slow); shot("05 Modulo di aggiunta (vecchio)", app) }
        app.swipeUp(velocity: .slow)
        shot("06 Dettagli del modulo", app)
        close(app); close(app)
        // New code: the single «Aggiungi» menu and the types screen.
        if tap(app.buttons["calendar-add-event"]) {
            shot("07 Menu Aggiungi", app)
            if tap(app.buttons["Modifica tipi"]) {
                shot("08 Tipi di evento", app)
                let row = app.buttons.matching(NSPredicate(format: "identifier BEGINSWITH %@", "event-type-row-")).firstMatch
                if tap(row) { shot("09 Modifica tipo", app); app.swipeUp(velocity: .slow); shot("10 Campi del tipo", app) }
            }
        }
    }
}
