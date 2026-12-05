import XCTest

/// Extra screenshots of popups, forms and sub-pages for the production review. Never asserts anything.
final class NativeProductionShotsUITests: XCTestCase {
    private func launch(_ extra: [String] = []) -> XCUIApplication {
        continueAfterFailure = true
        let app = XCUIApplication()
        app.launchArguments = ["--visual-test", "--busy-home", "--expense-routing", "--demo-diary", "--dark", "-AppleLanguages", "(it)", "-AppleLocale", "it_IT"] + extra
        app.launch()
        _ = app.mainTabBar.buttons["Dashboard"].waitForExistence(timeout: 20)
        return app
    }
    private func shot(_ name: String, _ app: XCUIApplication) {
        Thread.sleep(forTimeInterval: 0.8)
        let image = XCTAttachment(screenshot: app.screenshot())
        image.name = name; image.lifetime = .keepAlways; add(image)
    }
    private func dump(_ name: String, _ app: XCUIApplication) {
        let ids = app.descendants(matching: .any).allElementsBoundByIndex.prefix(400).map { "\($0.elementType.rawValue)|\($0.identifier)|\($0.label)" }
        print("DUMP " + name + "\n" + ids.joined(separator: "\n") + "\nENDDUMP")
    }
    @discardableResult private func tap(_ query: XCUIElement) -> Bool {
        let element = query.firstMatch
        guard element.waitForExistence(timeout: 6) else { return false }
        if element.isHittable { element.tap(); return true }
        element.coordinate(withNormalizedOffset: CGVector(dx: 0.5, dy: 0.5)).tap(); return true
    }
    private func id(_ app: XCUIApplication, _ key: String) -> XCUIElement {
        app.descendants(matching: .any).matching(NSPredicate(format: "identifier == %@ OR label == %@", key, key)).firstMatch
    }
    private func idPrefix(_ app: XCUIApplication, _ prefix: String) -> XCUIElement {
        app.descendants(matching: .any).matching(NSPredicate(format: "identifier BEGINSWITH %@", prefix)).firstMatch
    }
    private func scroll(_ app: XCUIApplication, _ name: String) {
        let view = app.scrollViews.firstMatch.exists ? app.scrollViews.firstMatch : app.collectionViews.firstMatch
        guard view.exists else { return }
        view.swipeUp(velocity: .slow); shot(name, app)
    }
    private func close(_ app: XCUIApplication) {
        if app.keyboards.count > 0, app.buttons["Fine"].exists { app.buttons["Fine"].firstMatch.tap() }
        for label in ["Annulla", "Chiudi", "Fine", "Elimina modifiche"] where app.buttons[label].exists && app.buttons[label].isHittable {
            app.buttons[label].firstMatch.tap()
            if app.buttons["Elimina modifiche"].exists { app.buttons["Elimina modifiche"].tap() }
            return
        }
        let back = app.navigationBars.buttons.firstMatch
        if back.exists && back.isHittable { back.tap(); return }
        app.swipeDown(velocity: .fast)
        if app.buttons["Elimina modifiche"].exists { app.buttons["Elimina modifiche"].tap() }
    }
    /// Opens `key`, takes `name`, optionally scrolls once, closes.
    private func visit(_ app: XCUIApplication, _ key: String, _ name: String, scrolled: Bool = false, byPrefix: Bool = false) {
        let element = byPrefix ? idPrefix(app, key) : id(app, key)
        guard tap(element) else { return }
        shot(name, app)
        if scrolled { scroll(app, name + " sotto") }
        close(app)
    }

    func testAttivita() {
        let app = launch()
        app.openMainTab("Attività")
        shot("A01 Attività", app)
        // edit an existing task
        let row = app.buttons.matching(NSPredicate(format: "identifier BEGINSWITH 'task-open-' OR identifier BEGINSWITH 'task-row-'")).firstMatch
        if tap(row) { shot("A02 Attività modifica", app); scroll(app, "A02b Attività modifica sotto"); close(app) }
        else if tap(app.cells.firstMatch) { shot("A02 Attività modifica", app); scroll(app, "A02b Attività modifica sotto"); close(app) }
        visit(app, "task-category-manage", "A03 Gestisci categorie")
        dump("A01", app)
        if tap(app.buttons["Abitudini"]) { shot("A03b Abitudini", app); dump("A03b", app) }
        for _ in 0..<3 where !app.buttons["habit-add"].isHittable { app.swipeUp(velocity: .slow) }
        visit(app, "habit-add", "A04 Nuova abitudine", scrolled: true)
        visit(app, "habit-open-", "A05 Modifica abitudine", byPrefix: true)
        if tap(app.buttons["Da fare"]) {
            visit(app, "task-waiting-more", "A06 In attesa altro")
        }
        // the + in the header
        if tap(app.navigationBars.buttons.matching(NSPredicate(format: "label == 'Aggiungi' OR label == 'Nuova attività' OR label == 'Nuovo'")).firstMatch) { shot("A06b Nuova attività", app); scroll(app, "A06c Nuova attività sotto"); close(app) }
        visit(app, "task-cart", "A07 Carrello")
        shot("A08 Attività fondo", app)
    }

