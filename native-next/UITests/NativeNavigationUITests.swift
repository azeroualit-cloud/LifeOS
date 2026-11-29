import XCTest

final class NativeNavigationUITests: XCTestCase {
    private let destinations = ["Dashboard", "Attività", "Calendario", "Salute", "Bloom"]

    private func launch(large: Bool = false) -> XCUIApplication {
        continueAfterFailure = false
        let app = XCUIApplication()
        app.launchArguments = ["--visual-test", "--busy-home", "--dark", "-AppleLanguages", "(it)", "-AppleLocale", "it_IT"] + (large ? ["--large-text"] : [])
        app.launch()
        XCTAssertTrue(app.mainTabBar.waitForExistence(timeout: 15))
        return app
    }

    private func assertSixVisibleTargets(_ app: XCUIApplication, file: StaticString = #filePath, line: UInt = #line) {
        XCTAssertEqual(app.mainTabBar.buttons.count, 5, file: file, line: line)
        XCTAssertFalse(app.mainTabBar.buttons["Finanza"].exists, file: file, line: line)
        XCTAssertFalse(app.mainTabBar.buttons["Altro"].exists, file: file, line: line)
        XCTAssertFalse(app.mainTabBar.buttons["More"].exists, file: file, line: line)
        let appFrame = app.frame
        var previousX = -CGFloat.infinity
        for title in destinations {
            let button = app.mainTabButton(title)
            XCTAssertTrue(button.exists && button.isHittable, title, file: file, line: line)
            let buttonFrame = button.frame
            XCTAssertGreaterThanOrEqual(buttonFrame.width.rounded(), 44, title, file: file, line: line)
            XCTAssertGreaterThanOrEqual(buttonFrame.height.rounded(), 44, title, file: file, line: line)
            XCTAssertGreaterThan(buttonFrame.midX, previousX, title, file: file, line: line)
            XCTAssertGreaterThanOrEqual(buttonFrame.minX, appFrame.minX, title, file: file, line: line)
            XCTAssertLessThanOrEqual(buttonFrame.maxX, appFrame.maxX, title, file: file, line: line)
            previousX = buttonFrame.midX
        }
    }

    func testSixVisibleTabsPreserveCalendarFinanceAndDashboardStacks() {
        let app = launch()
        assertSixVisibleTargets(app)
        capture("Cinque destinazioni Liquid Glass senza Altro")

        app.openMainTab("Calendario")
        XCTAssertTrue(app.scrollViews["calendar-scroll"].waitForExistence(timeout: 15))
        let paint = app.buttons["toggle-shift-paint"]
        XCTAssertTrue(paint.waitForExistence(timeout: 10))
        XCTAssertEqual(paint.label, "Dipingi turni")
        paint.tap()
        XCTAssertTrue(app.scrollViews["shift-brush-scroll"].waitForExistence(timeout: 10))
        XCTAssertEqual(paint.label, "Fine")
        capture("Calendario e nuova icona turni")
        app.openMainTab("Salute")
        XCTAssertTrue(app.scrollViews["health-detail-scroll"].waitForExistence(timeout: 10))
        app.openMainTab("Calendario")
        XCTAssertTrue(app.scrollViews["shift-brush-scroll"].waitForExistence(timeout: 10), "Switching tabs preserves the calendar editing state")
        paint.tap()
        app.openMainTab("Dashboard") // TITLES-MIXED-97: the Calendario tab has no «indietro»
        XCTAssertTrue(app.isMainTabSelected("Dashboard"))

        // Finance has no bar entry: it opens from its Dashboard card.
        app.openOtherDestination("Finanza")
        XCTAssertTrue(app.scrollViews["finance-scroll"].waitForExistence(timeout: 10))
        let month = app.buttons["finance-month"]
        let original = month.label
        app.buttons["finance-month-next"].tap() // FINANCE-MONTH-ONE-TAP-97
        let changed = XCTNSPredicateExpectation(predicate: NSPredicate(format: "label != %@", original), object: month)
        XCTAssertEqual(XCTWaiter.wait(for: [changed], timeout: 10), .completed)
        let nextMonth = month.label
        capture("Finanza dalla scheda in Dashboard")
        app.openMainTab("Bloom")
        XCTAssertTrue(app.navigationBars["Bloom"].waitForExistence(timeout: 10))
        app.openMainTab("Dashboard")
        XCTAssertTrue(app.scrollViews["finance-scroll"].waitForExistence(timeout: 10), "The dashboard stack keeps Finance open across a tab switch")
        XCTAssertEqual(month.label, nextMonth, "Switching tabs preserves the finance month")
        app.buttons["other-back"].tap()
        XCTAssertTrue(app.scrollViews["dashboard-scroll"].waitForExistence(timeout: 10))
        XCTAssertTrue(app.isMainTabSelected("Dashboard"))

        let calendar = app.buttons["home-calendar"]
        XCTAssertTrue(calendar.waitForExistence(timeout: 10))
        calendar.tap()
        XCTAssertTrue(app.scrollViews["calendar-scroll"].waitForExistence(timeout: 10))
        app.openMainTab("Attività")
        XCTAssertTrue(app.navigationBars["Attività"].waitForExistence(timeout: 10))
        XCTAssertTrue(app.buttons["primary-add"].isHittable)
        app.openMainTab("Dashboard")
        XCTAssertTrue(app.scrollViews["calendar-scroll"].waitForExistence(timeout: 10), "The dashboard stack survives a tab switch")
        app.openMainTab("Dashboard")
        XCTAssertTrue(app.scrollViews["dashboard-scroll"].waitForExistence(timeout: 10), "Reselecting Dashboard returns to its root")
        assertSixVisibleTargets(app)
    }

