import XCTest

/// IPA 104 review material (never asserts): Calendario while painting, before and after a painted day
/// (the «Annulla» that used to open an empty row above Turni/Personali), and Salute one week back.
final class NativeIPA104ShotsUITests: XCTestCase {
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

    func testCalendarPainting() {
        let app = launch()
        app.openMainTab("Calendario")
        tap(app.buttons["toggle-shift-paint"])
        shot("01 Dipingi turni, appena aperto", app)
        let day = app.buttons.matching(NSPredicate(format: "identifier BEGINSWITH %@", "calendar-day-2")).element(boundBy: 10)
        tap(day)
        shot("02 Dopo un giorno dipinto (Annulla)", app)
        tap(app.buttons["paint-target-meetings"])
        shot("03 Personali", app)
    }

    func testNutritionWeekBack() {
        let app = launch()
        app.openMainTab("Salute")
        shot("04 Salute oggi", app)
        tap(app.buttons["Settimana precedente"])
        shot("05 Salute, una settimana indietro", app)
    }
}
