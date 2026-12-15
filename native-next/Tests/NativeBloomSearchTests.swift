import XCTest
@testable import LifeOSProbe

/// BLOOM-SEARCH-109: search by words, without case or accents, also in the text of photos and link titles.
@MainActor final class NativeBloomSearchTests: XCTestCase {
    private let fileHash = String(repeating: "a", count: 64)
    private func note(_ fields: Record = [:]) -> Record { var row: Record = ["id": .string("1"), "kind": .string("text")]; row.merge(fields) { _, new in new }; return row }

    func testMatchesTitleWithoutCaseOrAccents() {
        XCTAssertTrue(NativeBloomSearch.matches(note(["title": .string("Perché Città")]), indexed: "", query: "perche citta"))
    }
    func testEveryWordMustBeFound() {
        XCTAssertFalse(NativeBloomSearch.matches(note(["title": .string("ricetta pasta")]), indexed: "", query: "pasta pizza"))
        XCTAssertTrue(NativeBloomSearch.matches(note(["title": .string("ricetta pasta")]), indexed: "", query: "pasta ricetta"))
    }
    func testFindsTextInsideAPhotoFromTheIndex() {
        let dir = FileManager.default.temporaryDirectory.appendingPathComponent(UUID().uuidString)
        try? FileManager.default.createDirectory(at: dir, withIntermediateDirectories: true)
        let index = NativeBloomSearchIndex(directory: dir)
        let photo = note(["kind": .string("image"), "lifeosFileSHA256": .string(fileHash)])
        XCTAssertFalse(NativeBloomSearch.matches(photo, indexed: index.text(for: photo), query: "scontrino"))
        index.record("img:" + fileHash, text: "Scontrino Esselunga 12,40", ok: true)
        XCTAssertTrue(NativeBloomSearch.matches(photo, indexed: index.text(for: photo), query: "SCONTRINO esselunga"))
        XCTAssertFalse(index.needs("img:" + fileHash))
    }
    func testFailedLinkIsRetriedOnlyAfterAWeek() {
        let dir = FileManager.default.temporaryDirectory.appendingPathComponent(UUID().uuidString)
        try? FileManager.default.createDirectory(at: dir, withIntermediateDirectories: true)
        let index = NativeBloomSearchIndex(directory: dir)
        index.record("url:https://example.com", text: "example.com", ok: false)
        XCTAssertFalse(index.needs("url:https://example.com"))
        XCTAssertTrue(index.needs("url:https://example.com", now: Date().addingTimeInterval(8 * 86400)))
    }
    func testOnlyWebLinksAreIndexed() {
        XCTAssertEqual(NativeBloomSearch.linkURLs(note(["kind": .string("link"), "urlString": .string("file:///etc/passwd")])), [])
        XCTAssertEqual(NativeBloomSearch.linkURLs(note(["kind": .string("link"), "urlString": .string("https://example.com/a")])), ["https://example.com/a"])
    }
}
