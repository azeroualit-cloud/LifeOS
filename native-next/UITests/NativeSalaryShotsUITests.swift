import XCTest

/// Screenshots of Finanza «Dove va lo stipendio» (review material, never asserts). Same file runs on the base and on the new code.
final class NativeSalaryShotsUITests: XCTestCase {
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
    func testSalaryMap() {
        continueAfterFailure = true
        let app = XCUIApplication()
        app.launchArguments = ["--visual-test", "--busy-home", "--demo-diary", "--dark", "-AppleLanguages", "(it)", "-AppleLocale", "it_IT"]
        app.launch()
        _ = app.mainTabBar.buttons["Dashboard"].waitForExistence(timeout: 20)
        app.openOtherDestination("Finanza")
        shot("01 Finanza", app)
        var tries = 0
        while !app.otherElements["finance-salary-map"].isHittable && tries < 6 { app.swipeUp(); tries += 1 }
        app.swipeUp()
        shot("02 Dove va lo stipendio", app)
        for (i, name) in ["Utenze", "Spese rateizzate", "Impegni del mese", "Messo da parte", "Speso", "Libero"].enumerated() {
            if tap(app.buttons["finance-salary-tile-" + name]) {
                shot("0\(3 + i) Gruppo " + name, app)
                if app.buttons["Fine"].waitForExistence(timeout: 3) { app.buttons["Fine"].firstMatch.tap() }
            }
        }
    }
}