    func testCalendario() {
        let app = launch()
        app.openMainTab("Calendario")
        shot("B01 Calendario mese", app)
        dump("B01", app)
        visit(app, "Aggiungi evento", "B02 Nuovo evento", scrolled: true)
        visit(app, "toggle-shift-paint", "B03 Pennello turni")
        visit(app, "shift-export-settings", "B04 Esporta turni")
        visit(app, "calendar-hijri", "B05 Calendario hijri")
        if tap(app.buttons["calendar-view-agenda"]) {
            shot("B06 Agenda", app); dump("B06", app)
            visit(app, "Aggiungi evento", "B06a Nuovo evento da agenda", scrolled: true)
            // open the first event of the agenda
            let event = app.buttons.matching(NSPredicate(format: "identifier BEGINSWITH 'calendar-event-' OR identifier BEGINSWITH 'agenda-event-'")).firstMatch
            if tap(event) { shot("B07 Modifica evento", app); scroll(app, "B07b Modifica evento sotto"); close(app) }
            if tap(app.buttons["calendar-private"]) {
                shot("B08 Incontri", app)
                visit(app, "event-types-open", "B09 Tipi di evento", scrolled: true)
                visit(app, "private-add", "B10 Aggiungi incontro")
                close(app)
            }
        }
        if tap(app.buttons["calendar-today"]) { shot("B11 Oggi", app) }
    }

    func testSalute() {
        let app = launch()
        app.openMainTab("Salute")
        shot("C01 Salute", app); dump("C01", app)
        visit(app, "health-add-weight", "C02 Aggiungi peso", scrolled: true)
        visit(app, "quick-nutrition-open", "C03 Aggiunta rapida", scrolled: true)
        for _ in 0..<4 where !app.buttons["health-edit-goals"].isHittable { app.swipeUp(velocity: .slow) }
        visit(app, "health-edit-goals", "C04 Modifica obiettivi", scrolled: true)
        dump("C04", app)
        visit(app, "health-calories-goals", "C05 Obiettivi calorie")
        visit(app, "health-method-disclosure", "C06 Metodo")
        visit(app, "health-diary-copy-yesterday", "C07 Copia ieri")
        let diary = idPrefix(app, "health-diary-edit-")
        if tap(diary) { shot("C08 Modifica alimento", app); scroll(app, "C08b Modifica alimento sotto"); close(app) }
        app.openHealthStats()
        shot("C09 Obiettivi e statistiche", app)
        scroll(app, "C10 Obiettivi e statistiche sotto"); scroll(app, "C11 Obiettivi e statistiche fondo")
        close(app)
        // personal food + supplement forms from the quick add
        if tap(app.buttons["health-add-nutrition"]) {
            shot("C12 Aggiungi alimento", app)
            if tap(app.buttons["generic-food-create"]) { shot("C13 Nuovo alimento personale", app); scroll(app, "C13b Nuovo alimento sotto"); close(app) }
            if tap(app.buttons["food-quick-manual"]) { shot("C14 Inserimento manuale", app); close(app) }
            close(app)
        }
        for _ in 0..<6 where !app.buttons["health-micronutrients"].isHittable { app.swipeUp(velocity: .slow) }
        visit(app, "micronutrient-reorder", "C15 Riordina micronutrienti")
        visit(app, "micronutrient-period", "C16 Periodo micronutrienti")
    }

