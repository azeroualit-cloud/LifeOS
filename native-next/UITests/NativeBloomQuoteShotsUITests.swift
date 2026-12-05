import XCTest

/// Screenshots of Bloom (review material, never asserts): from the tab bar, from the Dashboard, with title-only notes.
final class NativeBloomQuoteShotsUITests: XCTestCase {
    private func launch(_ extra: [String]) -> XCUIApplication {
        continueAfterFailure = true
        let app = XCUIApplication()
        app.launchArguments = ["--visual-test", "--dark", "-AppleLanguages", "(it)", "-AppleLocale", "it_IT", "-lifeos.bloom.library.layout", "grid"] + extra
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
    func testBloomFromDashboardAndTab() {
        let app = launch(["--busy-home"])
        if tap(app.buttons["home-bloom"]) {
            shot("01 Bloom dalla Dashboard", app)
            if tap(app.buttons["bloom-archive-menu"]) { shot("02 Menu archivio", app); app.swipeDown(velocity: .fast) }
            if tap(app.buttons["floating-add"]) { shot("03 Nuova nota dalla Dashboard", app) }
        }
    }
    func testBloomTabQuotes() {
        let app = launch(["--bloom-grid-fixture", "--bloom-quotes"])
        app.openMainTab("Bloom")
        shot("04 Bloom griglia con citazioni", app)
        if tap(app.buttons["floating-layout"]) { shot("05 Bloom elenco con citazioni", app) }
        _ = tap(app.staticTexts["La semplicità è la sofisticazione suprema."])
        shot("06 Dettaglio citazione", app)
    }
}
