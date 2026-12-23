import XCTest

final class NativeNutritionHistoryUITests: XCTestCase {
    func testCopyYesterdayRequiresConfirmationAndCanBeCancelled() {
        continueAfterFailure = false
        let app = XCUIApplication()
        app.launchArguments = ["--visual-test", "--busy-home", "--dark", "--health-week-review",
                               "-AppleLanguages", "(it)", "-AppleLocale", "it_IT"]
        app.launch()
        let health = app.mainTabBar.buttons["Salute"]
        XCTAssertTrue(health.waitForExistence(timeout: 20))
        health.tap()
        let scroll = app.scrollViews["health-detail-scroll"]
        let copy = app.buttons["health-diary-copy-yesterday"]
        XCTAssertTrue(scroll.waitForExistence(timeout: 10))
        let bar = app.buttons["health-add-nutrition"]
        for _ in 0..<8 where !copy.isHittable || (bar.exists && copy.frame.maxY > bar.frame.minY - 4) {
            scroll.swipeUp(velocity: .slow)
        }
        XCTAssertTrue(copy.isHittable)
        let meals = app.staticTexts.matching(identifier: "Pasto di prova")
        XCTAssertEqual(meals.count, 1)
        copy.tap()
        let prompt = app.alerts["Confermi la copia?"]
        XCTAssertTrue(prompt.waitForExistence(timeout: 3))
        prompt.buttons["Annulla"].tap()
        XCTAssertTrue(prompt.waitForNonExistence(timeout: 3))
        XCTAssertEqual(meals.count, 1)
        copy.tap()
        XCTAssertTrue(prompt.waitForExistence(timeout: 3))
        prompt.buttons["Copia"].tap()
        XCTAssertTrue(meals.element(boundBy: 1).waitForExistence(timeout: 5))
        XCTAssertEqual(meals.count, 2)
    }

    func testSelectedDayPreviewDeleteAndGroupedHistoryPreserveOtherDays() {
        continueAfterFailure = false
        let app = XCUIApplication()
        app.launchArguments = ["--visual-test", "--busy-home", "--dark", "--health-week-review", "-AppleLanguages", "(it)", "-AppleLocale", "it_IT"]
        app.launch()
        XCTAssertTrue(app.mainTabBar.buttons["Salute"].waitForExistence(timeout: 20))
        app.mainTabBar.buttons["Salute"].tap()
        let previous = app.buttons["health-week-previous"]
        XCTAssertTrue(previous.waitForExistence(timeout: 10))
        previous.tap()
        let scroll = app.scrollViews["health-detail-scroll"]
        let meal = app.staticTexts["Pasto di prova"]
        for _ in 0..<8 where !meal.isHittable { scroll.swipeUp(velocity: .slow) }
        XCTAssertTrue(meal.isHittable)
        XCTAssertEqual(app.staticTexts.matching(identifier: "Pasto di prova").count, 1, "Preview must show only the selected day's food")
        let remove = app.buttons.matching(NSPredicate(format: "identifier BEGINSWITH %@", "health-diary-delete-")).firstMatch
        // The delete button must also clear the floating «Peso / Alimento» bar, which isHittable does not see.
        let bar = app.buttons["health-add-nutrition"]
        for _ in 0..<6 where remove.exists && bar.exists && remove.frame.maxY > bar.frame.minY - 4 { scroll.swipeUp(velocity: .slow) }
        guard remove.waitForExistence(timeout: 10), remove.isHittable else {
            let hierarchy = XCTAttachment(string: app.debugDescription)
            hierarchy.name = "Diary delete control diagnostic"; hierarchy.lifetime = .keepAlways; add(hierarchy)
            let frame = XCTAttachment(screenshot: app.screenshot())
            frame.name = "Diary delete control unavailable"; frame.lifetime = .keepAlways; add(frame)
            XCTFail("The selected LifeOS food must expose its delete button")
            return
        }
        remove.tap()
        let confirmation = app.buttons["Elimina da LifeOS e Apple Salute"]
        XCTAssertTrue(confirmation.waitForExistence(timeout: 5))
        let cancel = app.buttons["Annulla"]
        if cancel.exists { cancel.tap() }
        else {
            let outside = app.otherElements["PopoverDismissRegion"]
            XCTAssertTrue(outside.waitForExistence(timeout: 5))
            outside.tap()
        }
        XCTAssertTrue(meal.exists)
        remove.tap()
        XCTAssertTrue(confirmation.waitForExistence(timeout: 5))
        confirmation.tap()
        XCTAssertTrue(app.staticTexts["Nessun alimento registrato per questo giorno"].waitForExistence(timeout: 10))
        XCTAssertFalse(meal.exists)
        // NUTRITION-STATS-103: the history is the calorie detail; another day of the week still lists its meal.
        let calories = app.buttons["health-calories-goals"]
        for _ in 0..<8 where !calories.isHittable { scroll.swipeDown(velocity: .fast) }
        XCTAssertTrue(calories.isHittable)
        calories.tap()
        XCTAssertTrue(app.navigationBars["Calorie"].waitForExistence(timeout: 10))
        XCTAssertTrue(app.descendants(matching: .any)["stats-detail-day"].waitForExistence(timeout: 10))
        XCTAssertTrue(app.staticTexts["Nessun alimento registrato"].exists, "The deleted day is empty in the history too")
        let screenshot = XCTAttachment(screenshot: app.screenshot())
        screenshot.name = "Nutrition history grouped by day after preview deletion"
        screenshot.lifetime = .keepAlways
        add(screenshot)
    }

