import XCTest
@testable import LifeOSProbe

/// NOTE-LAG-2026-12-06: milliseconds of one note save as the library grows. Prints "BLOOMTIMING ..." lines.
@MainActor final class NativeBloomSaveTimingTests: XCTestCase {
    private func ms(_ block: () throws -> Void) rethrows -> Double {
        let start = DispatchTime.now().uptimeNanoseconds
        try block()
        return Double(DispatchTime.now().uptimeNanoseconds - start) / 1_000_000
    }
    func testSaveTimeByLibrarySize() throws {
        for count in [100, 1000, 5000] {
            let root = FileManager.default.temporaryDirectory.appendingPathComponent(UUID().uuidString)
            defer { try? FileManager.default.removeItem(at: root) }
            let store = NativeBloomStore(directory: root)
            var archive = NativeBloomArchive()
            let body = String(repeating: "Testo di prova per una nota Bloom. ", count: 30)
            archive.items = (0..<count).map { i in ["id": .string(UUID().uuidString), "kind": .string("text"), "urlString": .string(""), "title": .string("Nota \(i)"), "text": .string(body), "capturedAt": .number(Double(i)), "archived": .bool(false), "noteVersion": .int(1)] }
            try store.applyServer(archive)
            var note: Record = ["id": .string(UUID().uuidString), "kind": .string("text"), "urlString": .string(""), "title": .string("Nuova"), "text": .string("ciao"), "capturedAt": .number(1), "archived": .bool(false), "noteVersion": .int(1)]
            let first = try ms { try store.save(note) }
            note["text"] = .string("ciao mondo")
            var runs: [Double] = []
            for _ in 0..<5 { note["text"] = .string("ciao \(runs.count)"); runs.append(try ms { try store.save(note) }) }
            let encode = ms { _ = try? JSONEncoder().encode(store.archive) }
            let size = (try? JSONEncoder().encode(store.archive).count) ?? 0
            print(String(format: "BLOOMTIMING notes=%d first=%.1fms median=%.1fms encodeOnly=%.1fms archiveKB=%d", count, first, runs.sorted()[2], encode, size / 1024))
        }
    }
}
