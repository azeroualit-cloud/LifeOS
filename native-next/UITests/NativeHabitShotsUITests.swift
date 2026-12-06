import XCTest

/// Screenshots of the habits popup (review material, never asserts). Runs on the build 93 base and on the new code.
final class NativeHabitShotsUITests: XCTestCase {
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
    func testHabits() {
        continueAfterFailure = true
        let app = XCUIApplication()
        app.launchArguments = ["--visual-test", "--busy-home", "--dark", "-AppleLanguages", "(it)", "-AppleLocale", "it_IT"]
        app.launch()
        _ = app.mainTabBar.buttons["Dashboard"].waitForExistence(timeout: 20)
        shot("01 Dashboard", app)
        tap(app.buttons["home-routines"])
        shot("02 Popup Abitudini", app)
        let first = app.buttons.matching(NSPredicate(format: "identifier BEGINSWITH %@", "routine-edit-")).firstMatch
        if tap(first) { shot("03 Modifica abitudine", app) }
        // New code only: the notification switch.
        let toggle = app.switches.firstMatch
        if toggle.waitForExistence(timeout: 5) {
            toggle.coordinate(withNormalizedOffset: CGVector(dx: 0.9, dy: 0.5)).tap()
            shot("04 Notifica attiva con orario", app)
        }
        app.swipeUp(velocity: .slow)
        shot("05 Fondo del popup", app)
    }
}
