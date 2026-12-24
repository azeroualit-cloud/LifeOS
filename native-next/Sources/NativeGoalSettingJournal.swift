import Foundation
import SwiftUI

enum NativeSettingSyncState: Equatable { case synced, pending, conflict, unavailable }

// The goals editor owns only its selected fields; micronutrient goals and unknown
// fields owned by the web UI never end up in the phone's outgoing patch.
private struct NativeGoalArchive: Codable {
    var baseToken: String?
    var baseDocument: Record?
    var patch: Record?
    var stamp: Double = 0
    var generation = UUID()
}
private struct NativeGoalSnapshot {
    let document: Record
    let token: String?
    let modified: Double
    init?(_ record: Record) {
        guard case .object(let doc)? = record["doc"],
              case .number(let stamp)? = record["modified"],stamp.isFinite,stamp >= 0 else { return nil }
        document = doc; modified = stamp
        let revision = record.text("token")
        token = revision.isEmpty ? nil : revision
    }
}

@MainActor final class NativeVersionedSettingJournal: ObservableObject {
    @Published private(set) var state: NativeSettingSyncState = .synced
    private let defaults: UserDefaults
    private let settingKey: String
    private let archiveKey: String
    private let sendFullDocument: Bool
    private var archive: NativeGoalArchive
    private var conflict: NativeGoalSnapshot?
    private var replacement: Record?
    private var syncing = false
    private(set) var lastObservedDocument: Record?
    var pendingPatch: Record? { archive.patch }
    var confirmedToken: String? { archive.patch == nil ? archive.baseToken : nil }

    init(defaults: UserDefaults = .standard, settingKey: String = "nutrition-goals", archiveKey: String = "lifeos-goal-setting-v2", sendFullDocument: Bool = false) {
        self.defaults = defaults
        self.settingKey = settingKey
        self.archiveKey = archiveKey
        self.sendFullDocument = sendFullDocument
        archive = defaults.data(forKey:archiveKey).flatMap { try? JSONDecoder().decode(NativeGoalArchive.self,from:$0) } ?? .init()
        if archive.patch != nil { state = .pending }
    }
    private func persist(_ next: NativeGoalArchive,_ state: NativeSettingSyncState) {
        guard let data = try? JSONEncoder().encode(next) else { self.state = .unavailable;return }
        defaults.set(data,forKey:archiveKey)
        archive = next;self.state = state
    }
    func edit(_ patch: Record) { edit(patch, basedOn: archive.baseToken) }
    func edit(_ patch: Record, basedOn token: String?) {
        var next = archive
        if next.patch == nil { next.baseToken = token }
        var combined = next.patch ?? [:]
        for (key,value) in patch { combined[key] = value }
        guard !combined.isEmpty else { return }
        next.patch = combined
        next.stamp = max(Date().timeIntervalSince1970*1000,next.stamp+1)
        next.generation = UUID()
        persist(next,conflict == nil ? .pending : .conflict)
    }
    private func confirm(_ remote: NativeGoalSnapshot) -> Record {
        conflict = nil
        lastObservedDocument = remote.document
        persist(.init(baseToken:remote.token,baseDocument:remote.document,stamp:remote.modified),remote.token == nil ? .unavailable : .synced)
        return remote.document
    }
    func resolve(keepLocal: Bool) {
        guard let current = conflict, let token = current.token else { return }
        if !keepLocal { replacement = confirm(current);return }
        var next = archive;next.baseToken = token;next.baseDocument = current.document
        next.stamp = max(Date().timeIntervalSince1970*1000,current.modified+1,next.stamp+1)
        next.generation = UUID();conflict = nil
        persist(next,.pending)
    }
    func takeReplacement() -> Record? { defer { replacement = nil };return replacement }
    private func matches(_ patch: Record,_ remote: Record) -> Bool {
        patch.allSatisfy { remote[$0.key] == $0.value }
    }
    func sync(local: Record, legacyStamp: Double, read: (String,[JSONValue]) async throws -> JSONValue) async -> Record? {
        guard !syncing else { return nil }
        syncing = true; lastObservedDocument = nil; defer { syncing = false }
        let generation = archive.generation
        do {
            let response = try await read("getSettings",[.string(settingKey)])
            guard archive.generation == generation, let remote = NativeGoalSnapshot(response.object) else { return nil }
            lastObservedDocument = remote.document
            // Existing IPA112 local settings may contain an unsent edit. Preserve
            // it when no base token was ever recorded; don't infer intent by clock.
            if archive.baseDocument == nil && archive.patch == nil && legacyStamp > 0 && !matches(local,remote.document) {
                edit(local)
                conflict = remote;state = remote.token == nil ? .unavailable : .conflict
                return nil
            }
            guard let patch = archive.patch else { return confirm(remote) }
            if matches(patch,remote.document) { return confirm(remote) }
            guard let token = remote.token else {state = .unavailable;return nil}
            guard archive.baseToken == token else {conflict = remote;state = .conflict;return nil}
            let payload = sendFullDocument ? remote.document.merging(patch) { _, value in value } : patch
            let saved = try await read("saveSettings",[.string(settingKey),.object(payload),.number(archive.stamp),.string(token)])
            guard archive.generation == generation else { return nil }
            guard saved.object.flag("saved"),let updated = NativeGoalSnapshot(saved.object),updated.token != nil,(sendFullDocument || matches(patch,updated.document)) else {
                state = .pending;return nil
            }
            return confirm(updated)
        }catch{
            if archive.generation == generation && archive.patch != nil {state = .pending}
            return nil
        }
    }
}

// Existing goal callers use the same journal with its default document key.
typealias NativeGoalSettingJournal = NativeVersionedSettingJournal
