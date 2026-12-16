import XCTest
import UIKit

final class NativeRevision78UITests: XCTestCase {
    private func launch(_ extra: [String] = []) -> XCUIApplication {
        continueAfterFailure = false
        let app = XCUIApplication()
        app.launchArguments = ["--visual-test", "--busy-home", "--dark", "-AppleLanguages", "(it)", "-AppleLocale", "it_IT"] + extra
        app.launch()
        XCTAssertTrue(app.mainTabBar.buttons["Dashboard"].waitForExistence(timeout: 20))
        return app
    }
    private func capture(_ name: String, _ app: XCUIApplication) {
        let image = XCTAttachment(screenshot: app.screenshot()); image.name = name; image.lifetime = .keepAlways; add(image)
    }
    func testPrayerSharesDateRowAndOpensAllTimes() {
        let app = launch()
        for button in [app.buttons["Impostazioni"], app.buttons["primary-add"]] {
            XCTAssertTrue(button.isHittable)
            XCTAssertGreaterThanOrEqual(button.frame.width, 44 - 0.001)
            XCTAssertGreaterThanOrEqual(button.frame.height, 44 - 0.001)
        }
        let date = app.staticTexts["home-today"], prayer = app.buttons["home-next-time"]
        XCTAssertTrue(prayer.waitForExistence(timeout: 10))
        XCTAssertNotNil((prayer.value as? String)?.range(of: "^[0-9]{2}:[0-9]{2}$", options: .regularExpression))
        XCTAssertLessThan(prayer.frame.minX, app.frame.maxX)
        XCTAssertGreaterThan(prayer.frame.midX, date.frame.midX)
        XCTAssertLessThan(abs(prayer.frame.midY - date.frame.midY), 20)
        XCTAssertLessThan(prayer.frame.width, app.frame.width / 3)
        prayer.tap()
        XCTAssertTrue(app.navigationBars["Orari"].waitForExistence(timeout: 10))
        capture("78-prayers", app)
    }
    func testFinanceBudgetAndThumbActionUseTheSameRow() {
        // DASHBOARD-93-2026-11-21: Finanza is one card (remaining, per day, spent/left bar);
        // adding an expense stays in Finanza's bottom glass action.
        let app = launch()
        let row = app.buttons["home-finance"]
        for _ in 0..<15 {
            if row.exists && row.isHittable { break }
            app.scrollViews["dashboard-scroll"].swipeUp(velocity: .slow)
        }
        XCTAssertTrue(row.isHittable)
        XCTAssertFalse(app.buttons["home-add-expense"].exists)
        XCTAssertTrue(row.label.contains("disponibili"), row.label)
        XCTAssertGreaterThanOrEqual(row.frame.height, 44 - 0.001)
        capture("92-dashboard-finance-row", app)
        row.tap()
        let add = app.buttons["primary-add"]
        XCTAssertTrue(add.waitForExistence(timeout: 10))
        XCTAssertTrue(add.isHittable)
        add.tap()
        XCTAssertTrue(app.textFields["movement-amount"].waitForExistence(timeout: 10))
    }
    func testHealthUniformRowsAndCompactActions() {
        let app = launch()
        app.mainTabBar.buttons["Salute"].tap()
        app.openHealthStats() // NUTRITION-STATS-103: one full-width row per value, one under the other
        let weightRow = app.buttons["health-summary-weight"], caloriesRow = app.buttons["health-summary-calories"]
        XCTAssertTrue(weightRow.waitForExistence(timeout: 10)); XCTAssertTrue(caloriesRow.exists)
        XCTAssertTrue(weightRow.label.contains("Peso")); XCTAssertTrue(caloriesRow.label.contains("Calorie"))
        XCTAssertLessThan(weightRow.frame.midY, caloriesRow.frame.midY)
        XCTAssertEqual(weightRow.frame.width, caloriesRow.frame.width, accuracy: 1)
        capture("78-health-summary", app)
        app.navigationBars.buttons.firstMatch.tap() // SALUTE-SINGLE-ENTRY: Peso and Alimento sit on the Salute page
        XCTAssertTrue(app.buttons["health-add-weight"].waitForExistence(timeout: 10))
        let surface = app.scrollViews["health-detail-scroll"]
        let food = app.buttons["health-add-nutrition"]
        for (id, title) in [("health-add-weight", "Aggiungi peso"), ("health-add-nutrition", "Aggiungi alimento")] {
            let button = app.buttons[id]
            XCTAssertEqual(button.label, title)
            XCTAssertTrue(button.isHittable)
            XCTAssertGreaterThanOrEqual(button.frame.width, 44 - 0.001)
            XCTAssertGreaterThanOrEqual(button.frame.height, 44 - 0.001)
            XCTAssertLessThanOrEqual(button.frame.maxY, app.mainTabBar.frame.minY)
        }
        XCTAssertFalse(app.buttons["health-connect"].exists)
        XCTAssertFalse(app.staticTexts["Fonte delle calorie"].exists)
        let weight = app.buttons["health-add-weight"]
        XCTAssertEqual((weight.frame.union(food.frame)).midX, surface.frame.midX, accuracy: 2)
        capture("health-actions-above-navigation", app)
        let initialWeightFrame = weight.frame
        let initialFoodFrame = food.frame
        surface.swipeUp()
        XCTAssertEqual(weight.frame.minY, initialWeightFrame.minY, accuracy: 1)
        XCTAssertEqual(food.frame.minY, initialFoodFrame.minY, accuracy: 1)
        app.openWeightDetail() // NUTRITION-STATS-103: TDEE and the forecast sit in the Peso detail
        let tdee = app.buttons["health-summary-tdee"], simulation = app.buttons["health-summary-simulation"]
        XCTAssertTrue(tdee.waitForExistence(timeout: 10)); XCTAssertTrue(tdee.label.contains("TDEE"))
        for _ in 0..<8 where !simulation.isHittable { surface.swipeUp() }
        XCTAssertTrue(simulation.label.contains("Previsione"))
        simulation.tap()
        let caloriesMode = app.buttons["simulation-mode-calories"]
        XCTAssertTrue(caloriesMode.waitForExistence(timeout: 10)); caloriesMode.tap()
        XCTAssertTrue(app.textFields["health-intake"].waitForExistence(timeout: 10))
        capture("78-simulation-detail", app)
    }
    func testHealthAccessibleRowsRemainEqualAndActionsStayCompact() {
        let app = launch(["--large-text"])
        app.mainTabBar.buttons["Salute"].tap()
        app.openHealthStats() // NUTRITION-STATS-103
        let rows = ["weight", "calories", "protein"].map { app.buttons["health-summary-" + $0] }
        for row in rows { XCTAssertTrue(row.waitForExistence(timeout: 10)) }
        for pair in zip(rows, rows.dropFirst()) { XCTAssertLessThan(pair.0.frame.midY, pair.1.frame.midY) }
        capture("78-health-accessibility-top", app)
        app.navigationBars.buttons.firstMatch.tap() // back to Salute: Peso, Alimento and the nutrients are there
        XCTAssertTrue(app.buttons["health-add-weight"].waitForExistence(timeout: 10))
        capture("health-accessible-actions-above-navigation", app)
        for id in ["health-add-weight", "health-add-nutrition"] {
            let button = app.buttons[id]
            XCTAssertTrue(button.isHittable)
            XCTAssertGreaterThanOrEqual(button.frame.width, 44 - 0.001)
            XCTAssertGreaterThanOrEqual(button.frame.height, 44 - 0.001)
            XCTAssertLessThanOrEqual(button.frame.maxY, app.mainTabBar.frame.minY)
        }
        let fibre = app.descendants(matching: .any)["health-nutrient-HKQuantityTypeIdentifierDietaryFiber"]
        let surface = app.scrollViews["health-detail-scroll"]
        for _ in 0..<12 where !fibre.isHittable { surface.swipeUp() }
        XCTAssertTrue(fibre.isHittable)
    }
    func testHealthNutritionQuickAddAndHistoryAreReachable() {
        let app = launch()
        app.mainTabBar.buttons["Salute"].tap()
        let add = app.buttons["health-add-nutrition"]
        XCTAssertTrue(add.waitForExistence(timeout: 10))
        XCTAssertTrue(add.isHittable); add.tap()
        let manualEntry = app.buttons["food-quick-manual"].firstMatch; XCTAssertTrue(manualEntry.waitForExistence(timeout: 10)); manualEntry.tap() // FOOD-QUICK-ADD-2026-11-23
        XCTAssertTrue(app.staticTexts["Aggiungi nutrienti"].waitForExistence(timeout: 10))
        app.buttons["quick-nutrition-close"].tap(); if app.buttons["Fine"].waitForExistence(timeout: 3) { app.buttons["Fine"].tap() } // FOOD-QUICK-ADD: back from the macros, then close the search
        // NUTRITION-STATS-103 (Nas 7/12): the calorie card opens the calories of the week with the day's foods.
        let calories = app.buttons["health-calories-goals"]
        let surface = app.scrollViews["health-detail-scroll"]
        XCTAssertTrue(calories.waitForExistence(timeout: 10))
        for _ in 0..<6 where !calories.isHittable { surface.swipeDown(velocity: .fast) }
        calories.tap()
        XCTAssertTrue(app.navigationBars["Calorie"].waitForExistence(timeout: 10))
        XCTAssertTrue(app.descendants(matching: .any)["stats-detail-day"].waitForExistence(timeout: 10))
        app.navigationBars.buttons.firstMatch.tap()
        XCTAssertTrue(surface.waitForExistence(timeout: 10))
    }
    func testMicronutrientPrioritiesOpenWithOtherNutrientsInDetail() {
        let app = launch()
        app.mainTabBar.buttons["Salute"].tap()
        let scroll = app.scrollViews["health-detail-scroll"]
        XCTAssertTrue(scroll.waitForExistence(timeout: 10))
        // NUTRITION-STATS-103: the starred micronutrients are a strip that scrolls sideways, each with its bar.
        let vitaminC = app.descendants(matching: .any)["health-progress-vitaminC"]
        for _ in 0..<8 where !vitaminC.isHittable { scroll.swipeUp(velocity: .slow) }
        XCTAssertTrue(vitaminC.isHittable)
        XCTAssertTrue(app.descendants(matching: .any)["health-progress-zinc"].exists)
        vitaminC.tap()
        XCTAssertTrue(app.navigationBars["Vitamina C"].waitForExistence(timeout: 10))
        XCTAssertTrue(app.descendants(matching: .any)["stats-detail-average"].exists)
        app.navigationBars.buttons.firstMatch.tap()
        // Any value can be pinned from Statistiche › Modifica.
        app.openHealthStats()
        app.buttons["stats-edit-metrics"].tap()
        let magnesium = app.buttons["stats-pick-magnesium"]
        XCTAssertTrue(app.buttons["stats-pick-done"].waitForExistence(timeout: 10))
        // The list is lazy: a row exists only once it scrolls into view.
        for _ in 0..<12 where !(magnesium.exists && magnesium.isHittable) { app.swipeUp(velocity: .slow) }
        XCTAssertTrue(magnesium.isHittable)
        magnesium.tap() // a pinned value moves to the top of the list, so it is checked in Statistiche
        app.buttons["stats-pick-done"].tap()
        let row = app.buttons["health-summary-magnesium"]
        XCTAssertTrue(row.waitForExistence(timeout: 10))
        capture("Micronutrient catalogue detail", app)
    }

