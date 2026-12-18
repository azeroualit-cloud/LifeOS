import XCTest

/// IPA 105 review material (never asserts): Turni brush without hours, Personali with the types first (a type with
/// fields opens its popup, a type with nothing to fill does not), and the «Nuova abitudine» row in Abitudini.
final class NativeIPA105ShotsUITests: XCTestCase {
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

    func testCalendarBrushes() {
        let app = launch()
        app.openMainTab("Calendario")
        tap(app.buttons["toggle-shift-paint"])
        shot("01 Turni", app)
        tap(app.buttons["paint-target-meetings"])
        shot("02 Personali, appena aperto", app)
        if tap(app.buttons["paint-type-incontro"]) {
            shot("03 Personali, tipo con campi: popup", app)
            if app.buttons["brush-person-Persona A"].waitForExistence(timeout: 4) { app.buttons["brush-person-Persona A"].tap() }
            tap(app.buttons["brush-preset-done"])
            shot("04 Personali, dopo Fatto", app)
        }
        if tap(app.buttons["paint-type-cena"]) { shot("05 Personali, tipo senza campi: niente popup", app) }
    }

    func testHabits() {
        let app = launch()
        app.openMainTab("Attività")
        tap(app.segmentedControls["activity-view"].buttons["Abitudini"])
        shot("06 Abitudini", app)
    }

    func testFoodImport() {
        let app = XCUIApplication()
        continueAfterFailure = true
        app.launchArguments = ["--visual-test", "--empty-home", "--dark", "--nutrition-ui-fixture", "-AppleLanguages", "(it)", "-AppleLocale", "it_IT"]
        app.launch()
        let open = app.buttons["quick-nutrition-open"], dashboard = app.scrollViews["dashboard-scroll"]
        _ = open.waitForExistence(timeout: 20)
        for _ in 0..<8 where !open.isHittable { dashboard.swipeUp(velocity: .slow) }
        tap(open)
        if tap(app.buttons["food-quick-create"]) {
            shot("07 Nuovo alimento", app)
            if tap(app.buttons["personal-food-import"]) { shot("08 Importa con l'AI", app) }
        }
    }
}
