import Foundation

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
            let row = Self.row(for: item, categories: categories)
            do { try store.save(row); saved.insert(item.id) } catch { store.error = error.localizedDescription }
        }
        LifeOSBloomShareInbox.remove(saved)
    }

    /// The Bloom note for one saved item. A note without a link always carries a «text» (even empty):
    /// the archive validation rejects a text note without it, and the item would stay in the inbox forever.
    nonisolated static func row(for item: LifeOSBloomShareItem, categories: Set<String>) -> Record {
        var row: Record = [
            "id": .string(item.id.uuidString),
            "kind": .string(item.url == nil ? "text" : "link"),
            "urlString": .string(item.url ?? ""),
            "title": .string(item.title),
            "archived": .bool(false),
            "capturedAt": .number(item.date.timeIntervalSinceReferenceDate),
            "noteVersion": .int(1)
        ]
        if item.url == nil { row["text"] = .string(item.text ?? "") }
        if let note = item.note, !note.isEmpty { row["notes"] = .string(note) }
        if let category = item.categoryID, categories.contains(category) {
            row["collectionID"] = .string(category)
            row["tagIDs"] = .array([.string(category)])
        }
        return row
    }
}