    func testDiaryCanSelectFutureDaysAndReturnToToday() {
        let app = launch(["--health-week-review"])
        app.mainTabBar.buttons["Salute"].tap()
        let next = app.buttons["health-week-next"]
        XCTAssertTrue(next.waitForExistence(timeout: 10))
        XCTAssertTrue(next.isEnabled)
        next.tap()
        let today = app.buttons["health-week-today"]
        XCTAssertTrue(today.waitForExistence(timeout: 5))
        let days = app.buttons.matching(NSPredicate(format: "identifier BEGINSWITH 'health-date-'"))
        XCTAssertEqual(days.count, 7)
        XCTAssertTrue(days.allElementsBoundByIndex.allSatisfy { $0.isEnabled })
        let second = days.element(boundBy: 1)
        second.tap()
        XCTAssertTrue(second.isSelected)
        today.tap()
        XCTAssertTrue(app.buttons["health-selected-day"].waitForExistence(timeout: 5))
    }

    func testRenderHealthWeekAndDashboardAndBloom() {
        let app = launch(["--health-week-review"])
        app.mainTabBar.buttons["Salute"].tap()
        let week = app.buttons["health-week-previous"]
        XCTAssertTrue(week.waitForExistence(timeout: 10))
        capture("Review 00 Health today and shift accent", app)
        week.tap()
        XCTAssertTrue(app.buttons["health-week-next"].isEnabled)
        capture("Review 01 Health weekly grid", app)

        let scroll = app.scrollViews["health-detail-scroll"]
        let micro = app.descendants(matching: .any)["health-progress-vitaminC"] // NUTRITION-STATS-103: pinned micronutrient strip
        // Build 92: the glass bottom actions sit above the scroll content; reveal the
        // pill fully above them before tapping (a hittable centre can still be under the bar).
        let food = app.buttons["health-add-nutrition"]
        for _ in 0..<6 where !(micro.isHittable && micro.frame.maxY <= food.frame.minY) { scroll.swipeUp(velocity: .slow) }
        XCTAssertTrue(micro.isHittable)
        XCTAssertLessThanOrEqual(micro.frame.maxY, food.frame.minY)
        capture("Review 02 Health pinned nutrients and diary", app)
        micro.tap()
        XCTAssertTrue(app.navigationBars["Vitamina C"].waitForExistence(timeout: 10))
        capture("Review 03 Micronutrient week", app)
        let month = app.buttons["stats-detail-period-M"]
        XCTAssertTrue(month.waitForExistence(timeout: 10)); month.tap()
        capture("Review 04 Micronutrient month calendar", app)
        app.navigationBars.buttons.firstMatch.tap()

        let add = app.buttons["health-add-nutrition"]
        XCTAssertTrue(add.isHittable)
        add.tap()
        let manualEntry = app.buttons["food-quick-manual"].firstMatch; XCTAssertTrue(manualEntry.waitForExistence(timeout: 10)); manualEntry.tap() // FOOD-QUICK-ADD-2026-11-23
        let date = app.buttons["quick-nutrition-date"]
        XCTAssertTrue(date.waitForExistence(timeout: 10))
        // IPA-102: «Settimana precedente» lands on the Sunday before this week's Monday.
        var weekCalendar = Calendar.current; weekCalendar.firstWeekday = 2
        let previousWeekDay = weekCalendar.dateInterval(of: .weekOfYear, for: Date()).flatMap { weekCalendar.date(byAdding: .day, value: -1, to: $0.start) }
        let format = Date.FormatStyle(date: .abbreviated, time: .omitted, locale: Locale(identifier: "it_IT"))
        XCTAssertEqual(date.value as? String, previousWeekDay?.formatted(format))
        let form = app.scrollViews["quick-nutrition-scroll"]
        for _ in 0..<4 where !date.isHittable { form.swipeUp(velocity: .slow) }
        capture("Review 05 Backdated food entry", app)
        app.buttons["quick-nutrition-close"].tap(); if app.buttons["Fine"].waitForExistence(timeout: 3) { app.buttons["Fine"].tap() } // FOOD-QUICK-ADD: back from the macros, then close the search

        app.mainTabBar.buttons["Dashboard"].tap()
        let dashboard = app.scrollViews["dashboard-scroll"]
        XCTAssertTrue(dashboard.waitForExistence(timeout: 10))
        capture("Review 06 Dashboard calendar and finance", app)
        for _ in 0..<6 where !app.buttons["quick-nutrition-open"].isHittable { dashboard.swipeUp(velocity: .slow) }
        XCTAssertTrue(app.buttons["quick-nutrition-open"].isHittable)
        capture("Review 07 Dashboard pinned nutrition", app)
        app.openMainTab("Bloom")
        XCTAssertTrue(app.buttons["bloom-section-library"].waitForExistence(timeout: 10))
        XCTAssertFalse(app.buttons["bloom-section-map"].exists) // ICONS-100: Mappa removed
        XCTAssertFalse(app.buttons["bloom-section-rediscovery"].exists)
        capture("Review 08 Bloom sections", app)
    }

