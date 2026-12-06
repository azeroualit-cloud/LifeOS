import XCTest

/// Screenshots of «In attesa» in Attività (review material, never asserts). Same file on the old and the new code.
final class NativeWaitingShotsUITests: XCTestCase {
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
    private func close(_ app: XCUIApplication) {
        for label in ["Annulla", "Chiudi", "Fine"] where app.buttons[label].exists && app.buttons[label].isHittable { app.buttons[label].tap(); return }
        app.swipeDown(velocity: .fast)
    }

    func testWaiting() {
        continueAfterFailure = true
        let app = XCUIApplication()
        app.launchArguments = ["--visual-test", "--waiting-list", "--dark", "-AppleLanguages", "(it)", "-AppleLocale", "it_IT"]
        app.launch()
        _ = app.mainTabBar.buttons["Dashboard"].waitForExistence(timeout: 20)
        app.openMainTab("Attività")
        shot("01 Attività con In attesa", app)
        // Drag the first waiting row below the third (new code: drag handles in edit mode are not needed, long press + drag).
        let first = app.buttons["task-open-11"], third = app.buttons["task-open-13"]
        if first.waitForExistence(timeout: 5), third.exists {
            first.press(forDuration: 0.8, thenDragTo: third)
            shot("02 In attesa riordinata", app)
        }
        // Edit form of a waiting task.
        if tap(app.buttons["task-open-12"]) {
            shot("03 Modifica attività in attesa", app)
            app.swipeUp(velocity: .slow)
            shot("04 Modifica, in fondo", app)
            close(app)
        }
        // Add form.
        if tap(app.buttons["primary-add"]) {
            shot("05 Nuova attività", app)
            close(app)
        }
    }
}
