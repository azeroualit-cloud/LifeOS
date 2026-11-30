import Foundation
import CoreLocation

/// BLOOM-SHARE-98: moves what «Salva su Bloom» left in the App Group inbox into the Bloom archive, and leaves
/// the current Bloom categories there for the share panel. Runs when LifeOS becomes active.
@MainActor
enum NativeBloomShareImport {
    private static var running = false

    static func run(store: NativeBloomStore = .shared) async {
        guard !running else { return }
        running = true
        defer { running = false }
        LifeOSBloomShareInbox.publish(categories: store.archive.collections.map {
            LifeOSBloomShareCategory(id: $0.text("id"), name: $0.text("name"))
        }.filter { !$0.id.isEmpty && !$0.name.isEmpty })
        let pending = LifeOSBloomShareInbox.pending()
        guard !pending.isEmpty else { return }
        var saved = Set<UUID>()
        let known = Set(store.archive.items.map { $0.text("id").lowercased() })
        let categories = Set(store.archive.collections.map { $0.text("id") })
        for item in pending {
            if known.contains(item.id.uuidString.lowercased()) { saved.insert(item.id); continue }
            var row: Record = [
                "id": .string(item.id.uuidString),
                "kind": .string(item.url == nil ? "text" : "link"),
                "urlString": .string(item.url ?? ""),
                "title": .string(item.title),
                "archived": .bool(false),
                "capturedAt": .number(item.date.timeIntervalSinceReferenceDate),
                "noteVersion": .int(1)
            ]
            if let text = item.text, !text.isEmpty { row["text"] = .string(text) }
            if let note = item.note, !note.isEmpty { row["notes"] = .string(note) }
            if let category = item.categoryID, categories.contains(category) {
                row["collectionID"] = .string(category)
                row["tagIDs"] = .array([.string(category)])
            }
            if let name = item.placeName, let place = await place(named: name),
               let data = try? JSONEncoder().encode(place), let value = try? JSONDecoder().decode(Record.self, from: data) {
                row["place"] = .object(value)
            }
            do { try store.save(row); saved.insert(item.id) } catch { store.error = error.localizedDescription }
        }
        LifeOSBloomShareInbox.remove(saved)
    }

    /// The typed place name becomes a pin when Apple finds it; otherwise the note is saved without a place.
    private static func place(named name: String) async -> NativeBloomPlace? {
        let trimmed = name.trimmingCharacters(in: .whitespacesAndNewlines)
        guard !trimmed.isEmpty,
              let mark = try? await CLGeocoder().geocodeAddressString(trimmed, in: nil, preferredLocale: Locale(identifier: "it_IT")).first,
              let location = mark.location else { return nil }
        let place = NativeBloomPlace(name: trimmed, latitude: location.coordinate.latitude, longitude: location.coordinate.longitude)
        return place.isValid ? place : nil
    }
}
