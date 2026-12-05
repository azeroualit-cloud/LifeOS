import Foundation

/// BLOOM-SHARE-98: «Salva su Bloom» from the iOS share sheet. The share extension cannot reach the Bloom
/// archive (it lives in the app's own container), so it appends what the user saved to a small inbox in the
/// shared App Group; the app moves each item into Bloom the next time it is opened, then removes it here.
/// The app also leaves the list of Bloom categories here, so the extension can offer them.
struct LifeOSBloomShareItem: Codable, Equatable, Identifiable {
    var id: UUID
    var date: Date
    var title: String
    var url: String?
    var text: String?
    var note: String?
    var categoryID: String?
    var placeName: String?
}

struct LifeOSBloomShareCategory: Codable, Equatable, Identifiable, Hashable {
    var id: String
    var name: String
}

/// The App Group the app, the widget and «Salva su Bloom» share. Re-signing services (Signulous) may rename it,
/// so the groups the installed build is really entitled to are read from its own provisioning profile first;
/// the original name is only the fallback.
enum LifeOSAppGroup {
    static let fallback = "group.com.nas.lifeos"

    /// Groups listed in an `embedded.mobileprovision` (a signed blob with an XML plist inside).
    static func groups(inProfile data: Data) -> [String] {
        let text = String(decoding: data, as: UTF8.self)
        guard let start = text.range(of: "<?xml"), let end = text.range(of: "</plist>", range: start.lowerBound..<text.endIndex),
              let xml = String(text[start.lowerBound..<end.upperBound]).data(using: .utf8),
              let plist = try? PropertyListSerialization.propertyList(from: xml, format: nil) as? [String: Any],
              let entitlements = plist["Entitlements"] as? [String: Any],
              let groups = entitlements["com.apple.security.application-groups"] as? [String] else { return [] }
        return groups
    }

    static func candidates(bundle: Bundle = .main) -> [String] {
        var result: [String] = []
        if let url = bundle.url(forResource: "embedded", withExtension: "mobileprovision"), let data = try? Data(contentsOf: url) {
            result += groups(inProfile: data)
        }
        if !result.contains(fallback) { result.append(fallback) }
        return result
    }

    /// First group that really has a container on this device, nil when the build has no App Group at all.
    static func container(_ manager: FileManager = .default, bundle: Bundle = .main) -> URL? {
        for identifier in candidates(bundle: bundle) {
            if let url = manager.containerURL(forSecurityApplicationGroupIdentifier: identifier) { return url }
        }
        return nil
    }
}

enum LifeOSBloomShareInbox {
    static let appGroup = LifeOSAppGroup.fallback
    private static let inboxName = "bloom-share-inbox.json"
    private static let categoriesName = "bloom-share-categories.json"

    static func folder(_ manager: FileManager = .default) -> URL? {
        LifeOSAppGroup.container(manager)
    }

    static func pending(in folder: URL? = folder()) -> [LifeOSBloomShareItem] {
        guard let folder, let data = try? Data(contentsOf: folder.appendingPathComponent(inboxName)) else { return [] }
        return (try? JSONDecoder().decode([LifeOSBloomShareItem].self, from: data)) ?? []
    }

    static func append(_ item: LifeOSBloomShareItem, in folder: URL? = folder()) throws {
        guard let folder else { throw CocoaError(.fileNoSuchFile) }
        var items = pending(in: folder)
        guard items.count < 500 else { throw CocoaError(.fileWriteOutOfSpace) }
        items.append(item)
        try JSONEncoder().encode(items).write(to: folder.appendingPathComponent(inboxName), options: .atomic)
    }

    /// Removes the items the app has saved into Bloom; anything appended meanwhile stays.
    static func remove(_ ids: Set<UUID>, in folder: URL? = folder()) {
        guard let folder, !ids.isEmpty else { return }
        let rest = pending(in: folder).filter { !ids.contains($0.id) }
        try? JSONEncoder().encode(rest).write(to: folder.appendingPathComponent(inboxName), options: .atomic)
    }

    static func categories(in folder: URL? = folder()) -> [LifeOSBloomShareCategory] {
        guard let folder, let data = try? Data(contentsOf: folder.appendingPathComponent(categoriesName)) else { return [] }
        return (try? JSONDecoder().decode([LifeOSBloomShareCategory].self, from: data)) ?? []
    }

    static func publish(categories: [LifeOSBloomShareCategory], in folder: URL? = folder()) {
        guard let folder else { return }
        try? JSONEncoder().encode(categories).write(to: folder.appendingPathComponent(categoriesName), options: .atomic)
    }
}
