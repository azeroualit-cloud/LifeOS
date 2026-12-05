import XCTest
@testable import LifeOSProbe

/// «Salva su Bloom»: what the share panel leaves in the inbox must become a valid Bloom note,
/// and the App Group must be found even when re-signing renamed it.
final class NativeBloomShareTests: XCTestCase {
    private func validated(_ row: Record, categories: [Record] = []) throws {
        var archive = NativeBloomArchive()
        archive.collections = categories
        archive.items = [row]
        try NativeBloomValidation.validate(archive)
    }

    func testSharedLinkBecomesAValidNote() throws {
        let item = LifeOSBloomShareItem(id: UUID(), date: Date(), title: "Ricetta", url: "https://example.com/a", text: nil, note: "da provare", categoryID: nil, placeName: nil)
        XCTAssertNoThrow(try validated(NativeBloomShareImport.row(for: item, categories: [])))
    }

    func testSharedTextWithoutBodyIsStillValid() throws {
        // «Nota condivisa» with no text used to be rejected, so it stayed in the inbox for ever.
        let item = LifeOSBloomShareItem(id: UUID(), date: Date(), title: "Nota condivisa", url: nil, text: nil, note: nil, categoryID: nil, placeName: nil)
        let row = NativeBloomShareImport.row(for: item, categories: [])
        XCTAssertEqual(row.text("kind"), "text")
        XCTAssertNoThrow(try validated(row))
    }

    func testCategoryIsKeptOnlyWhenItExists() throws {
        let id = UUID().uuidString
        let category: Record = ["id": .string(id), "name": .string("Ricette"), "createdAt": .number(1)]
        let item = LifeOSBloomShareItem(id: UUID(), date: Date(), title: "T", url: nil, text: "testo", note: nil, categoryID: id, placeName: nil)
        let kept = NativeBloomShareImport.row(for: item, categories: [id])
        XCTAssertEqual(kept.text("collectionID"), id)
        XCTAssertNoThrow(try validated(kept, categories: [category]))
        let dropped = NativeBloomShareImport.row(for: item, categories: [])
        XCTAssertNil(dropped["collectionID"])
        XCTAssertNoThrow(try validated(dropped))
    }

    func testAppGroupIsReadFromTheProvisioningProfile() {
        let xml = """
        <?xml version="1.0" encoding="UTF-8"?><plist version="1.0"><dict><key>Entitlements</key><dict>\
        <key>com.apple.security.application-groups</key><array><string>group.signed.by.service</string></array></dict></dict></plist>
        """
        var blob = Data([0x30, 0x82, 0x01, 0xff, 0x00, 0x80])
        blob.append(Data(xml.utf8)); blob.append(Data([0x00, 0x01, 0x02]))
        XCTAssertEqual(LifeOSAppGroup.groups(inProfile: blob), ["group.signed.by.service"])
        XCTAssertEqual(LifeOSAppGroup.groups(inProfile: Data("niente".utf8)), [])
    }
}
