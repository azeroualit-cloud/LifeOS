import XCTest
import UIKit

final class NativeRevision71UITests: XCTestCase {
    private func launch(_ arguments: [String] = []) -> XCUIApplication {
        continueAfterFailure = false
        let app = XCUIApplication()
        app.launchArguments = ["--visual-test", "--dark", "-AppleLanguages", "(it)", "-AppleLocale", "it_IT"] + arguments
        app.launch()
        XCTAssertTrue(app.mainTabBar.buttons["Dashboard"].waitForExistence(timeout: 30))
        return app
    }
    private func capture(_ name: String) {
        let attachment = XCTAttachment(screenshot: XCUIScreen.main.screenshot())
        attachment.name = name; attachment.lifetime = .keepAlways; add(attachment)
    }
    private func exists(_ element: XCUIElement, app: XCUIApplication) -> Bool {
        let found = element.waitForExistence(timeout: 10)
        if !found { print("CALENDAR_DAY_DIAGNOSTIC " + app.debugDescription); capture("71-calendar-day-entry-failure") }
        return found
    }
    private func day(_ offset: Int = 0) -> String {
        var calendar = Calendar(identifier: .gregorian); calendar.timeZone = TimeZone(identifier: "Europe/Rome")!
        let formatter = DateFormatter(); formatter.calendar = calendar; formatter.timeZone = calendar.timeZone; formatter.dateFormat = "yyyy-MM-dd"
        return formatter.string(from: calendar.date(byAdding: .day, value: offset, to: Date())!)
    }
    private func reveal(_ element: XCUIElement, in surface: XCUIElement, app: XCUIApplication) {
        for _ in 0..<24 {
            let top = max(surface.frame.minY, app.navigationBars.firstMatch.exists ? app.navigationBars.firstMatch.frame.maxY : surface.frame.minY)
            let bottom = min(surface.frame.maxY, app.mainTabBar.exists ? app.mainTabBar.frame.minY : app.frame.maxY)
            if element.exists && element.isHittable && element.frame.minY >= top && element.frame.maxY <= bottom { return }
            let above = element.exists && element.frame.minY < top
            let start = surface.coordinate(withNormalizedOffset: CGVector(dx: 0.5, dy: 0.5))
            start.press(forDuration: 0.05, thenDragTo: start.withOffset(CGVector(dx: 0, dy: above ? 90 : -90)), withVelocity: .slow, thenHoldForDuration: 0.2)
        }
        XCTAssertTrue(element.isHittable, "Control must remain reachable: \(element.identifier)")
    }
    private func revealBrush(_ kind: String, app: XCUIApplication) -> XCUIElement {
        let option = app.buttons["shift-brush-" + kind]
        let palette = app.scrollViews["shift-brush-scroll"]
        XCTAssertTrue(palette.waitForExistence(timeout: 10))
        for _ in 0..<16 {
            if option.exists && option.isHittable && option.frame.minX >= palette.frame.minX - 1 && option.frame.maxX <= palette.frame.maxX + 1 { return option }
            let towardStart = option.exists && option.frame.minX < palette.frame.minX
            let start = palette.coordinate(withNormalizedOffset: CGVector(dx: 0.5, dy: 0.5))
            start.press(forDuration: 0.05, thenDragTo: start.withOffset(CGVector(dx: towardStart ? 90 : -90, dy: 0)), withVelocity: .slow, thenHoldForDuration: 0.1)
        }
        XCTAssertTrue(option.isHittable, "Shift option must remain reachable: " + kind)
        return option
    }
    func testMonthUsesScreenAndTapOpensDayThenReturns() {
        let app = launch()
        app.openOtherDestination("Calendario")
        let months = app.scrollViews["calendar-scroll"]
        XCTAssertTrue(months.waitForExistence(timeout: 10))
        XCTAssertGreaterThan(months.frame.height, app.frame.height * 0.55)
        XCTAssertFalse(app.scrollViews["calendar-day-pane"].exists)
        XCTAssertFalse(app.buttons["Esporta turni su Apple (facoltativo)"].exists)
        let today = app.buttons["calendar-day-" + day()]
        reveal(today, in: months, app: app); today.tap(); app.openCalendarAgenda()
        XCTAssertTrue(exists(app.scrollViews["calendar-day-pane"], app: app))
        XCTAssertTrue(app.staticTexts["calendar-day-heading"].exists)
        XCTAssertFalse(months.isHittable)
        capture("71-calendar-day-timeline")
        app.buttons["calendar-back-month"].tap()
        XCTAssertTrue(months.waitForExistence(timeout: 10))
        let paint = app.buttons["toggle-shift-paint"]
        expectation(for: NSPredicate { element, _ in (element as? XCUIElement)?.isHittable == true }, evaluatedWith: paint)
        waitForExpectations(timeout: 10)
        XCTAssertFalse(app.navigationBars["Calendario"].exists)
        capture("71-calendar-full-month")
    }
    func testDashboardExplicitDayAndCalendarEntryResumeDefaults() {
        let app = launch()
        app.buttons["dashboard-day-" + day(1)].tap()
        let dayHeading = app.staticTexts["calendar-day-heading"]
        XCTAssertTrue(exists(dayHeading, app: app))
        let explicitLabel = dayHeading.label
        app.buttons["calendar-next-day"].tap()
        XCTAssertNotEqual(dayHeading.label, explicitLabel)
        app.buttons["calendar-previous-day"].tap()
        XCTAssertEqual(dayHeading.label, explicitLabel)
        app.buttons["calendar-back-month"].tap()
        let monthScroll = app.scrollViews["calendar-scroll"]
        XCTAssertTrue(monthScroll.waitForExistence(timeout: 10))
        let explicit = app.buttons["calendar-day-" + day(1)]
        XCTAssertTrue(explicit.isHittable)
        XCTAssertTrue(explicit.isSelected)
        app.openOtherDestination("Finanza"); app.openOtherDestination("Calendario")
        XCTAssertTrue(app.scrollViews["calendar-scroll"].waitForExistence(timeout: 10))
        let today = app.buttons["calendar-day-" + day()]
        reveal(today, in: app.scrollViews["calendar-scroll"], app: app); XCTAssertTrue(today.isSelected)
        app.buttons["calendar-month-menu"].tap(); app.buttons["Mese successivo"].tap()
        let heading = app.staticTexts.matching(NSPredicate(format: "identifier BEGINSWITH %@", "calendar-month-heading-")).firstMatch
        let browsedMonth = heading.label
        XCUIDevice.shared.press(.home); app.activate()
        // CALENDAR-TAP-SELECT-97: coming back to the app returns the calendar to today.
        XCTAssertTrue(today.waitForExistence(timeout: 10)); XCTAssertTrue(today.isSelected)
        _ = browsedMonth
    }
    func testAllDayEventsUseCompactChipsWithinTheDayScroll() {
        let app = launch(["--activity-agenda"])
        app.openOtherDestination("Calendario")
        let today = app.buttons["calendar-day-" + day()]
        reveal(today, in: app.scrollViews["calendar-scroll"], app: app); today.tap(); app.openCalendarAgenda()
        // Build 95 day list: an all-day event is a row with «Giornata» as its time (no separate strip).
        XCTAssertFalse(app.scrollViews["calendar-all-day-strip"].exists)
        let event = app.buttons.matching(NSPredicate(format: "identifier BEGINSWITH %@ AND label CONTAINS %@", "calendar-timeline-event:", "Evento oggi")).firstMatch
        XCTAssertTrue(exists(event, app: app))
        XCTAssertTrue(event.label.contains("Giornata"), "All-day events show «Giornata» in place of the time")
        XCTAssertTrue(event.isHittable)
        event.tap(); XCTAssertTrue(app.navigationBars["Modifica attività"].waitForExistence(timeout: 10))
    }
    func testTaskAndEventOpenTheSameBottomEditorWithoutInlineChips() {
        let app = launch(["--activity-agenda"])
        // TASKS-LISTS-98: events live in the Calendar day list, tasks in the Attività lists.
        app.openOtherDestination("Calendario")
        let today = app.buttons["calendar-day-" + day()]
        reveal(today, in: app.scrollViews["calendar-scroll"], app: app); today.tap(); app.openCalendarAgenda()
        let event = app.buttons.matching(NSPredicate(format: "identifier BEGINSWITH %@ AND label CONTAINS %@", "calendar-timeline-event:", "Evento oggi")).firstMatch
        XCTAssertTrue(exists(event, app: app)); event.tap()
        XCTAssertTrue(app.navigationBars["Modifica attività"].waitForExistence(timeout: 10))
        XCTAssertTrue(app.textFields["activity-title"].exists)
        XCTAssertTrue(app.buttons["activity-date-Inizio"].exists)
        XCTAssertFalse(app.buttons["inline-event-time"].exists)
        capture("71-event-editor-bottom-sheet")
        app.buttons["Annulla"].tap()
        app.openMainTab("Attività")
        let task = app.buttons["task-open-101"]
        reveal(task, in: app.collectionViews.firstMatch, app: app); task.tap()
        XCTAssertTrue(app.navigationBars["Modifica attività"].waitForExistence(timeout: 10))
        XCTAssertEqual(app.textFields["activity-title"].value as? String, "Da fare libera")
        XCTAssertFalse(app.buttons["inline-task-delete"].exists)
        let waiting = app.buttons["Metti in attesa"]
        reveal(waiting, in: app.collectionViews.firstMatch, app: app); XCTAssertTrue(waiting.isHittable)
        XCTAssertGreaterThanOrEqual(waiting.frame.height.rounded(), 44)
        capture("71-task-editor-actions")
    }
    func testDatesEnableInOneTapClearAndKeepTimeBeforeCategory() {
        let app = launch()
        app.openMainTab("Attività"); app.buttons["primary-add"].tap()
        let start = app.buttons["activity-date-Inizio"], due = app.buttons["activity-date-Scadenza"]
        XCTAssertTrue(start.waitForExistence(timeout: 10))
        XCTAssertEqual(start.frame.midY, due.frame.midY, accuracy: 2)
        XCTAssertFalse(app.buttons["Rimuovi inizio"].exists); XCTAssertFalse(app.buttons["Rimuovi scadenza"].exists)
        start.tap()
        XCTAssertTrue(app.buttons["Fine"].waitForExistence(timeout: 10)); app.buttons["Fine"].tap()
        XCTAssertTrue(app.buttons["Rimuovi inizio"].exists)
        due.tap(); app.buttons["Fine"].tap()
        let startTime = app.buttons["Ora iniziale"], endTime = app.buttons["Ora finale"]
        XCTAssertTrue(startTime.exists); XCTAssertTrue(endTime.exists)
        XCTAssertLessThan(startTime.frame.minY, app.textFields["Luogo"].frame.minY)
        XCTAssertLessThan(endTime.frame.minY, app.textFields["Luogo"].frame.minY)
        endTime.tap()
        XCTAssertTrue(app.datePickers.firstMatch.exists)
        XCTAssertTrue(app.buttons["Rimuovi ora iniziale"].exists)
        XCTAssertTrue(app.buttons["Rimuovi ora finale"].exists)
        app.buttons["Rimuovi ora iniziale"].tap()
        XCTAssertFalse(app.buttons["Rimuovi ora finale"].exists)
        app.buttons["Rimuovi inizio"].tap(); app.buttons["Rimuovi scadenza"].tap()
        XCTAssertFalse(app.buttons["Rimuovi inizio"].exists); XCTAssertFalse(app.buttons["Rimuovi scadenza"].exists)
        capture("71-editor-inline-date-time")
    }
    func testSheetSavesTitleAndDescriptionAcrossReopen() {
        let app = launch()
        app.openMainTab("Attività"); app.buttons["task-open-1"].tap()
        let title = app.textFields["activity-title"]
        XCTAssertTrue(title.waitForExistence(timeout: 10)); title.tap(); title.typeText(" prova")
        let edited = title.value as? String
        app.buttons["Salva"].tap()
        XCTAssertTrue(app.navigationBars["Modifica attività"].waitForNonExistence(timeout: 10))
        app.mainTabBar.buttons["Dashboard"].tap(); app.openMainTab("Attività")
        app.buttons["task-open-1"].tap()
        XCTAssertTrue(title.waitForExistence(timeout: 10)); XCTAssertEqual(title.value as? String, edited)
        app.buttons["Annulla"].tap()
    }
    func testPaintingHasGlassPaletteAndRapidEditsPreserveLastIntentAndUndo() {
        let app = launch()
        app.openOtherDestination("Calendario"); app.buttons["toggle-shift-paint"].tap()
        let palette = app.scrollViews["shift-brush-scroll"]
        XCTAssertTrue(palette.waitForExistence(timeout: 10))
        XCTAssertLessThan(palette.frame.height, app.frame.height * 0.2, "Painting controls must leave room for the calendar")
        for kind in ["morning", "afternoon", "night", "rest", "holiday", "erase"] {
            let brush = app.buttons["shift-brush-" + kind]
            XCTAssertTrue(brush.exists); XCTAssertGreaterThanOrEqual(brush.frame.width.rounded(), 44)
            XCTAssertGreaterThanOrEqual(brush.frame.height.rounded(), 44)
        }
        let today = app.buttons["calendar-day-" + day()]
        let surface = app.scrollViews["calendar-scroll"]
        surface.swipeUp(velocity: .slow); surface.swipeDown(velocity: .slow)
        reveal(today, in: surface, app: app)
        for (kind, label) in [("morning", "Mattina"), ("afternoon", "Pomeriggio"), ("rest", "Riposo")] {
            revealBrush(kind, app: app).tap(); today.tap()
            expectation(for: NSPredicate(format: "label CONTAINS %@", label), evaluatedWith: today); waitForExpectations(timeout: 5)
        }
        XCTAssertFalse(app.scrollViews["calendar-day-pane"].exists)
        app.buttons["Annulla"].tap()
        expectation(for: NSPredicate(format: "label CONTAINS %@", "Pomeriggio"), evaluatedWith: today); waitForExpectations(timeout: 5)
        capture("71-supershift-glass-painting")
    }
    func testPaintingPaletteFullNamesWithLargeText() {
        let app = launch(["--large-text"])
        app.openOtherDestination("Calendario")
        app.buttons["toggle-shift-paint"].tap()
        let palette = app.scrollViews["shift-brush-scroll"]
        XCTAssertTrue(palette.waitForExistence(timeout: 10))
        XCTAssertLessThan(palette.frame.height, app.frame.height * 0.25, "Accessible painting controls must remain a single compact row")
        for kind in ["morning", "afternoon", "night", "rest", "holiday", "erase"] {
            let option = revealBrush(kind, app: app)
            XCTAssertTrue(option.isHittable, kind)
            XCTAssertGreaterThanOrEqual(option.frame.width.rounded(), 44)
            XCTAssertGreaterThanOrEqual(option.frame.height.rounded(), 44)
        }
        XCTAssertTrue(app.buttons["shift-brush-afternoon"].label.contains("Pomeriggio"))
        revealBrush("afternoon", app: app).tap()
        capture("Turni nomi completi testo grande")
    }
    func testFinanceMatchesOpenLayoutAndKeepsBudgetAnalysisAndExpense() {
        let app = launch()
        app.openOtherDestination("Finanza")
        let surface = app.scrollViews["finance-scroll"]
        let hero = app.staticTexts["finance-budget-value"]
        XCTAssertTrue(hero.waitForExistence(timeout: 10))
        XCTAssertLessThan(hero.frame.minX, app.frame.width * 0.15)
        XCTAssertTrue(app.staticTexts["CONTO PRINCIPALE"].exists)
        let budget = app.buttons["finance-budget"], analysis = app.buttons["finance-analysis"]
        reveal(budget, in: surface, app: app); XCTAssertTrue(analysis.exists)
        XCTAssertGreaterThanOrEqual(budget.frame.height.rounded(), 44)
        capture("71-finance-reference-layout")
        analysis.tap(); XCTAssertTrue(app.staticTexts["finance-analysis-heading"].waitForExistence(timeout: 10))
        app.buttons["finance-analysis-back"].tap() // REVIEW-95: Analisi has its own back button, no navigation bar
        reveal(budget, in: surface, app: app); budget.tap(); XCTAssertTrue(app.navigationBars["Budget"].waitForExistence(timeout: 10))
        app.navigationBars.buttons.element(boundBy: 0).tap()
        app.buttons["finance-new-plan"].tap() // PLANS-SCREEN-97: Piani, then + for a new plan
        XCTAssertTrue(app.navigationBars["Piani"].waitForExistence(timeout: 10)); app.buttons["plans-map-add"].tap()
        XCTAssertTrue(app.navigationBars["Nuovo piano"].waitForExistence(timeout: 10)); app.buttons["Annulla"].tap()
        app.navigationBars.buttons.element(boundBy: 0).tap()
        app.buttons["primary-add"].tap()
        XCTAssertTrue(app.navigationBars["Nuovo movimento"].waitForExistence(timeout: 10))
        app.buttons["Annulla"].tap()
        let all = app.buttons["all-movements"]
        reveal(all, in: surface, app: app); all.tap()
        XCTAssertTrue(app.navigationBars["Movimenti"].waitForExistence(timeout: 10))
    }
    func testDashboardDateAndHealthTabNavigation() {
        let app = launch()
        XCTAssertTrue(app.staticTexts["home-today"].waitForExistence(timeout: 10))
        XCTAssertFalse(app.staticTexts["home-greeting"].exists)
        XCTAssertFalse(app.staticTexts.matching(NSPredicate(format: "label BEGINSWITH %@", "A Empoli,")).firstMatch.exists)
        XCTAssertEqual(app.buttons.matching(NSPredicate(format: "identifier BEGINSWITH %@", "dashboard-day-")).count, 7)
        app.mainTabBar.buttons["Salute"].tap()
        app.openHealthStats() // SALUTE-SINGLE-ENTRY-2026-11-26
        let health = app.buttons["health-summary-weight"]
        XCTAssertTrue(health.waitForExistence(timeout: 10))
        // Build 93: the weight card is in Andamento, below the day (HEALTH-TREND-93-2026-11-21).
        for _ in 0..<8 where !health.isHittable { app.scrollViews["health-detail-scroll"].swipeUp() }
        XCTAssertTrue(health.isHittable)
        capture("71-health-weight-summary")
        health.tap(); XCTAssertTrue(app.navigationBars["Peso"].waitForExistence(timeout: 10))
    }
    func testCompletedTimedActivityKeepsItsStateInTheDayTimeline() {
        let app = launch()
        app.openMainTab("Attività"); app.buttons["primary-add"].tap()
        let title = app.textFields["activity-title"]
        XCTAssertTrue(title.waitForExistence(timeout: 10)); title.tap(); title.typeText("Slot completato test")
        app.buttons["activity-date-Inizio"].tap(); app.buttons["Fine"].tap()
        let clock = app.buttons["Ora iniziale"]
        expectation(for: NSPredicate { element, _ in (element as? XCUIElement)?.isHittable == true }, evaluatedWith: clock)
        waitForExpectations(timeout: 10)
        XCTAssertGreaterThanOrEqual(clock.frame.height.rounded(), 44)
        clock.tap(); app.buttons["Salva"].tap()
        // TASKS-LISTS-98: a timed activity is an event, shown in the Calendar day list, not in the Attività lists.
        XCTAssertTrue(app.textFields["task-quick-add"].waitForExistence(timeout: 15))
        XCTAssertFalse(app.buttons["Cambia completamento evento Slot completato test"].exists)
        app.openOtherDestination("Calendario")
        let today = app.buttons["calendar-day-" + day()]
        reveal(today, in: app.scrollViews["calendar-scroll"], app: app); today.tap(); app.openCalendarAgenda()
        let slot = app.buttons.matching(NSPredicate(format: "identifier BEGINSWITH %@ AND label CONTAINS %@", "calendar-timeline-event:", "Slot completato test")).firstMatch
        // The build 95 day list shows the activity at its time.
        XCTAssertTrue(exists(slot, app: app)); XCTAssertTrue(slot.label.contains("Slot completato test"))
        capture("71-completed-timed-activity")
    }
    func testReducedMotionAndLargeTextKeepMonthDayAndEditorUsable() {
        let app = launch(["--reduce-motion", "--large-text"])
        app.openOtherDestination("Calendario")
        let today = app.buttons["calendar-day-" + day()]
        reveal(today, in: app.scrollViews["calendar-scroll"], app: app); today.tap()
        XCTAssertTrue(exists(app.buttons["calendar-back-month"], app: app))
        app.buttons["calendar-add-event"].tap()
        // EVENTI-PERSONALI-100: «Aggiungi» is a menu; the plain event is its first item.
        let eventItem = app.buttons["Evento"]
        XCTAssertTrue(eventItem.waitForExistence(timeout: 10))
        eventItem.tap()
        XCTAssertTrue(app.navigationBars["Nuova attività"].waitForExistence(timeout: 10))
        XCTAssertTrue(app.buttons["activity-date-Inizio"].exists)
        app.buttons["Annulla"].tap()
        app.buttons["calendar-back-month"].tap()
        XCTAssertTrue(app.scrollViews["calendar-scroll"].waitForExistence(timeout: 10))
        capture("71-calendar-large-text-reduced-motion")
    }
}