    func testSixVisibleTabsWithLargeTextAndKeyboard() {
        let app = launch(large: true)
        assertSixVisibleTargets(app)
        capture("Cinque destinazioni con testo grande")
        for title in ["Attività", "Calendario", "Salute", "Bloom", "Dashboard"] {
            app.openMainTab(title)
            XCTAssertTrue(app.isMainTabSelected(title))
            assertSixVisibleTargets(app)
        }
        app.openMainTab("Bloom")
        let search = app.searchFields.firstMatch
        XCTAssertTrue(search.waitForExistence(timeout: 10))
        for _ in 0..<4 where !search.isHittable { app.scrollViews["bloom-library-scroll"].swipeDown(velocity: .slow) }
        XCTAssertTrue(search.isHittable)
        search.tap()
        XCTAssertTrue(app.keyboards.firstMatch.waitForExistence(timeout: 10))
        // System tab bar (build 92): it may stay in the hierarchy, but under the keyboard.
        let keyboard = app.keyboards.firstMatch
        let notCovering = XCTNSPredicateExpectation(predicate: NSPredicate { _, _ in
            !app.mainTabBar.exists || app.mainTabBar.frame.minY >= keyboard.frame.minY - 1 || !app.mainTabBar.isHittable
        }, object: nil)
        XCTAssertEqual(XCTWaiter.wait(for: [notCovering], timeout: 10), .completed, "The navigation bar should not cover the keyboard")
        capture("Ricerca Bloom e tastiera senza barra sovrapposta")
        // The captured hierarchy puts the native "chiudi" button in a sibling
        // branch beside the SearchField. Match its exact label at app scope.
        let close = app.buttons.matching(NSPredicate(format: "label IN %@", ["chiudi", "Chiudi", "Close"])).firstMatch
        XCTAssertTrue(close.waitForExistence(timeout: 10))
        XCTAssertTrue(close.isHittable)
        close.tap()
        XCTAssertTrue(app.mainTabBar.waitForExistence(timeout: 10))
        let restored = XCTNSPredicateExpectation(predicate: NSPredicate(format: "exists == true AND hittable == true"), object: app.mainTabButton("Dashboard"))
        XCTAssertEqual(XCTWaiter.wait(for: [restored], timeout: 10), .completed, "Closing search must restore an interactive navigation bar")
        assertSixVisibleTargets(app)
        capture("Barra ripristinata dopo la tastiera")
    }

    private func capture(_ name: String) {
        let attachment = XCTAttachment(screenshot: XCUIScreen.main.screenshot())
        attachment.name = name
        attachment.lifetime = .keepAlways
        add(attachment)
    }
}