    func testRenderHealthDiaryOmegaAndRankedCatalog() {
        let app = launch(["--health-week-review", "--health-catalog-review"])
        app.mainTabBar.buttons["Salute"].tap()
        let previous = app.buttons["health-week-previous"]
        XCTAssertTrue(previous.waitForExistence(timeout: 10))
        previous.tap()

        let scroll = app.scrollViews["health-detail-scroll"]
        let meal = app.staticTexts["Pasto di prova"]
        for _ in 0..<5 where !meal.isHittable { scroll.swipeUp() }
        XCTAssertTrue(meal.isHittable)
        capture("Review 09 Health past diary", app)

        app.buttons["health-add-nutrition"].tap()
        // FOOD-QUICK-ADD-2026-11-23: the search opens directly.
        let gin = app.buttons["generic-food-cocktail-gin-tonic"]
        let biscuits = app.buttons["generic-food-base-ciqual-24001"]
        XCTAssertTrue(gin.waitForExistence(timeout: 10))
        XCTAssertTrue(biscuits.isHittable)
        XCTAssertLessThan(gin.frame.minY, biscuits.frame.minY)
        capture("Review 10 Foods ranked by 30 day frequency", app)
        app.buttons["Fine"].tap() // FOOD-QUICK-ADD: «Fine» closes the whole search sheet

        // NUTRITION-STATS-103: EPA + DHA is one of the values that can be pinned in Statistiche.
        app.openHealthStats()
        app.buttons["stats-edit-metrics"].tap()
        let omega = app.buttons["stats-pick-epaDha"].firstMatch
        XCTAssertTrue(app.buttons["stats-pick-done"].waitForExistence(timeout: 10))
        for _ in 0..<12 where !(omega.exists && omega.isHittable) { app.swipeUp() }
        XCTAssertTrue(omega.isHittable)
        capture("Review 11 Omega-3 in Statistiche", app)
    }

