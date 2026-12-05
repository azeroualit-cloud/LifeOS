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
        // v2: «Aggiungi» has two choices; the personal one opens the form, from there the types and the people.
        if tap(app.buttons["calendar-add-event"]) {
            shot("07 Menu Aggiungi", app)
            if tap(app.buttons["calendar-add-personal"]) {
                shot("08 Nuovo evento personale", app)
                app.swipeUp(velocity: .slow); shot("09 Evento personale sotto", app)
                app.swipeDown(velocity: .fast)
                if tap(app.buttons["event-types-open"]) {
                    shot("10 Tipi di evento", app)
                    app.swipeUp(velocity: .slow); shot("11 Persone", app)
                    _ = tap(app.buttons["person-rename-0"]); shot("12 Persone rinomina", app)
                    _ = tap(app.buttons["person-merge-1"]); shot("13 Persone unisci", app)
                }
            }
        }
    }
}
