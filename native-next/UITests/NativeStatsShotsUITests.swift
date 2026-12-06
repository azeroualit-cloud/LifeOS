import XCTest

/// Screenshots of Statistiche (review material, never asserts). The same file runs on the base (old screen) and on the new code.
final class NativeStatsShotsUITests: XCTestCase {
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

    func testStats() {
        continueAfterFailure = true
        let app = XCUIApplication()
        app.launchArguments = ["--visual-test", "--busy-home", "--demo-diary", "--dark", "-AppleLanguages", "(it)", "-AppleLocale", "it_IT"]
        app.launch()
        _ = app.mainTabBar.buttons["Dashboard"].waitForExistence(timeout: 20)
        app.openMainTab("Calendario")
        guard tap(app.buttons["calendar-add-event"]), tap(app.buttons["Statistiche"]) else { shot("00 Entrata non trovata", app); return }
        shot("01 Statistiche panoramica", app)
        app.swipeUp(velocity: .slow)
        shot("02 Panoramica in basso", app)
        app.swipeDown(velocity: .fast)
        // New screen only: private types, a type detail, compare, custom dates.
        if tap(app.buttons["stats-private-unlock"]) { shot("03 Tipi privati mostrati", app) }
        if tap(app.buttons["stats-tile-corsa"]) {
            shot("04 Dettaglio Corsa", app)
            app.swipeUp(velocity: .slow); shot("05 Schede dei campi", app)
            app.swipeUp(velocity: .slow); shot("06 Campi, ancora", app)
            app.swipeUp(velocity: .slow); shot("07 Confronto e ultime", app)
            app.swipeUp(velocity: .slow); shot("08 In fondo", app)
            tap(app.buttons["stats-back"])
        }
        if tap(app.buttons["stats-range-custom"]) { shot("09 Periodo con due date", app) }
    }
}