    /// FOOD-LOG-EDIT-2026-11-25: tapping a diary row opens Modifica; +10 g and Salva update the same row.
    func testDiaryRowEditsQuantityWithoutDeleting() {
        continueAfterFailure = false
        let app = XCUIApplication()
        app.launchArguments = ["--visual-test", "--busy-home", "--dark", "--health-week-review", "-AppleLanguages", "(it)", "-AppleLocale", "it_IT"]
        app.launch()
        XCTAssertTrue(app.mainTabBar.buttons["Salute"].waitForExistence(timeout: 20))
        app.mainTabBar.buttons["Salute"].tap()
        let scroll = app.scrollViews["health-detail-scroll"]
        XCTAssertTrue(scroll.waitForExistence(timeout: 10))
        let meal = app.staticTexts["Pasto di prova"]
        let bar = app.buttons["health-add-nutrition"]
        for _ in 0..<8 where !meal.isHittable || (bar.exists && meal.frame.maxY > bar.frame.minY - 4) { scroll.swipeUp(velocity: .slow) }
        XCTAssertTrue(meal.isHittable)
        meal.tap()
        let quantity = app.textFields["food-edit-quantity"]
        XCTAssertTrue(quantity.waitForExistence(timeout: 10))
        XCTAssertEqual(quantity.value as? String, "300")
        XCTAssertFalse(app.buttons["food-edit-save"].isEnabled, "nothing changed yet")
        app.buttons["food-edit-step-plus-10"].tap()
        XCTAssertEqual(quantity.value as? String, "310")
        let shot = XCTAttachment(screenshot: app.screenshot()); shot.name = "Modifica alimento"; shot.lifetime = .keepAlways; add(shot)
        XCTAssertTrue(app.buttons["food-edit-save"].isEnabled)
        app.buttons["food-edit-save"].tap()
        expectation(for: NSPredicate(format: "exists == false"), evaluatedWith: quantity); waitForExpectations(timeout: 10)
        let updated = app.staticTexts.matching(NSPredicate(format: "label CONTAINS %@", "310 g")).firstMatch
        XCTAssertTrue(updated.waitForExistence(timeout: 10), "the same diary row shows the new grams")
        XCTAssertEqual(app.staticTexts.matching(identifier: "Pasto di prova").count, 1, "edited, not duplicated")
    }
}

extension NativeNutritionHistoryUITests {
    func testWorkerCapsulesShowInSupplementsAndUpdateBothGoals() throws {
        continueAfterFailure = false
        let url = try XCTUnwrap(Bundle(for: NativeNutritionHistoryUITests.self)
            .url(forResource: "diary-capsules", withExtension: "json"))
        let app = XCUIApplication()
        app.launchEnvironment["LIFEOS_DIARY_FIXTURE_JSON"] = try String(contentsOf: url, encoding: .utf8)
        app.launchArguments = ["--visual-test", "--busy-home", "--health-week-review",
                               "-lifeos-stats-metrics", "magnesium,potassium",
                               "-AppleLanguages", "(it)", "-AppleLocale", "it_IT"]
        app.launch()
        XCTAssertTrue(app.mainTabBar.buttons["Salute"].waitForExistence(timeout: 20))
        app.mainTabBar.buttons["Salute"].tap()
        let scroll = app.scrollViews["health-detail-scroll"]
        XCTAssertTrue(scroll.waitForExistence(timeout: 10))
        let supplements = app.descendants(matching: .any)["health-diary-supplements"]
        let item = supplements.staticTexts["Mg + K"]
        let bar = app.buttons["health-add-nutrition"]
        for _ in 0..<10 where !item.isHittable || (bar.exists && item.frame.maxY > bar.frame.minY - 4) {
            scroll.swipeUp(velocity: .slow)
        }
        XCTAssertTrue(item.isHittable)
        XCTAssertFalse(app.descendants(matching: .any)["health-diary"].staticTexts["Mg + K"].exists)
        item.tap()
        let quantity = app.textFields["food-edit-quantity"]
        XCTAssertTrue(quantity.waitForExistence(timeout: 8))
        XCTAssertEqual(quantity.value as? String, "2")
        app.buttons["food-edit-step-plus-1"].tap()
        XCTAssertEqual(quantity.value as? String, "3")
        app.buttons["food-edit-save"].tap()
        expectation(for: NSPredicate(format:"exists == false"), evaluatedWith: quantity)
        waitForExpectations(timeout: 10)
        XCTAssertEqual(supplements.staticTexts.matching(identifier: "Mg + K").count, 1)
        let mg = app.buttons["health-progress-magnesium"]
        for _ in 0..<8 where !mg.isHittable { scroll.swipeDown(velocity: .slow) }
        XCTAssertTrue(mg.waitForExistence(timeout: 6))
        XCTAssertTrue(mg.label.contains("30 per cento"))
        XCTAssertTrue(app.buttons["health-progress-potassium"].label.contains("23 per cento"))
    }
}
