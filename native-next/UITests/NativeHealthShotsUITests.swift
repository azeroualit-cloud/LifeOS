import XCTest

/// Screenshots of Salute and of the add-food sheet (review material, never asserts).
final class NativeHealthShotsUITests: XCTestCase {
    private func shot(_ app: XCUIApplication, _ name: String) {
        let image = XCTAttachment(screenshot: app.screenshot())
        image.name = name; image.lifetime = .keepAlways; add(image)
    }
    func testHealth() {
        continueAfterFailure = true
        let app = XCUIApplication()
        app.launchArguments = ["--visual-test", "--busy-home", "--demo-diary", "--dark", "-AppleLanguages", "(it)", "-AppleLocale", "it_IT"]
        app.launch()
        _ = app.mainTabBar.buttons["Salute"].waitForExistence(timeout: 20)
        app.mainTabBar.buttons["Salute"].tap()
        Thread.sleep(forTimeInterval: 1.5)
        shot(app, "01 Salute")
        let scroll = app.scrollViews.firstMatch
        scroll.swipeUp(); Thread.sleep(forTimeInterval: 0.8)
        shot(app, "02 Salute giu")
        scroll.swipeUp(); Thread.sleep(forTimeInterval: 0.8)
        shot(app, "03 Salute diario")
        let sections = app.buttons["health-open-stats"]
        if sections.waitForExistence(timeout: 3) { sections.tap(); Thread.sleep(forTimeInterval: 1.2); shot(app, "04 Obiettivi e statistiche"); app.navigationBars.buttons.firstMatch.tap() }
        let add = app.buttons["health-add-nutrition"]
        for _ in 0..<4 where !add.isHittable { app.scrollViews.firstMatch.swipeDown() }
        if add.waitForExistence(timeout: 3) { add.tap(); Thread.sleep(forTimeInterval: 1.5); shot(app, "05 Aggiungi alimento") }
        let plus = app.buttons.matching(NSPredicate(format: "identifier BEGINSWITH 'generic-food-add-'")).firstMatch
        if plus.waitForExistence(timeout: 5) {
            plus.tap(); Thread.sleep(forTimeInterval: 2)
            shot(app, "06 Scheda quantita")
            app.swipeUp(); Thread.sleep(forTimeInterval: 0.8)
            shot(app, "07 Scheda quantita giu")
        }
    }
}
