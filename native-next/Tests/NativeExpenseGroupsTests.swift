import XCTest
@testable import LifeOSProbe

final class NativeExpenseGroupsTests: XCTestCase {
    func testGroupsKeepOrderAndPlaceEveryChoice() {
        let grouped = NativeExpenseGroups.grouped(["Altro", "Benzina", "Gas", "Alimentari", "Nuova voce"])
        XCTAssertEqual(grouped.map(\.group), ["Casa", "Cibo", "Spostamenti", "Altro"])
        XCTAssertEqual(grouped.last?.items, ["Altro", "Nuova voce"])
        XCTAssertEqual(NativeExpenseGroups.label("Benzina"), "Spostamenti · Benzina")
        XCTAssertEqual(NativeExpenseGroups.label("Abbonamenti"), "Abbonamenti")
    }
    /// IPA-102 (CAT-SORT-2026-12-07): short names, areas and the shop-name suggestion, same as the site.
    func testFinalTreeShortNamesAndGuess() {
        XCTAssertEqual(NativeCategoryTree.areas.map(\.area), ["Casa", "Cibo", "Spostamenti", "Shopping", "Abbonamenti", "Salute e cura", "Tempo libero", "Altro"])
        XCTAssertEqual(NativeCategoryTree.label("Elettricità"), "Luce")
        XCTAssertEqual(NativeCategoryTree.label("Mezzi"), "Trasporti")
        XCTAssertEqual(NativeCategoryTree.area("Mezzi"), "Spostamenti")
        XCTAssertEqual(NativeCategoryTree.area("Palestra"), "Salute e cura")
        XCTAssertEqual(NativeCategoryTree.area("Utenze"), "Casa")
        XCTAssertEqual(NativeCategoryTree.fullLabel("Alimentari"), "Cibo · Spesa")
        XCTAssertEqual(NativeCategoryTree.guess("Esso Pontedera"), "Benzina")
        XCTAssertEqual(NativeCategoryTree.guess("Bolt"), "Mezzi")
        XCTAssertEqual(NativeCategoryTree.guess("Esselunga"), "Alimentari")
        XCTAssertNil(NativeCategoryTree.guess("Pippo"))
    }
}