    func testBloom() {
        let app = launch()
        app.openMainTab("Bloom")
        shot("D01 Bloom", app); dump("D01", app)
        visit(app, "Nuova nota", "D02 Nuova nota", scrolled: true)
        visit(app, "bloom-filters", "D03 Filtri Bloom")
        visit(app, "bloom-layout", "D04 Vista Bloom")
        visit(app, "bloom-select", "D05 Selezione")
        if tap(app.buttons.matching(NSPredicate(format: "label == 'ellipsis' OR identifier == 'bloom-archive-menu'")).firstMatch) {
            shot("D06 Menu archivio", app)
            app.tap()
        }
        visit(app, "bloom-manage-categories", "D07 Categorie Bloom")
        // open the first note
        let card = app.descendants(matching: .any).matching(NSPredicate(format: "identifier BEGINSWITH 'bloom-card-' OR identifier BEGINSWITH 'bloom-item-' OR identifier == 'bloom-place-card' OR identifier == 'bloom-rediscover-card'")).firstMatch
        if tap(card) { shot("D08 Dettaglio nota", app); scroll(app, "D08b Dettaglio sotto"); close(app) }
        if tap(app.buttons["bloom-section-map"]) {
            shot("D09 Mappa", app)
            visit(app, "bloom-place-card", "D10 Luogo", scrolled: true)
            visit(app, "bloom-pin-names", "D11 Nomi pin")
        }
    }

    func testFinanza() {
        let app = launch()
        app.openOtherDestination("Finanza")
        shot("E01 Finanza", app); dump("E01", app)
        visit(app, "finance-hide-amounts", "E02 Importi nascosti")
        visit(app, "finance-hide-amounts", "E02b Importi mostrati")
        visit(app, "finance-trade-republic-toggle", "E03 Trade Republic")
        visit(app, "finance-salary-detail", "E04 Dettaglio stipendio", scrolled: true)
        visit(app, "finance-salary-map", "E05 Mappa stipendio", scrolled: true)
        visit(app, "finance-month", "E06 Mese")
        if tap(app.buttons["all-movements"]) {
            shot("E07 Movimenti", app); dump("E07", app)
            let m = idPrefix(app, "movement-row-")
            if tap(m) { shot("E08 Modifica movimento", app); scroll(app, "E08b Modifica movimento sotto"); close(app) }
            else if tap(app.cells.element(boundBy: 2)) { shot("E08 Modifica movimento", app); scroll(app, "E08b Modifica movimento sotto"); close(app) }
            visit(app, "movements-search", "E09 Cerca movimenti")
            close(app)
        }
        if tap(app.buttons["Piani"]) { shot("E09b Piani", app); dump("E09b", app); visit(app, "plans-add", "E09c Nuovo piano da Piani", scrolled: true); close(app) }
        if tap(app.buttons["finance-budget"]) {
            shot("E10 Budget", app); dump("E10", app)
            visit(app, "plans-add", "E11 Nuovo piano", scrolled: true)
            visit(app, "plans-info", "E12 Info piani")
            visit(app, "plans-map-add", "E13 Aggiungi dalla mappa")
            let plan = idPrefix(app, "plan-row-")
            if tap(plan) {
                shot("E14 Dettaglio piano", app); scroll(app, "E14b Dettaglio piano sotto")
                visit(app, "plan-edit", "E15 Modifica piano", scrolled: true)
                visit(app, "plan-rename", "E16 Rinomina piano")
                visit(app, "plan-record-payment", "E17 Registra pagamento", scrolled: true)
                close(app)
            }
        }
    }

    func testDashboardImpostazioni() {
        let app = launch()
        shot("F01 Dashboard", app); dump("F01", app)
        if tap(app.buttons["Impostazioni"]) {
            shot("F10 Impostazioni", app); dump("F10", app)
            scroll(app, "F11 Impostazioni sotto"); scroll(app, "F12 Impostazioni fondo")
            visit(app, "settings-online-data", "F13 Dati online", scrolled: true)
            visit(app, "settings-full-backup", "F14 Backup completo")
            close(app)
        }
        for key in ["home-health-detail", "home-nutrition", "home-focus", "home-checklist", "home-today", "home-bloom", "home-calendar", "home-next-shift", "home-health-add-weight"] {
            app.terminate(); app.launch()
            _ = app.mainTabBar.buttons["Dashboard"].waitForExistence(timeout: 20)
            let scrollView = app.scrollViews["dashboard-scroll"]
            for _ in 0..<10 where !app.buttons[key].isHittable && scrollView.exists { scrollView.swipeUp(velocity: .slow) }
            if app.buttons[key].isHittable {
                app.buttons[key].tap(); shot("F02 " + key, app); scroll(app, "F02 " + key + " sotto")
            }
        }
    }
}