    func testSafeAreaLastContentStandard() { checkSafeAreaLastContent(large: false) }
    func testSafeAreaLastContentLargeText() { checkSafeAreaLastContent(large: true) }
    private func checkSafeAreaLastContent(large: Bool) {
        executionTimeAllowance = 600
        // The Bloom list layout, which this test was written for; the grid (the default since BLOOM-UX-98) has NativeBloomGridUITests.
        let app = launch(["--bloom-grid-fixture", "-lifeos.bloom.library.layout", "list"] + (large ? ["--large-text"] : []))
        let tabBar = app.mainTabBar
        let dashboard = app.scrollViews["dashboard-scroll"]
        let quick = app.buttons["quick-nutrition-open"]
        let status = dashboard.staticTexts.matching(NSPredicate(format: "label IN %@", ["Demo", "Salvataggio", "Sincronizzazione", "Da aggiornare", "Condiviso con il sito", "Sul dispositivo", "Collegato"])).firstMatch
        // Build 93: Alimento sits in the Nutrizione card mid-page; check it, then the last status.
        for _ in 0..<15 {
            if quick.isHittable && quick.frame.maxY <= tabBar.frame.minY { break }
            dashboard.swipeUp(velocity: .slow)
        }
        XCTAssertTrue(quick.isHittable, "Dashboard bottom action must be reachable")
        XCTAssertLessThanOrEqual(quick.frame.maxY, tabBar.frame.minY)
        for _ in 0..<15 {
            if status.exists && status.frame.maxY <= tabBar.frame.minY && status.frame.minY >= dashboard.frame.minY { break }
            dashboard.swipeUp(velocity: .slow)
        }
        XCTAssertTrue(status.exists, "The final connection status must remain readable")
        XCTAssertLessThanOrEqual(status.frame.maxY, tabBar.frame.minY)
        capture(large ? "safe-area-dashboard-large" : "safe-area-dashboard-standard", app)

        app.mainTabBar.buttons["Salute"].tap()
        let health = app.scrollViews["health-detail-scroll"]
        let diary = app.descendants(matching: .any)["health-diary"] // NUTRITION-STATS-103: the diary closes Salute
        let weight = app.buttons["health-add-weight"], food = app.buttons["health-add-nutrition"]
        XCTAssertTrue(health.waitForExistence(timeout: 10))
        for _ in 0..<15 {
            if diary.exists && diary.frame.maxY <= min(weight.frame.minY, food.frame.minY) { break }
            health.swipeUp(velocity: .slow)
        }
        XCTAssertTrue(diary.exists, "The last Health content must be reachable")
        XCTAssertLessThanOrEqual(diary.frame.maxY, min(weight.frame.minY, food.frame.minY))
        XCTAssertTrue(weight.isHittable); XCTAssertTrue(food.isHittable)
        if abs(weight.frame.midY - food.frame.midY) < 2 { XCTAssertLessThan(weight.frame.midX, food.frame.midX, "Peso left, Alimento right, as in the Dashboard") }
        XCTAssertLessThanOrEqual(max(weight.frame.maxY, food.frame.maxY), tabBar.frame.minY)
        capture(large ? "safe-area-health-large" : "safe-area-health-standard", app)

        app.openMainTab("Bloom")
        let bloom = app.scrollViews["bloom-library-scroll"]
        XCTAssertTrue(bloom.waitForExistence(timeout: 20))
        let last = app.buttons["bloom-note-BA000000-0000-4000-8000-000000000121"]
        func recordBloomProgress(_ step: Int) {
            let visibleBounds = bloom.frame.intersection(CGRect(x: app.frame.minX, y: app.frame.minY,
                width: app.frame.width, height: max(0, tabBar.frame.minY - app.frame.minY)))
            let cards = app.buttons.matching(NSPredicate(format: "identifier BEGINSWITH %@", "bloom-note-"))
                .allElementsBoundByIndex.filter { $0.exists && $0.frame.intersects(visibleBounds) }
            let details = cards.map { "\($0.identifier): \($0.frame)" }.joined(separator: "\n")
            let prefix = "safe-area-bloom-\(large ? "large" : "standard")-step-\(step)"
            print("BLOOM_SCROLL_DIAGNOSTIC \(prefix) scroll=\(bloom.frame) visible=\(visibleBounds)\n\(details)")
            let hierarchy = XCTAttachment(string: "Visible cards:\n\(details)\n\nHierarchy:\n\(app.debugDescription)")
            hierarchy.name = prefix + " hierarchy"; hierarchy.lifetime = .keepAlways; add(hierarchy)
            capture(prefix, app)
        }
        var gestures = 0
        for step in 0..<120 {
            XCTAssertTrue(bloom.exists, "The identified Bloom library scroll must remain present")
            if [0, 20, 40, 100].contains(step) { recordBloomProgress(step) }
            let scrollFrame = bloom.frame
            let tabTop = tabBar.frame.minY
            if last.exists && last.isHittable && last.frame.maxY <= min(scrollFrame.maxY, tabTop) { break }
            // Resolve the bounds once per gesture; repeated XCTest snapshots are expensive.
            let top = max(scrollFrame.minY, app.frame.minY) + 24
            let bottom = min(scrollFrame.maxY, tabTop) - 24
            XCTAssertGreaterThan(bottom - top, 44, "The visible Bloom scroll region must permit a gesture")
            let origin = app.coordinate(withNormalizedOffset: .zero)
            let start = origin.withOffset(CGVector(dx: scrollFrame.midX, dy: bottom))
            let end = origin.withOffset(CGVector(dx: scrollFrame.midX, dy: max(top, bottom - 200)))
            start.press(forDuration: 0.05, thenDragTo: end)
            gestures += 1
            XCTAssertTrue(app.isMainTabSelected("Bloom"), "Scrolling the library must not select another tab")
        }
        XCTAssertTrue(bloom.exists, "The identified Bloom library scroll must remain present")
        recordBloomProgress(gestures)
        XCTAssertTrue(last.exists, "The last fixture note must be reached")
        XCTAssertTrue(last.isHittable)
        XCTAssertLessThanOrEqual(last.frame.maxY, min(bloom.frame.maxY, tabBar.frame.minY))
        capture(large ? "safe-area-bloom-large" : "safe-area-bloom-standard", app)
        last.tap()
        XCTAssertTrue(app.navigationBars["Nota"].waitForExistence(timeout: 10))
    }
    func testBloomCancelClosesFilesAndAllowsRetry() {
        let app = launch(["--bloom-import-fixture"])
        app.openMainTab("Bloom")
        app.buttons["bloom-archive-menu"].tap(); app.buttons.matching(NSPredicate(format: "label == %@ AND identifier != %@", "Importa backup Bloom", "bloom.importBackup")).firstMatch.tap()
        let cancel = app.buttons["Annulla"]
        let library = app.buttons["bloom-section-library"]
        func cancelPickerAndWaitForLibrary() {
            XCTAssertTrue(cancel.waitForExistence(timeout: 15))
            cancel.tap()
            // The underlying section exists while UIKit is still dismissing Files.
            // Wait for the actual interaction contract, not mere tree presence.
            let ready = XCTNSPredicateExpectation(predicate: NSPredicate(format: "exists == true AND hittable == true"), object: library)
            let result = XCTWaiter.wait(for: [ready], timeout: 15)
            if result != .completed {
                capture("78-bloom-cancel-not-ready", app)
                let tree = XCTAttachment(string: app.debugDescription)
                tree.name = "78-bloom-cancel-not-ready hierarchy"
                tree.lifetime = .keepAlways
                add(tree)
            }
            XCTAssertEqual(result, .completed, "Cancelling Files must restore an interactive Bloom library")
        }
        cancelPickerAndWaitForLibrary()
        app.buttons["bloom-archive-menu"].tap(); app.buttons.matching(NSPredicate(format: "label == %@ AND identifier != %@", "Importa backup Bloom", "bloom.importBackup")).firstMatch.tap()
        cancelPickerAndWaitForLibrary()
        capture("78-bloom-picker-cancel", app)
    }
    func testBloomSystemFilesSelectionReachesPreviewAndPersists() {
        let app = launch(["--bloom-import-fixture"])
        app.openMainTab("Bloom")
        let section = app.buttons["bloom-section-library"]
        XCTAssertTrue(section.waitForExistence(timeout: 10))
        for (id, label) in [("library", "Libreria")] {
            let matches = app.descendants(matching: .any).matching(identifier: "bloom-section-" + id)
            XCTAssertEqual(matches.count, 1, "Each section must expose exactly one identified accessibility element")
            XCTAssertEqual(matches.element(boundBy: 0).label, label)
        }
        print("BLOOM_SECTION_ACCESSIBILITY_FRAME \(section.frame) hittable=\(section.isHittable) selected=\(section.isSelected)")
        let hierarchy = XCTAttachment(string: app.debugDescription)
        hierarchy.name = "78 Bloom section before touch target assertion hierarchy"
        hierarchy.lifetime = .keepAlways
        add(hierarchy)
        let sectionScreenshot = XCTAttachment(screenshot: app.screenshot())
        sectionScreenshot.name = "78 Bloom section before touch target assertion"
        sectionScreenshot.lifetime = .keepAlways
        add(sectionScreenshot)
        // ICONS-100: Bloom has one section now (a title, not a control): no 44-48 pt touch target to measure.
        app.buttons["bloom-archive-menu"].tap()
        app.buttons.matching(NSPredicate(format: "label == %@ AND identifier != %@", "Importa backup Bloom", "bloom.importBackup")).firstMatch.tap()
        let file = app.descendants(matching: .any).matching(NSPredicate(format: "label CONTAINS %@", "Bloom-UI-Fixture")).firstMatch
        let visible = file.waitForExistence(timeout: 20)
        if !visible { print("FILES_PICKER_TREE " + app.debugDescription) }
        capture("78-bloom-files-picker", app)
        XCTAssertTrue(visible)
        file.tap()
        let preview = app.navigationBars["Importa backup"]
        let ready = preview.waitForExistence(timeout: 20)
        if !ready { print("BLOOM_IMPORT_PREVIEW_TREE " + app.debugDescription) }
        capture("78-bloom-import-preview", app)
        XCTAssertTrue(ready)
        app.buttons["Importa"].tap()
        let note = app.buttons.matching(NSPredicate(format: "identifier BEGINSWITH %@ AND label CONTAINS %@", "bloom-note-", "Bloom import UI fixture")).firstMatch
        XCTAssertTrue(note.waitForExistence(timeout: 20))
        app.terminate(); app.launch(); app.openMainTab("Bloom")
        XCTAssertTrue(note.waitForExistence(timeout: 20))
        capture("78-bloom-import-persisted", app)
    }
}

