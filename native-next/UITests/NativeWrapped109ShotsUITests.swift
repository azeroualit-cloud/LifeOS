import XCTest

/// WRAPPED-109 review material: «La tua settimana» and «Il tuo anno» from Statistiche (demo data, dark).
final class NativeWrapped109ShotsUITests: XCTestCase {
    private func shot(_ name: String, _ app: XCUIApplication, wait: TimeInterval = 2.6) {
        Thread.sleep(forTimeInterval: wait)
        let image = XCTAttachment(screenshot: app.screenshot())
        image.name = name; image.lifetime = .keepAlways; add(image)
    }
    @discardableResult private func tap(_ element: XCUIElement) -> Bool {
        let first = element.firstMatch
        guard first.waitForExistence(timeout: 10) else { return false }
        if first.isHittable { first.tap() } else { first.coordinate(withNormalizedOffset: CGVector(dx: 0.5, dy: 0.5)).tap() }
        return true
    }
    private func play(_ app: XCUIApplication, _ prefix: String, _ count: Int) {
        for i in 0..<count {
            shot(String(format: "%@ %02d", prefix, i + 1), app)
            app.coordinate(withNormalizedOffset: CGVector(dx: 0.85, dy: 0.5)).tap()
        }
    }

    func testPlaybackControls() {
        continueAfterFailure = false
        let app = XCUIApplication()
        app.launchArguments = ["--visual-test", "--busy-home", "--demo-diary", "--dark", "-AppleLanguages", "(it)", "-AppleLocale", "it_IT"]
        app.launch()
        _ = app.mainTabBar.buttons["Dashboard"].waitForExistence(timeout: 20)
        app.openMainTab("Calendario")
        XCTAssertTrue(tap(app.buttons["calendar-view-agenda"]))
        XCTAssertTrue(tap(app.buttons["calendar-add-event"]))
        XCTAssertTrue(tap(app.buttons["Statistiche"]))
        XCTAssertTrue(tap(app.buttons["wrapped-week-open"]))
        let previous = app.buttons["wrapped-prev"]
        XCTAssertTrue(previous.waitForExistence(timeout: 10))
        XCTAssertFalse(previous.isEnabled)
        XCTAssertTrue(tap(app.buttons["wrapped-pause"]))
        XCTAssertTrue(tap(app.buttons["wrapped-next"]))
        XCTAssertTrue(previous.isEnabled)
        XCTAssertTrue(tap(previous))
        XCTAssertFalse(previous.isEnabled)
        XCTAssertTrue(tap(app.buttons["wrapped-pause"]))
        XCTAssertTrue(tap(app.buttons["wrapped-close"]))
    }

    func testWrappedStories() {
        continueAfterFailure = true
        let app = XCUIApplication()
        app.launchArguments = ["--visual-test", "--busy-home", "--demo-diary", "--dark", "-AppleLanguages", "(it)", "-AppleLocale", "it_IT"]
        app.launch()
        _ = app.mainTabBar.buttons["Dashboard"].waitForExistence(timeout: 20)
        shot("00 Dashboard", app, wait: 1)
        app.openMainTab("Calendario")
        XCTAssertTrue(tap(app.buttons["calendar-view-agenda"]))
        guard tap(app.buttons["calendar-add-event"]), tap(app.buttons["Statistiche"]) else { shot("90 Statistiche non trovata", app); return }
        shot("01 Statistiche", app, wait: 1)
        if tap(app.buttons["wrapped-week-open"]) { play(app, "10 Settimana", 7); tap(app.buttons["wrapped-close"]) } else { shot("91 Settimana non trovata", app) }
        if tap(app.buttons["wrapped-year-open"]) { play(app, "20 Anno", 9); tap(app.buttons["wrapped-close"]) } else { shot("92 Anno non trovato", app) }
    }
}
