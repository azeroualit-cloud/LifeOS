import XCTest

final class NativeRevision74UITests: XCTestCase {
    private func launch() -> XCUIApplication {
        continueAfterFailure = false
        let app = XCUIApplication()
        app.launchArguments = ["--visual-test", "--dark", "--compact-calendar", "--active-shift", "-AppleLanguages", "(it)", "-AppleLocale", "it_IT"]
        app.launch()
        XCTAssertTrue(app.mainTabBar.buttons["Dashboard"].waitForExistence(timeout: 30))
        return app
    }
    private func capture(_ name: String) {
        let attachment = XCTAttachment(screenshot: XCUIScreen.main.screenshot()); attachment.name = name; attachment.lifetime = .keepAlways; add(attachment)
    }
    func testFourTabsAndNutritionCalculation() {
        let app = launch()
        for name in ["Dashboard", "Attività", "Calendario", "Salute", "Bloom"] { XCTAssertTrue(app.mainTabBar.buttons[name].exists) }
        XCTAssertFalse(app.mainTabBar.buttons["Finanza"].exists)
        XCTAssertFalse(app.mainTabBar.buttons["Altro"].exists); XCTAssertFalse(app.mainTabBar.buttons["More"].exists)
        app.mainTabBar.buttons["Salute"].tap()
        let add = app.buttons["health-add-nutrition"]
        XCTAssertTrue(add.waitForExistence(timeout: 10))
        for _ in 0..<6 where !add.isHittable { app.scrollViews["health-detail-scroll"].swipeUp() }
        XCTAssertTrue(add.isHittable); add.tap()
        let manualEntry = app.buttons["food-quick-manual"].firstMatch; XCTAssertTrue(manualEntry.waitForExistence(timeout: 10)); manualEntry.tap() // FOOD-QUICK-ADD-2026-11-23
        XCTAssertTrue(app.staticTexts["Aggiungi nutrienti"].waitForExistence(timeout: 10))
        XCTAssertFalse(app.buttons["quick-nutrition-save"].isEnabled)
        let scroll = app.scrollViews["quick-nutrition-scroll"]
        for (label, value) in [("Proteine", "10"), ("Carboidrati", "20"), ("Grassi", "5"), ("Fibre", "1")] {
            let field = app.textFields["quick-nutrition-" + label]
            XCTAssertTrue(field.waitForExistence(timeout: 10))
            for _ in 0..<5 where !field.isHittable { scroll.swipeUp() }
            XCTAssertTrue(field.isHittable); field.tap(); field.typeText(value)
        }
        app.staticTexts["Aggiungi nutrienti"].tap()
        let total = app.staticTexts["quick-nutrition-calories"]
        XCTAssertTrue(app.buttons["quick-nutrition-save"].isEnabled)
        capture("74-nutrition-calculation")
        if !total.exists { print("NUTRITION_ACCESSIBILITY " + app.debugDescription) }
        XCTAssertTrue(total.waitForExistence(timeout: 10))
        XCTAssertEqual(total.label, "167 kcal")
        capture("74-nutrition-calculation")
    }
    /// NUTRITION-STATS-103 (Nas 7/12): the detail chart swipes between periods like Apple Health.
    func testHealthChartsAllowVerticalScrollAndNativeSelection() {
        let app = launch()
        app.mainTabBar.buttons["Salute"].tap()
        XCTAssertTrue(app.buttons["health-open-stats"].waitForExistence(timeout: 10)) // REVIEW-95: no navigation bar on the Salute root
        app.openWeightDetail()
        let chart = app.descendants(matching: .any).matching(identifier: "health-weight-chart").firstMatch
        XCTAssertTrue(chart.waitForExistence(timeout: 10)); XCTAssertTrue(chart.isHittable)
        XCTAssertLessThanOrEqual(chart.frame.maxY, app.mainTabBar.frame.minY)
        let range = app.staticTexts["stats-detail-range"]
        XCTAssertTrue(range.waitForExistence(timeout: 10))
        let current = range.label
        capture("75-health-chart-current-week")
        chart.swipeRight()
        expectation(for: NSPredicate(format: "label != %@", current), evaluatedWith: range)
        waitForExpectations(timeout: 5)
        capture("74-health-chart-previous-week")
        chart.swipeLeft()
        expectation(for: NSPredicate(format: "label == %@", current), evaluatedWith: range)
        waitForExpectations(timeout: 5)
        chart.swipeLeft() // never past the current period
        XCTAssertEqual(range.label, current)
    }
    func testMoreDestinationsAndBloomNotePersistsAcrossNavigation() {
        let app = launch(); app.openMainTab("Bloom")
        capture("74-bloom-entry")
        let add = app.buttons["Nuova nota"]
        let ready = add.waitForExistence(timeout: 10)
        if !ready { print("BLOOM_ENTRY_DIAGNOSTIC " + app.debugDescription) }
        XCTAssertTrue(ready); add.tap()
        let name = "Nota test " + UUID().uuidString.prefix(8)
        let title = app.textFields["bloom-note-title"]
        XCTAssertTrue(title.waitForExistence(timeout: 10)); title.tap(); title.typeText(String(name))
        app.buttons["Salva"].tap()
        let note = app.buttons.matching(NSPredicate(format: "identifier BEGINSWITH %@ AND label == %@", "bloom-note-", String(name))).firstMatch
        let saved = note.waitForExistence(timeout: 10)
        capture("74-bloom-library")
        if !saved { print("BLOOM_SAVE_DIAGNOSTIC " + app.debugDescription) }
        XCTAssertFalse(title.exists, "Successful save must close the editor")
        XCTAssertTrue(saved, "Saved note must be present in the library")
        app.buttons["Nuova nota"].tap()
        let secondName = "Seconda nota " + UUID().uuidString.prefix(8)
        XCTAssertTrue(title.waitForExistence(timeout: 10)); title.tap(); title.typeText(String(secondName))
        app.buttons["Salva"].tap()
        let second = app.buttons.matching(NSPredicate(format: "identifier BEGINSWITH %@ AND label == %@", "bloom-note-", String(secondName))).firstMatch
        XCTAssertTrue(second.waitForExistence(timeout: 10)); XCTAssertTrue(note.exists)
        XCTAssertFalse(app.buttons["bloom-section-rediscovery"].exists)
        for name in ["library"] {
            let section = app.buttons["bloom-section-" + name]
            XCTAssertTrue(section.waitForExistence(timeout: 10)); section.tap()
            // ICONS-100: one section, shown as a title: nothing to select.
        }
        XCTAssertTrue(note.waitForExistence(timeout: 10)); XCTAssertTrue(second.exists)
        capture("74-bloom-library")
        app.mainTabBar.buttons["Dashboard"].tap(); app.openMainTab("Bloom")
        XCTAssertTrue(note.waitForExistence(timeout: 10))
        app.openOtherDestination("Calendario")
        let formatter = DateFormatter(); formatter.timeZone = TimeZone(identifier: "Europe/Rome"); formatter.dateFormat = "yyyy-MM-dd"
        let today = formatter.string(from: Date()), surface = app.scrollViews["calendar-scroll"]
        let cell = app.buttons["calendar-day-" + today]
        XCTAssertTrue(surface.waitForExistence(timeout: 10))
        for _ in 0..<12 { if cell.isHittable { break }; surface.swipeUp(velocity: .slow) }
        XCTAssertTrue(cell.isHittable); cell.tap(); app.openCalendarAgenda()
        XCTAssertTrue(app.scrollViews["calendar-day-pane"].waitForExistence(timeout: 10))
        XCTAssertTrue(app.staticTexts["calendar-day-heading"].exists)
        XCTAssertFalse(surface.isHittable)
        capture("74-calendar-dedicated-day")
        app.buttons["calendar-back-month"].tap()
        XCTAssertTrue(surface.waitForExistence(timeout: 10))
    }
}
