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
        // Recovery plan inside a movement (demo row «Divano anticipato»).
        if app.buttons["all-movements"].firstMatch.waitForExistence(timeout: 10) {
            app.buttons["all-movements"].firstMatch.tap()
            if app.staticTexts["Divano anticipato"].firstMatch.waitForExistence(timeout: 8) {
                shot("04 Movimenti con spesa anticipata", app)
                app.staticTexts["Divano anticipato"].firstMatch.tap()
                if app.staticTexts["Piano di recupero"].firstMatch.waitForExistence(timeout: 8) || app.buttons["recovery-off"].waitForExistence(timeout: 3) {
                    shot("05 Modifica movimento", app)
                    app.swipeUp(); shot("06 Piano di recupero", app)
                }
            }
            app.terminate(); app.launch()
            _ = app.mainTabBar.buttons["Dashboard"].waitForExistence(timeout: 20)
            app.openOtherDestination("Finanza")
        }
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
}
