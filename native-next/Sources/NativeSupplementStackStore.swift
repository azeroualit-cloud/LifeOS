import Foundation
import SwiftUI

/// SUPPLEMENT-STACK-2026-11-23: a named set of supplements with their doses, recorded with one tap.
/// Kept on the server («supplement-stacks», shared with the site; versioned settings) with a local copy.
struct NativeSupplementStack: Codable, Identifiable, Equatable, Hashable {
    struct Item: Codable, Equatable, Hashable { var foodID: String; var name: String; var quantity: Double }
    var id: String
    var name: String
    var items: [Item]
}

// The locally edited document, its exact base revision and operation stamp
// survive relaunch in one archive. A new read never silently rebases a draft.
private struct NativeStackArchive: Codable {
    var stacks: [NativeSupplementStack]
    var baseToken: String?
    var serverModified: Double
    var stamp: Double
    var pending: Bool
    var generation = UUID()
}
private struct NativeStackRemote {
    var stacks: [NativeSupplementStack]
    var token: String?
    var modified: Double
    init?(_ record: Record) {
        let doc = record.record("doc")
        guard let value = doc["stacks"], let data = try? JSONEncoder().encode(value),
              let stacks = try? JSONDecoder().decode([NativeSupplementStack].self, from: data),
              case .number(let modified)? = record["modified"], modified.isFinite, modified >= 0 else { return nil }
        self.stacks = stacks
        self.modified = modified
        let token = record.text("token")
        self.token = token.isEmpty ? nil : token
    }
}

@MainActor final class NativeSupplementStackStore: ObservableObject {
    static let shared = NativeSupplementStackStore()
    private static let key = "native-supplement-stacks-95", modifiedKey = "native-supplement-stacks-modified-95"
    private static let archiveKey = "native-supplement-stacks-sync-v2"
    @Published private(set) var stacks: [NativeSupplementStack] = []
    @Published private(set) var syncState: NativeSettingSyncState = .synced
    private let defaults: UserDefaults
    private var archive: NativeStackArchive
    private var conflict: NativeStackRemote?
    private var syncing = false

    init(defaults: UserDefaults = .standard) {
        self.defaults = defaults
        if let data = defaults.data(forKey: Self.archiveKey), let saved = try? JSONDecoder().decode(NativeStackArchive.self, from: data) {
            archive = saved
        } else {
            let legacy = defaults.data(forKey: Self.key).flatMap { try? JSONDecoder().decode([NativeSupplementStack].self, from: $0) } ?? []
            let stamp = defaults.double(forKey: Self.modifiedKey)
            // The old timestamp is not proof of the revision the edit used.
            archive = .init(stacks: legacy, baseToken: nil, serverModified: 0, stamp: stamp, pending: stamp > 0 || !legacy.isEmpty)
        }
        stacks = archive.stacks
        syncState = archive.pending ? .pending : .synced
    }

    private func persist(_ next: NativeStackArchive, state: NativeSettingSyncState) {
        guard let data = try? JSONEncoder().encode(next) else { syncState = .unavailable; return }
        defaults.set(data, forKey: Self.archiveKey)
        // Keep legacy local consumers intact; the v2 archive is authoritative.
        defaults.set(try? JSONEncoder().encode(next.stacks), forKey: Self.key)
        defaults.set(next.stamp, forKey: Self.modifiedKey)
        archive = next
        stacks = next.stacks
        syncState = state
    }

