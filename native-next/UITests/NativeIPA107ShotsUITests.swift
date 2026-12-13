import XCTest

/// IPA 107 review material (never asserts): the Calorie detail with the finger held on a bar (CHART-SCRUB-107;
/// `--chart-scrub-demo` keeps the value above the bar as while dragging), week and year.
final class NativeIPA107ShotsUITests: XCTestCase {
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

    func testChartScrub() {
        continueAfterFailure = true
        let app = XCUIApplication()
        app.launchArguments = ["--visual-test", "--busy-home", "--demo-diary", "--dark", "--chart-scrub-demo", "-AppleLanguages", "(it)", "-AppleLocale", "it_IT"]
        app.launch()
        _ = app.mainTabBar.buttons["Salute"].waitForExistence(timeout: 20)
        app.mainTabBar.buttons["Salute"].tap()
        let calories = app.buttons["health-calories-goals"], surface = app.scrollViews["health-detail-scroll"]
        _ = calories.waitForExistence(timeout: 10)
        for _ in 0..<6 where !calories.isHittable { surface.swipeDown(velocity: .fast) }
        tap(calories)
        shot("01 Calorie, settimana, dito su una barra", app)
        if tap(app.buttons["stats-detail-period-6M"]) { shot("02 Calorie, 6 mesi, dito su una settimana", app) }
        if tap(app.buttons["stats-detail-period-A"]) { shot("03 Calorie, anno, dito su una settimana", app) }
    }
}
