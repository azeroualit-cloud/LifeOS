import Foundation
import SwiftUI

/// The shared alerts document as the app sees it. Read by NativeHub95 at every refresh; edited from the Avvisi screen.
@MainActor final class NativeAlertsStore: ObservableObject {
    static let shared = NativeAlertsStore()
    @Published private(set) var doc: Record = NativeAlertsDoc.migrate([:])
    @Published private(set) var log: [Record] = []
    @Published var error: String?
    @Published var showWeekly = false
    private let journal = NativeVersionedSettingJournal(settingKey: "alerts", archiveKey: "lifeos-alerts-setting-v2", sendFullDocument: true)
    @Published private(set) var hasConflict = false
    var revisionForEdit: String? { journal.confirmedToken }
    private static let seenKey = "native-weekly-seen-109"

    var rules: [Record] { doc.records("rules").filter { NativeAlertType.of($0.text("type")) != nil } }
    var checks: [NativeAlertsDoc.Check] { NativeAlertsDoc.checks(doc, now: Date()) }

    /// After every read of the document (NativeHub95.refresh): keep it, open the weekly window when due.
    private func applyConfirmed(_ value: Record) {
        doc = value
        let seen = UserDefaults.standard.string(forKey: Self.seenKey)
        if NativeAlertsDoc.weeklyDue(value, seen: seen, now: Date()) {
            UserDefaults.standard.set(NativeAlertsDoc.isoWeek(Date()), forKey: Self.seenKey)
            showWeekly = true
        }
    }
    func loadLog(_ store: NativeStore) async {
        guard !store.isDemo, store.server != nil else { return }
        if let rows = try? await store.read("listAlertLog", args: [.number(20)]).object.records("entries") { log = rows }
    }
    // Actual notification scheduling only sees confirmed server state; the
    // pending settings intent is durable and never silently replaces it.
    func sync(_ read: NativeOnlineSync.Reader) async -> Record? {
        let confirmed = await journal.sync(local: [:], legacyStamp: 0, read: read)
        guard let value = confirmed ?? journal.lastObservedDocument else { return nil }
        applyConfirmed(NativeAlertsDoc.migrate(value))
        hasConflict = journal.state == .conflict
        if hasConflict { error = "Le regole sono cambiate sul sito. La modifica locale e conservata." }
        else if journal.pendingPatch != nil { error = "Modifica in attesa di sincronizzazione." }
        else { error = nil }
        return doc
    }
    func resolve(_ store: NativeStore, keepLocal: Bool) async {
        journal.resolve(keepLocal: keepLocal)
        if let value = journal.takeReplacement() { applyConfirmed(NativeAlertsDoc.migrate(value)) }
        let read: NativeOnlineSync.Reader = { method,args in try await store.read(method,args:args) }
        _ = await sync(read)
        await NativeHub95.shared.refresh(store: store, health: NativeServices.health)
    }
    func save(_ store: NativeStore, _ mutate: (inout Record) -> Void) async {
        await save(store, basedOn: journal.confirmedToken, mutate)
    }
    func save(_ store: NativeStore, basedOn token: String?, _ mutate: (inout Record) -> Void) async {
        let before = doc.merging(journal.pendingPatch ?? [:]) { _, value in value }
        var next = before; mutate(&next)
        if store.isDemo { doc = next; return }
        let patch = next.filter { before[$0.key] != $0.value }
        guard !patch.isEmpty else { return }
        journal.edit(patch, basedOn: token)
        error = "Modifica in attesa di sincronizzazione."
        guard store.server != nil else { return }
        let read: NativeOnlineSync.Reader = { method,args in try await store.read(method,args:args) }
        _ = await sync(read)
        await NativeHub95.shared.refresh(store: store, health: NativeServices.health)
    }
    func upsert(_ store: NativeStore, _ rule: Record) async { await upsert(store, rule, basedOn: journal.confirmedToken) }
    func upsert(_ store: NativeStore, _ rule: Record, basedOn token: String?) async {
        if NativeHubPlan.duplicateThreshold(rule, in: rules) {
            error = "Esiste già una soglia attiva per questa categoria, cifra, orario, giorni e modalità di consegna."
            return
        }
        await save(store, basedOn: token) { doc in
            var rules = doc.records("rules")
            if let index = rules.firstIndex(where: { $0.text("id") == rule.text("id") }) { rules[index] = rule } else { rules.append(rule) }
            doc["rules"] = .array(rules.map { .object($0) })
        }
    }
    func delete(_ store: NativeStore, id: String, basedOn token: String?) async {
        await save(store, basedOn: token) { doc in doc["rules"] = .array(doc.records("rules").filter { $0.text("id") != id }.map { .object($0) }) }
    }
}
