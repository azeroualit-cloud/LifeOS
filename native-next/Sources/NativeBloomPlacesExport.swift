import Foundation
import UniformTypeIdentifiers
import SwiftUI

/// Plan 1/12: the map and the «Luoghi» category are gone from the app; saved places leave
/// as a KML file that Google Maps imports («I miei luoghi», «Liste»).
enum NativeBloomPlacesExport {
    /// Nil when no note carries a valid place.
    static func kml(from notes: [Record]) -> Data? {
        var seen = Set<String>(), marks: [String] = []
        for note in notes {
            let place = note.record("place")
            guard !place.isEmpty else { continue }
            let latitude = place.amount("latitude"), longitude = place.amount("longitude")
            let name = place.text("name").trimmingCharacters(in: .whitespacesAndNewlines)
            guard !name.isEmpty, latitude.isFinite, longitude.isFinite, (-90...90).contains(latitude), (-180...180).contains(longitude) else { continue }
            let key = "\(latitude):\(longitude):\(name.lowercased())"
            guard seen.insert(key).inserted else { continue }
            var description = [note.text("title"), note.text("urlString")].filter { !$0.isEmpty }.joined(separator: "\n")
            if description == name { description = "" }
            marks.append("  <Placemark>\n    <name>\(escape(name))</name>\n" + (description.isEmpty ? "" : "    <description>\(escape(description))</description>\n") + "    <Point><coordinates>\(longitude),\(latitude),0</coordinates></Point>\n  </Placemark>")
        }
        guard !marks.isEmpty else { return nil }
        let body = "<?xml version=\"1.0\" encoding=\"UTF-8\"?>\n<kml xmlns=\"http://www.opengis.net/kml/2.2\">\n<Document>\n  <name>Luoghi Bloom</name>\n" + marks.joined(separator: "\n") + "\n</Document>\n</kml>\n"
        return Data(body.utf8)
    }
    private static func escape(_ text: String) -> String {
        text.replacingOccurrences(of: "&", with: "&amp;").replacingOccurrences(of: "<", with: "&lt;").replacingOccurrences(of: ">", with: "&gt;").replacingOccurrences(of: "\"", with: "&quot;")
    }
}

struct NativeBloomKMLDocument: FileDocument {
    static let kmlType = UTType(filenameExtension: "kml") ?? .xml
    static var readableContentTypes: [UTType] { [kmlType] }
    var data: Data
    init(data: Data) { self.data = data }
    init(configuration: ReadConfiguration) throws { data = configuration.file.regularFileContents ?? Data() }
    func fileWrapper(configuration: WriteConfiguration) throws -> FileWrapper { FileWrapper(regularFileWithContents: data) }
}
