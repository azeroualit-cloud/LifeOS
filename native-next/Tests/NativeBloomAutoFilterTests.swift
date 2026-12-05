import XCTest
@testable import LifeOSProbe

final class NativeBloomAutoFilterTests: XCTestCase {
    private func link(_ url: String) -> Record { ["id": .string(UUID().uuidString), "kind": .string("link"), "urlString": .string(url)] }

    func testSourceIsReadFromTheSavedLinkIncludingSubdomains() {
        XCTAssertTrue(NativeBloomAutoFilter.instagram.matches(link("https://www.instagram.com/reel/abc")))
        XCTAssertTrue(NativeBloomAutoFilter.youtube.matches(link("https://youtu.be/abc")))
        XCTAssertTrue(NativeBloomAutoFilter.youtube.matches(link("https://m.youtube.com/watch?v=abc")))
        XCTAssertTrue(NativeBloomAutoFilter.tiktok.matches(link("https://vm.tiktok.com/abc")))
        XCTAssertTrue(NativeBloomAutoFilter.web.matches(link("https://example.org/articolo")))
        XCTAssertFalse(NativeBloomAutoFilter.web.matches(link("https://www.instagram.com/p/abc")))
        XCTAssertFalse(NativeBloomAutoFilter.instagram.matches(link("https://notinstagram.com/p/abc")))
    }

    func testNotesAreSeparateFromLinks() {
        let note: Record = ["id": .string(UUID().uuidString), "kind": .string("text"), "text": .string("Idea")]
        XCTAssertTrue(NativeBloomAutoFilter.notes.matches(note))
        XCTAssertFalse(NativeBloomAutoFilter.notes.matches(link("https://example.org")))
        let noteWithLink: Record = ["id": .string(UUID().uuidString), "kind": .string("text"), "noteLinks": .array([.string("https://www.tiktok.com/@a/video/1")])]
        XCTAssertTrue(NativeBloomAutoFilter.tiktok.matches(noteWithLink))
    }

    /// Plan 1/12: places leave as a KML file for Google Maps.
    func testPlacesExportAsKmlWithoutDuplicates() throws {
        var a: Record = ["id": .string(UUID().uuidString), "kind": .string("text"), "title": .string("Trattoria")]
        a["place"] = .object(["name": .string("Da Mario & figli"), "latitude": .number(43.7), "longitude": .number(10.9)])
        var b = a; b["id"] = .string(UUID().uuidString)
        let plain: Record = ["id": .string(UUID().uuidString), "kind": .string("text")]
        let data = try XCTUnwrap(NativeBloomPlacesExport.kml(from: [a, b, plain]))
        let text = try XCTUnwrap(String(data: data, encoding: .utf8))
        XCTAssertEqual(text.components(separatedBy: "<Placemark>").count - 1, 1)
        XCTAssertTrue(text.contains("Da Mario &amp; figli"))
        XCTAssertTrue(text.contains("<coordinates>10.9,43.7,0</coordinates>"))
        XCTAssertNil(NativeBloomPlacesExport.kml(from: [plain]))
    }
}
