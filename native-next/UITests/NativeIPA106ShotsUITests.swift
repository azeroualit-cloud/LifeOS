import XCTest

/// IPA 106 review material (never asserts): Impostazioni > Dati with the Apple Salute row (HEALTH-SYNC-106).
/// `--health-sync-demo` fills the row with a finished sync; IPA 105 ignores it and shows the screen without the row.
final class NativeIPA106ShotsUITests: XCTestCase {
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

    func testHealthSyncRow() {
        continueAfterFailure = true
        let app = XCUIApplication()
        app.launchArguments = ["--visual-test", "--busy-home", "--dark", "--health-sync-demo", "-AppleLanguages", "(it)", "-AppleLocale", "it_IT"]
        app.launch()
        _ = app.buttons["Impostazioni"].waitForExistence(timeout: 20)
        tap(app.buttons["Impostazioni"])
        shot("01 Impostazioni", app)
        if !tap(app.buttons["settings-online-data"]) { tap(app.staticTexts["Dati sul server"]) }
        shot("02 Dati, riga Apple Salute", app)
    }
}
