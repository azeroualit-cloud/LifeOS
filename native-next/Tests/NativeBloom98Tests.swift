import XCTest
@testable import LifeOSProbe

/// BLOOM-SHARE-98, MICRO-FULL-NO-LIST-98.
final class NativeBloom98Tests: XCTestCase {
    private func folder() throws -> URL {
        let url = FileManager.default.temporaryDirectory.appendingPathComponent("share-inbox-" + UUID().uuidString)
        try FileManager.default.createDirectory(at: url, withIntermediateDirectories: true)
        return url
    }

    func testShareInboxKeepsItemsUntilTheAppHasSavedThem() throws {
        let root = try folder()
        let first = LifeOSBloomShareItem(id: UUID(), date: Date(), title: "Ricetta", url: "https://example.com/a", text: nil, note: "da provare", categoryID: nil, placeName: nil)
        let second = LifeOSBloomShareItem(id: UUID(), date: Date(), title: "Trattoria", url: nil, text: "testo", note: nil, categoryID: "c1", placeName: "Firenze")
        try LifeOSBloomShareInbox.append(first, in: root)
        try LifeOSBloomShareInbox.append(second, in: root)
        XCTAssertEqual(LifeOSBloomShareInbox.pending(in: root), [first, second])
        LifeOSBloomShareInbox.remove([first.id], in: root)
        XCTAssertEqual(LifeOSBloomShareInbox.pending(in: root), [second])
    }

    func testShareCategoriesRoundTrip() throws {
        let root = try folder()
        let categories = [LifeOSBloomShareCategory(id: "a", name: "Ricette"), LifeOSBloomShareCategory(id: "b", name: "Viaggi")]
        LifeOSBloomShareInbox.publish(categories: categories, in: root)
        XCTAssertEqual(LifeOSBloomShareInbox.categories(in: root), categories)
    }

    func testEveryTrackedMicronutrientSitsInExactlyOneGroup() {
        let grouped = NativeMicronutrientScreen.groups.flatMap(\.1)
        XCTAssertEqual(Set(grouped), Set(NativeTrackedNutrient.tracked))
        XCTAssertEqual(grouped.count, Set(grouped).count)
        XCTAssertEqual(NativeMicronutrientScreen.shortTitle(.vitaminB12), "B12")
        XCTAssertEqual(NativeMicronutrientScreen.shortTitle(.zinc), "Zinco")
    }
}
