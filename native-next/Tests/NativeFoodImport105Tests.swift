import XCTest
@testable import LifeOSProbe

/// FOOD-IMPORT-APP-105: the AI answer of the site's «Importa» works in the app, without duplicates.
@MainActor final class NativeFoodImport105Tests: XCTestCase {
    func testParsesFencedArrayAndSingleObject() throws {
        let fenced = "Ecco:\n```json\n[{\"name\": \"Succo di ananas\", \"family\": \"drink\", \"basis\": \"ml\", \"kcal\": 48, \"protein\": 0.4, \"carbs\": 11, \"fat\": 0}]\n```\nFine."
        XCTAssertEqual(try NativeFoodImport.parse(fenced).map { $0.text("name") }, ["Succo di ananas"])
        XCTAssertEqual(try NativeFoodImport.parse("{\"name\": \"Avena\", \"kcal\": 370}").count, 1)
        XCTAssertThrowsError(try NativeFoodImport.parse("niente json qui"))
    }
    func testSkipsNamesAlreadyPresentOrRepeated() throws {
        let rows = try NativeFoodImport.parse("[{\"name\": \"avena\", \"kcal\": 370, \"protein\": 13, \"carbs\": 60, \"fat\": 7}, {\"name\": \"Succo di ananas\", \"family\": \"drink\", \"basis\": \"ml\", \"kcal\": 48, \"protein\": 0.4, \"carbs\": 11, \"fat\": 0}, {\"name\": \"Succo di Ananas\", \"kcal\": 48}]")
        let result = NativeFoodImport.foods(rows, existing: ["Avena"])
        XCTAssertEqual(result.added.map(\.name), ["Succo di ananas"])
        XCTAssertEqual(result.skipped, ["avena", "Succo di Ananas"])
        XCTAssertEqual(result.added.first?.family, .drink)
        XCTAssertEqual(result.added.first?.measurementBasis, "ml")
        XCTAssertEqual(result.added.first?.calories, 48)
    }
    func testPromptListsExistingNamesAndAsksGenericNames() {
        let text = NativeFoodImport.prompt(existing: ["Riso", "Avena", "Riso"])
        XCTAssertTrue(text.contains("Alimenti già presenti: Avena; Riso."))
        XCTAssertTrue(text.contains("senza marca, negozio"))
    }
    func testSimilarNamesWarnBeforeAdding() {
        let names = ["Succo di ananas", "Petto di pollo", "Riso"]
        XCTAssertEqual(NativeFoodImport.similar("Ananas succo", in: names), ["Succo di ananas"])
        XCTAssertEqual(NativeFoodImport.similar("succo ananas Coop", in: names), ["Succo di ananas"])
        XCTAssertEqual(NativeFoodImport.similar("Petto di pollo cotto", in: names), ["Petto di pollo"])
        XCTAssertEqual(NativeFoodImport.similar("Avena", in: names), [])
    }
}
