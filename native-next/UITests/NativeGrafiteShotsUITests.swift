import XCTest

/// Screenshots of every main tab (review material, never asserts). Same file runs on the IPA 100 base and on the Grafite code.
final class NativeGrafiteShotsUITests: XCTestCase {
    func testTabs() {
        continueAfterFailure = true
        let app = XCUIApplication()
        app.launchArguments = ["--visual-test", "--busy-home", "--demo-diary", "--dark", "-AppleLanguages", "(it)", "-AppleLocale", "it_IT"]
        app.launch()
        _ = app.mainTabBar.buttons["Dashboard"].waitForExistence(timeout: 20)
        for (index, name) in ["Dashboard", "Attività", "Calendario", "Salute", "Finanza", "Bloom"].enumerated() {
            let button = app.mainTabBar.buttons[name]
            guard button.waitForExistence(timeout: 4) else { continue }
            button.tap()
            Thread.sleep(forTimeInterval: 1.5)
            let image = XCTAttachment(screenshot: app.screenshot())
            image.name = "0\(index + 1) " + name; image.lifetime = .keepAlways; add(image)
        }
    }
}