/// Reference capture uses a clean simulator; it never reads a personal device.
final class NativeAppleHealthReferenceUITests: XCTestCase {
    private func capture(_ name: String, _ app: XCUIApplication) {
        let image = XCTAttachment(screenshot: app.screenshot())
        image.name = name; image.lifetime = .keepAlways; add(image)
        if name.contains("diagnostic") || name.contains("unavailable") || name.contains("empty") || name.contains("not-found") {
            print("APPLE_HEALTH_REFERENCE_TREE_" + name + " " + app.debugDescription)
        }
    }
    func testCaptureAppleHealthReference() {
        executionTimeAllowance = 300
        let seed = XCUIApplication()
        seed.launchArguments = ["--visual-test", "--apple-health-reference-seed", "-AppleLanguages", "(it)", "-AppleLocale", "it_IT"]
        seed.launch()
        let status = seed.staticTexts["apple-health-reference-seed-status"]
        // Health's remote authorization sheet may be visible without belonging to
        // the host app's accessibility tree (see run 43113799496).
        let permissionApps = [seed, XCUIApplication(bundleIdentifier: "com.apple.HealthPrivacyService"), XCUIApplication(bundleIdentifier: "com.apple.springboard")]
        func permissionApp() -> XCUIApplication? {
            permissionApps.first {
                $0.state != .notRunning && $0.state != .unknown &&
                $0.switches["UIA.Health.DietaryEnergy.SwitchCell.Switch"].exists
            }
        }
        let authorization = XCTNSPredicateExpectation(predicate: NSPredicate { _, _ in
            (status.exists && status.label == "Dati pronti") || permissionApp() != nil
        }, object: nil)
        guard XCTWaiter.wait(for: [authorization], timeout: 60) == .completed else {
            capture("seed-permission-diagnostic", seed)
            for app in permissionApps.dropFirst() where app.state != .notRunning {
                capture("seed-permission-process-diagnostic", app)
            }
            XCTFail("The Health authorization dialog did not become ready")
            return
        }
        if status.label != "Dati pronti", let permission = permissionApp() {
            let toggles = ["DietaryEnergy", "Weight"].map { permission.switches["UIA.Health." + $0 + ".SwitchCell.Switch"] }
            for toggle in toggles {
                for _ in 0..<5 where !toggle.isHittable { permission.swipeUp(velocity: .slow) }
                for _ in 0..<3 where (toggle.value as? String) != "1" && toggle.isHittable {
                    toggle.tap()
                    let enabled = XCTNSPredicateExpectation(predicate: NSPredicate(format: "value == %@", "1"), object: toggle)
                    if XCTWaiter.wait(for: [enabled], timeout: 2) == .completed { break }
                }
                guard (toggle.value as? String) == "1" else {
                    capture("seed-toggle-off", permission)
                    XCTFail("Write permission switch is off: " + toggle.identifier)
                    return
                }
            }
            let allow = permission.staticTexts.matching(NSPredicate(format: "label IN %@", ["Consenti", "Allow"])).firstMatch
            for _ in 0..<6 where !allow.isHittable { permission.swipeUp(velocity: .slow) }
            guard allow.isHittable else {
                capture("seed-allow-unavailable", seed)
                XCTFail("The Health permission confirmation is unavailable")
                return
            }
            allow.tap()
        }
        let prepared = XCTNSPredicateExpectation(predicate: NSPredicate(format: "label == %@", "Dati pronti"), object: status)
        guard XCTWaiter.wait(for: [prepared], timeout: 30) == .completed else {
            capture("seed-permission-diagnostic", seed)
            XCTFail("Apple Health reference data was not saved")
            return
        }
        // Launching Health backgrounds the fixture app after its save has completed.
        let health = XCUIApplication(bundleIdentifier: "com.apple.Health")
        health.launchArguments = ["-AppleLanguages", "(it)", "-AppleLocale", "it_IT"]
        health.launch()
        let springboard = XCUIApplication(bundleIdentifier: "com.apple.springboard")
        if springboard.alerts.firstMatch.waitForExistence(timeout: 5) {
            let deny = springboard.alerts.buttons.matching(NSPredicate(format: "label BEGINSWITH %@ OR label BEGINSWITH %@", "Don", "Non")).firstMatch
            if deny.exists { deny.tap() }
        }
        let notificationTile = health.buttons["UIA.Health.NotificationAuthorizationTile.Header.Accessory"]
        if notificationTile.exists && notificationTile.isHittable { notificationTile.tap() }
        capture("summary-before-favorites", health)
        // Apple Health can report a row element with an empty or off-screen frame;
        // isHittable then raises "Activation point invalid" instead of returning false
        // (gate run 43957165264). Treat that as not reachable yet.
        func reachable(_ element: XCUIElement) -> Bool {
            guard element.exists else { return false }
            let frame = element.frame
            guard !frame.isEmpty, frame.width > 1, frame.height > 1, frame.intersects(health.frame) else { return false }
            return element.isHittable
        }
        let edit = health.buttons["UIA.Health.Inevidenza.Detail"]
        let identifiers = ["HKQuantityTypeIdentifierDietaryEnergyConsumed", "HKQuantityTypeIdentifierBodyMass"]
        let feed = health.collectionViews["UIA.Health.SummaryFeedViewController.CollectionView"]
        let editor = health.collectionViews["UIA.Health.EditFavoritesCollectionViewController.CollectionView"]
        let done = health.buttons.matching(NSPredicate(format: "label IN %@", ["Fine", "Done"])).firstMatch
        let prefix = "UIA.Health.FavoritesEdit."
        var firstMetricIdentifier: String?
        for identifier in identifiers {
            let summaryMetric = feed.cells["UIA.Health.Snippet." + identifier]
            if summaryMetric.exists { continue }
            guard edit.waitForExistence(timeout: 15), reachable(edit) else {
                capture("favorites-entry-unavailable", health)
                // Non-blocking by user decision (15 Nov): Apple Health UI layout varies between runs.
                print("APPLE_HEALTH_REFERENCE_NONBLOCKING favorites editor could not be opened")
                return
            }
            edit.tap()
            let firstMetric = editor.cells.matching(NSPredicate(format: "identifier BEGINSWITH %@", prefix)).firstMatch
            guard firstMetric.waitForExistence(timeout: 45) else {
                capture("favorites-editor-empty", health)
                // Non-blocking by user decision (15 Nov): Apple Health UI layout varies between runs.
                print("APPLE_HEALTH_REFERENCE_NONBLOCKING favorites list did not load")
                return
            }
            capture("favorites-editor", health)
            if firstMetricIdentifier == nil { firstMetricIdentifier = firstMetric.identifier }
            if let identifier = firstMetricIdentifier {
                let topMetric = editor.cells[identifier]
                // Stop at the first row so a pull past the top cannot dismiss the sheet.
                for _ in 0..<12 where !reachable(topMetric) {
                    let start = editor.coordinate(withNormalizedOffset: CGVector(dx: 0.5, dy: 0.40))
                    let end = editor.coordinate(withNormalizedOffset: CGVector(dx: 0.5, dy: 0.65))
                    start.press(forDuration: 0.05, thenDragTo: end)
                }
            }
            let row = editor.cells[prefix + identifier]
            let toggle = row.images["UIA.Health.Toggle"]
            for _ in 0..<24 where !reachable(toggle) {
                let start = editor.coordinate(withNormalizedOffset: CGVector(dx: 0.5, dy: 0.73))
                let end = editor.coordinate(withNormalizedOffset: CGVector(dx: 0.5, dy: 0.40))
                start.press(forDuration: 0.05, thenDragTo: end)
            }
            guard reachable(toggle) else {
                capture("favorite-not-found-" + identifier, health)
                // Non-blocking by user decision (15 Nov): Apple Health UI layout varies between runs.
                print("APPLE_HEALTH_REFERENCE_NONBLOCKING favorite metric not found: " + identifier)
                return
            }
            // Apple Health can move the selected row out of the editor viewport.
            // Verify the saved values in the summary after closing the editor.
            if !row.isSelected { toggle.tap() }
            capture("favorite-" + identifier, health)
            if reachable(done) { done.tap() }
        }
        let summary = health.tabBars.buttons["Riepilogo"]
        if reachable(summary) { summary.tap() }
        XCTAssertTrue(feed.waitForExistence(timeout: 15))
        var found: [String: String] = [:]
        for _ in 0..<13 {
            for identifier in identifiers where found[identifier] == nil {
                let cell = health.cells["UIA.Health.Snippet." + identifier]
                if reachable(cell) {
                    found[identifier] = cell.label.lowercased()
                    capture("reference-visible-" + identifier, health)
                }
            }
            if found.count == identifiers.count { break }
            let top = max(feed.frame.minY, health.frame.minY) + 24
            let bottom = min(feed.frame.maxY, health.tabBars.firstMatch.frame.minY) - 24
            XCTAssertGreaterThan(bottom - top, 44)
            let origin = health.coordinate(withNormalizedOffset: .zero)
            let start = origin.withOffset(CGVector(dx: feed.frame.midX, dy: bottom))
            let end = origin.withOffset(CGVector(dx: feed.frame.midX, dy: max(top, bottom - 300)))
            start.press(forDuration: 0.05, thenDragTo: end)
        }
        if found.count != identifiers.count { capture("reference-missing-metrics", health) }
        for identifier in identifiers {
            XCTAssertNotNil(found[identifier], "The seeded Health metric must be visible: " + identifier)
        }
        let energy = found[identifiers[0]] ?? ""
        XCTAssertTrue(energy.filter { $0.isNumber }.contains("2200"), "Expected seeded 2,200 calories: " + energy)
        let weight = found[identifiers[1]] ?? ""
        let kilograms = weight.range(of: "(?<![0-9])80([.,]0+)?\\s*(kg|kilogram)", options: .regularExpression) != nil
        let pounds = weight.range(of: "(?<![0-9])176[.,]4[0-9]*\\s*(lb|pound)", options: .regularExpression) != nil
        XCTAssertTrue(kilograms || pounds, "Expected seeded 80 kg (or its pound equivalent): " + weight)
        capture("populated-summary", health)
    }
}
