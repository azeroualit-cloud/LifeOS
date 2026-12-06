import XCTest

/// Screenshots of Nuovo piano (review material, never asserts): pay side, keep side, a pay kind selected.
final class NativeFinanceShotsUITests: XCTestCase {
    private func shot(_ name: String, _ app: XCUIApplication) {
        Thread.sleep(forTimeInterval: 1.0)
        let image = XCTAttachment(screenshot: app.screenshot())
        image.name = name; image.lifetime = .keepAlways; add(image)
    }
    func testNewPlan() {
        continueAfterFailure = true
        let app = XCUIApplication()
        app.launchArguments = ["--visual-test", "--dark", "-AppleLanguages", "(it)", "-AppleLocale", "it_IT"]
        app.launch()
        _ = app.mainTabBar.buttons["Dashboard"].waitForExistence(timeout: 20)
        app.openOtherDestination("Finanza")
        guard app.buttons["finance-budget"].waitForExistence(timeout: 10) else { return }
        app.buttons["finance-budget"].tap()
        guard app.buttons["plans-add"].waitForExistence(timeout: 10) else { return }
        app.buttons["plans-add"].tap()
        guard app.buttons["plan-purpose-keep"].waitForExistence(timeout: 10) else { shot("00 Nuovo piano (non trovato)", app); return }
        shot("01 Nuovo piano, mettere da parte", app)
        app.buttons["plan-purpose-pay"].tap()
        shot("02 Nuovo piano, pagare", app)
        if app.buttons["plan-kind-recovery"].waitForExistence(timeout: 5) { app.buttons["plan-kind-recovery"].tap(); shot("03 Nuovo piano, rateizza", app) }
    }

    /// Recovery plan inside a movement (demo row «Divano anticipato»).
    func testRecoveryPlan() {
        continueAfterFailure = true
        let app = XCUIApplication()
        app.launchArguments = ["--visual-test", "--dark", "-AppleLanguages", "(it)", "-AppleLocale", "it_IT"]
        app.launch()
        _ = app.mainTabBar.buttons["Dashboard"].waitForExistence(timeout: 20)
        app.openOtherDestination("Finanza")
        shot("10 Finanza", app)
        let all = app.buttons["all-movements"].firstMatch
        guard all.waitForExistence(timeout: 10) else { return }
        all.tap()
        shot("11 Movimenti", app)
        let row = app.staticTexts["Divano anticipato"].firstMatch
        guard row.waitForExistence(timeout: 8) else { return }
        row.tap()
        shot("12 Modifica movimento", app)
        app.swipeUp(); shot("13 Piano di recupero", app)
        // Typing digit by digit must not be capped on the way: 1, 9, 97 stay as typed (spent 97).
        let field = app.textFields["recovery-amount"]
        if field.waitForExistence(timeout: 5) {
            field.coordinate(withNormalizedOffset: CGVector(dx: 0.97, dy: 0.5)).tap() // caret at the end
            if let text = field.value as? String, !text.isEmpty {
                field.typeText(String(repeating: XCUIKeyboardKey.delete.rawValue, count: text.count))
            }
            field.typeText("1"); XCTAssertEqual(field.value as? String, "1")
            field.typeText("9"); XCTAssertEqual(field.value as? String, "19")
            field.typeText("7")
            XCTAssertEqual(field.value as? String, "197", "no cap while typing")
            shot("14 Recupero digitato oltre la spesa", app)
        }
    }
}
