import XCTest

/// STATS-HEALTH-108 review material (never asserts): Statistiche with Passi and Allenamenti.
final class NativeStats108ShotsUITests: XCTestCase {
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

    func testStatsHealth() {
        continueAfterFailure = true
        let app = XCUIApplication()
        app.launchArguments = ["--visual-test", "--busy-home", "--demo-diary", "--dark", "-AppleLanguages", "(it)", "-AppleLocale", "it_IT"]
        app.launch()
        _ = app.mainTabBar.buttons["Dashboard"].waitForExistence(timeout: 20)
        app.openMainTab("Calendario")
        _ = app.buttons["calendar-add-event"].waitForExistence(timeout: 10)
        _ = tap(app.buttons["calendar-add-event"])
        Thread.sleep(forTimeInterval: 1.0)
        let entry = [app.buttons["calendar-stats"], app.menuItems["Statistiche"], app.buttons["Statistiche"], app.staticTexts["Statistiche"]].first { $0.waitForExistence(timeout: 3) }
        guard let entry, tap(entry) else { shot("00 Entrata non trovata (menu aperto?)", app); return }
        shot("01 Panoramica", app)
        app.swipeUp(velocity: .slow)
        shot("02 Panoramica in basso", app)
        app.swipeDown(velocity: .fast)
        for (id, name) in [("__steps", "Passi"), ("__train", "Allenamenti")] {
            if tap(app.buttons["stats-tile-" + id]) {
                shot("10 Dettaglio " + name, app)
                app.swipeUp(velocity: .slow); shot("11 " + name + " in basso", app)
                tap(app.buttons["stats-back"])
            } else { shot("90 Tessera " + name + " non trovata", app) }
        }
    }
}
