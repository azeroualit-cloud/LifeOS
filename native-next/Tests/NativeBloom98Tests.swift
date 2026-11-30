import XCTest
@testable import LifeOSProbe

/// BLOOM-SHARE-98, BLOOM-MAP-PINS-98, MICRO-FULL-NO-LIST-98.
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

    func testPinStylePlaceOverridesTypeAndResets() {
        let defaults = UserDefaults(suiteName: "pins-" + UUID().uuidString)!
        XCTAssertEqual(NativeBloomPinStyles.style(kind: .restaurant, placeID: "p1", defaults: defaults), NativeBloomPinStyles.defaultStyle(.restaurant))
        NativeBloomPinStyles.save(NativeBloomPinStyle(color: "#137333", symbol: "leaf.fill"), kind: .restaurant, placeID: nil, defaults: defaults)
        XCTAssertEqual(NativeBloomPinStyles.style(kind: .restaurant, placeID: "p1", defaults: defaults).symbol, "leaf.fill")
        NativeBloomPinStyles.save(NativeBloomPinStyle(color: "#1a5fc9", symbol: nil), kind: .restaurant, placeID: "p1", defaults: defaults)
        XCTAssertEqual(NativeBloomPinStyles.style(kind: .restaurant, placeID: "p1", defaults: defaults).color, "#1a5fc9")
        XCTAssertEqual(NativeBloomPinStyles.style(kind: .restaurant, placeID: "p2", defaults: defaults).color, "#137333")
        NativeBloomPinStyles.save(nil, kind: .restaurant, placeID: "p1", defaults: defaults)
        XCTAssertEqual(NativeBloomPinStyles.style(kind: .restaurant, placeID: "p1", defaults: defaults).symbol, "leaf.fill")
    }

    func testEveryTrackedMicronutrientSitsInExactlyOneGroup() {
        let grouped = NativeMicronutrientScreen.groups.flatMap(\.1)
        XCTAssertEqual(Set(grouped), Set(NativeTrackedNutrient.tracked))
        XCTAssertEqual(grouped.count, Set(grouped).count)
        XCTAssertEqual(NativeMicronutrientScreen.shortTitle(.vitaminB12), "B12")
        XCTAssertEqual(NativeMicronutrientScreen.shortTitle(.zinc), "Zinco")
    }
}