    var revisionForEdit: String? { archive.baseToken }
    func save(_ stack: NativeSupplementStack) { save(stack, basedOn: archive.baseToken) }
    func save(_ stack: NativeSupplementStack, basedOn token: String?) {
        guard stack.items.allSatisfy({ $0.quantity.isFinite && $0.quantity > 0 }) else { return }
        var next = stacks.filter { $0.id != stack.id }
        next.append(stack)
        store(next.sorted { $0.name < $1.name }, basedOn: token)
    }
    func delete(_ id: String) { store(stacks.filter { $0.id != id }, basedOn: archive.baseToken) }
    private func store(_ next: [NativeSupplementStack], basedOn token: String?) {
        guard next != archive.stacks else { return }
        var draft = archive
        if !draft.pending { draft.baseToken = token }
        draft.stacks = next
        draft.stamp = max(Date().timeIntervalSince1970 * 1000, archive.serverModified + 1, archive.stamp + 1)
        draft.pending = true
        draft.generation = UUID()
        persist(draft, state: conflict == nil ? .pending : .conflict)
    }
    private func confirm(_ remote: NativeStackRemote) {
        conflict = nil
        persist(.init(stacks: remote.stacks, baseToken: remote.token, serverModified: remote.modified,
                      stamp: remote.modified, pending: false), state: remote.token == nil ? .unavailable : .synced)
    }
    func resolveConflict(keepLocal: Bool) {
        guard let remote = conflict, let token = remote.token else { return }
        if !keepLocal { confirm(remote); return }
        var draft = archive
        draft.baseToken = token
        draft.serverModified = remote.modified
        draft.stamp = max(Date().timeIntervalSince1970 * 1000, remote.modified + 1, archive.stamp + 1)
        draft.pending = true
        draft.generation = UUID()
        conflict = nil
        persist(draft, state: .pending)
    }
    func sync(_ read: (String, [JSONValue]) async throws -> JSONValue) async {
        guard !syncing else { return }
        syncing = true
        defer { syncing = false }
        let generation = archive.generation
        do {
            let result = try await read("getSettings", [.string("supplement-stacks")])
            guard archive.generation == generation, let remote = NativeStackRemote(result.object) else { return }
            if !archive.pending || remote.stacks == archive.stacks {
                confirm(remote)
                return
            }
            guard let token = remote.token else { syncState = .unavailable; return }
            guard archive.baseToken == token else { conflict = remote; syncState = .conflict; return }
            let doc = try JSONDecoder().decode(JSONValue.self, from: JSONEncoder().encode(["stacks": archive.stacks]))
            let answer = try await read("saveSettings", [.string("supplement-stacks"), doc, .number(archive.stamp), .string(token)])
            guard archive.generation == generation else { return }
            guard answer.object.flag("saved"), let confirmed = NativeStackRemote(answer.object),
                  confirmed.token != nil, confirmed.stacks == archive.stacks else {
                // A failed CAS must retain the exact draft; refetch to show conflict.
                syncState = .pending
                return
            }
            confirm(confirmed)
        } catch {
            if archive.generation == generation && archive.pending { syncState = .pending }
        }
    }

    /// Supplements the user can put in a stack: catalog supplements and personal ones.
    static func supplements() -> [NativeGenericFood] {
        let data = UserDefaults.standard.data(forKey: "lifeos-personal-foods-v1") ?? Data()
        let personal = data.isEmpty ? [] : (try? JSONDecoder().decode([NativeGenericFood].self, from: data)) ?? []
        return NativeFoodPicker.items(in: .supplements, personal: personal)
    }

    /// Entries of a stack on a day (one per supplement; missing supplements are skipped).
    static func entries(_ stack: NativeSupplementStack, date: Date, foods: [NativeGenericFood]) -> [NativeNutritionEntry] {
        stack.items.compactMap { item in
            guard item.quantity > 0, let food = foods.first(where: { $0.id == item.foodID }) else { return nil }
            return food.portion(id: UUID(), date: date, grams: Decimal(item.quantity))
        }
    }

    /// Records the whole stack; returns how many supplements were saved.
    func record(_ stack: NativeSupplementStack, date: Date = .now) async -> Int {
        let nutrition = NativeNutritionUIFixture.current
        var saved = 0
        for entry in Self.entries(stack, date: date, foods: Self.supplements()) { if await nutrition.save(entry) { saved += 1 } }
        return saved
    }
}
