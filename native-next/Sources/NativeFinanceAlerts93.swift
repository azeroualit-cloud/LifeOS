import SwiftUI
import UserNotifications

/// Avvisi di Finanza (FINANCE-ALERTS-2026-11-21), evaluated on the phone from the finance snapshot. Since ALERTS-UNIFIED-2026-12-14
/// they are ordinary rules of the shared alerts document (NativeAlerts109.swift); these settings only carry an old document's values.
struct NativeFinanceAlertSettings: Codable, Equatable {
    var rulePercent: Double?
    var ruleEuro: Double?
    var rhythmOn = true
    var rhythmThreshold = 10        // 5...30 %
    var recurringOn = true
    var recurringPercent = 25       // 10...60 %
    var recurringEuro = 15          // 5...50 €
    var weeklyOn = true
    var weeklyHour = 9              // 6...21
    var frequency = 1               // 0 week, 1 per item a month, 2 a month overall
    static let frequencies = ["1 a settimana", "1 al mese per voce", "1 al mese in tutto"]
    /// ALERTS-LIMIT-100: one plain sentence per choice, shown under the row.
    static let frequencyHelp = ["Al massimo una notifica a settimana, qualunque sia la voce.",
                                "Ogni voce (per esempio una bolletta) avvisa al massimo una volta al mese.",
                                "Al massimo una notifica al mese, in totale."]
    static let quietStart = 22, quietEnd = 8
    var activeCount: Int { [rhythmOn, recurringOn, weeklyOn].filter { $0 }.count }
    var clamped: NativeFinanceAlertSettings {
        var c = self
        c.rhythmThreshold = min(30, max(5, rhythmThreshold)); c.recurringPercent = min(60, max(10, recurringPercent))
        c.recurringEuro = min(50, max(5, recurringEuro)); c.weeklyHour = min(21, max(6, weeklyHour)); c.frequency = min(2, max(0, frequency))
        return c
    }
}

struct NativeFinanceAlertCandidate: Equatable {
    let key: String
    let title: String
    let body: String
}

enum NativeFinanceAlertRules {
    static func candidates(finance: Record, transactions: [Record], settings: NativeFinanceAlertSettings, month: String) -> [NativeFinanceAlertCandidate] {
        var result: [NativeFinanceAlertCandidate] = []
        if settings.rhythmOn {
            let flows = NativeFinanceAnalysis93.flows(finance, before: month)
            if let pace = NativeFinanceAnalysis93.pace(flows, months: 3), pace * 100 > (settings.rulePercent ?? Double(settings.rhythmThreshold)) {
                let percent = Int((pace * 100).rounded())
                let remaining = finance.record("summary").amount("monthlyRemaining")
                result.append(.init(key: "rhythm", title: "Ritmo sopra la norma",
                                    body: "Negli ultimi 3 mesi stai spendendo il " + String(percent) + "% sopra la tua norma. Budget rimanente " + remaining.euro + "."))
            }
        }
        if settings.recurringOn {
            for row in finance.records("recurring") {
                let name = row.text("name"), norm = row.amount("estimate")
                guard !name.isEmpty, norm > 0 else { continue }
                let actual = transactions.filter {
                    $0.text("date").hasPrefix(month) && $0.amount("amount") < 0 &&
                    ($0.text("category") == name || $0.text("displayCategory") == name)
                }.reduce(0) { $0 - $1.amount("amount") }
                let over = actual - norm
                let delta = (over * 100).rounded()
                if delta * 100 > (norm * 100).rounded() * (settings.rulePercent ?? Double(settings.recurringPercent)),
                   delta >= ((settings.ruleEuro ?? Double(settings.recurringEuro)) * 100).rounded() {
                    let percent = Int((over / norm * 100).rounded())
                    guard !result.contains(where: { $0.key == "recurring-" + name }) else { continue }
                    result.append(.init(key: "recurring-" + name, title: name,
                                        body: actual.euro + ", il " + String(percent) + "% sopra la stima mensile (" + norm.euro + ")."))
                }
            }
        }
        return result
    }

    /// Weekly summary text from the last seven days of movements.
    static func weekly(transactions: [Record], today: String) -> String {
        let start = CivilDate.adding(-7, to: today)
        let rows = transactions.filter { $0.text("date") > start && $0.text("date") <= today && NativeFinanceAnalysis93.isExpense($0) }
        let total = rows.reduce(0) { $0 - $1.amount("amount") }
        var byCategory: [String: Double] = [:]
        for row in rows { byCategory[row.text("displayCategory", fallback: row.text("category", fallback: "Altro")), default: 0] -= row.amount("amount") }
        var text = "Spesi " + total.euro + " negli ultimi 7 giorni."
        if let top = byCategory.max(by: { $0.value < $1.value }) { text += " " + top.key + " la voce più alta (" + top.value.euro + ")." }
        return text
    }

    /// Frequency limits: one a week overall, one per item a month, or one a month overall.
    static func allowed(_ key: String, now: Date, log: [String: Date], frequency: Int) -> Bool {
        let calendar = CivilDate.calendar
        switch frequency {
        case 0:
            guard let last = log.values.max() else { return true }
            return now.timeIntervalSince(last) >= 7 * 24 * 3600
        case 2:
            guard let last = log.values.max() else { return true }
            return !calendar.isDate(last, equalTo: now, toGranularity: .month)
        default:
            guard let last = log[key] else { return true }
            return !calendar.isDate(last, equalTo: now, toGranularity: .month)
        }
    }

    /// A rule of the shared document as the settings the candidates were written for.
    static func settings(_ rule: Record) -> NativeFinanceAlertSettings {
        let params = rule.record("params")
        var settings = NativeFinanceAlertSettings()
        settings.rhythmOn = rule.text("type") == "paceAbove"; settings.recurringOn = rule.text("type") == "recurringOver"; settings.weeklyOn = false
        if params["percent"] != nil {
            if settings.rhythmOn { settings.rhythmThreshold = Int(params.amount("percent")) } else { settings.recurringPercent = Int(params.amount("percent")) }
        }
        if params["euro"] != nil { settings.recurringEuro = Int(params.amount("euro")) }
        settings.frequency = Int(params["frequency"]?.number ?? 1)
        settings.rulePercent = params["percent"].map { max(0, $0.number) }
        settings.ruleEuro = params["euro"].map { max(0, $0.number) }
        settings.frequency = settings.clamped.frequency
        settings.rhythmThreshold = max(0, settings.rhythmThreshold)
        settings.recurringEuro = max(0, settings.recurringEuro)
        settings.recurringPercent = max(0, settings.recurringPercent)
        return settings
    }
    /// Delivery outside the quiet hours chosen in Avvisi: a time inside them moves to their end.
    static func delivery(after now: Date, from: String, to: String) -> Date {
        let clock = NativeAlertsDoc.clock(now)
        guard NativeHubPlan.inQuiet(clock, from: from, to: to) else { return now.addingTimeInterval(5) }
        let day = clock >= to ? CivilDate.adding(1, to: CivilDate.day(now)) : CivilDate.day(now)
        return NativeHubPlan.moment(day, to) ?? now.addingTimeInterval(5)
    }

    /// Delivery time outside the quiet hours (22-8): quiet times move to 8:00.
    static func delivery(after now: Date) -> Date {
        let calendar = CivilDate.calendar
        let hour = calendar.component(.hour, from: now)
        guard hour >= NativeFinanceAlertSettings.quietStart || hour < NativeFinanceAlertSettings.quietEnd else { return now.addingTimeInterval(5) }
        let base = hour >= NativeFinanceAlertSettings.quietStart ? calendar.date(byAdding: .day, value: 1, to: now) ?? now : now
        return calendar.date(bySettingHour: NativeFinanceAlertSettings.quietEnd, minute: 0, second: 0, of: base) ?? now
    }
}

@MainActor final class NativeFinanceAlerts: ObservableObject {
    static let shared = NativeFinanceAlerts()
    private static let settingsKey = "native-finance-alerts-93", logKey = "native-finance-alerts-log-93"
    private let defaults = UserDefaults.standard
    @Published var settings: NativeFinanceAlertSettings {
        didSet {
            if let data = try? JSONEncoder().encode(settings) { defaults.set(data, forKey: Self.settingsKey) }
            // ALERTS-CLARITY-2026-11-24: the site shows and edits these too (newest copy wins).
            if !applyingRemote { defaults.set(Date().timeIntervalSince1970 * 1000, forKey: Self.modifiedKey) }
        }
    }
    static let modifiedKey = "native-finance-alerts-modified-95"
    private var applyingRemote = false
    var modified: Double { defaults.double(forKey: Self.modifiedKey) }
    /// Settings that came from the site.
    func applyRemote(_ value: NativeFinanceAlertSettings, modified: Double) {
        applyingRemote = true; settings = value.clamped; applyingRemote = false
        defaults.set(modified, forKey: Self.modifiedKey)
    }
    @Published private(set) var recent: [NativeFinanceAlertCandidate] = []
    private init() {
        settings = (defaults.data(forKey: Self.settingsKey).flatMap { try? JSONDecoder().decode(NativeFinanceAlertSettings.self, from: $0) } ?? NativeFinanceAlertSettings()).clamped
    }
    private var log: [String: Date] {
        get { (defaults.dictionary(forKey: Self.logKey) as? [String: Date]) ?? [:] }
        set { defaults.set(newValue, forKey: Self.logKey) }
    }

    func requestPermission() async {
        _ = try? await UNUserNotificationCenter.current().requestAuthorization(options: [.alert, .sound])
    }

    /// Re-evaluates after every finance refresh. Demo data never notifies.
    /// ALERTS-UNIFIED-2026-12-14: the rules come from the shared alerts document (types «paceAbove» and «recurringOver»),
    /// each with its own threshold, frequency and delivery; the Monday summary is no longer a notification (weekly window).
    func update(finance: Record, transactions: [Record], month: String, enabled: Bool, store: NativeStore) async {
        let center = UNUserNotificationCenter.current()
        center.removePendingNotificationRequests(withIdentifiers: ["financealert-weekly"])
        let status = await center.notificationSettings().authorizationStatus
        guard enabled, status == .authorized || status == .provisional, month == CivilDate.month() else { return }
        let doc = NativeAlertsStore.shared.doc, now = Date()
        guard NativeAlertsDoc.isV2(doc) else { return }
        let origin = store.server, token = NativeAlertsStore.shared.revisionForEdit
        var canonical: NativeRecurringAlertSnapshot?
        // Never derive a recurring financial notification from an absent or stale category cache.
        if origin != nil, let token, doc.records("rules").contains(where: { $0.text("type") == "recurringOver" && $0["enabled"]?.bool != false }) {
            canonical = await NativeRecurringAlertSnapshot.fetch(month: month, settingsToken: token) { method, args in
                try await store.readDetailed(method, args: args, useCache: false)
            }
        }
        guard !Task.isCancelled, store.server == origin, NativeAlertsStore.shared.revisionForEdit == token,
              NativeAlertsStore.shared.doc == doc, month == CivilDate.month() else { return }
        let pending: [String]
        if canonical != nil { pending = await center.pendingNotificationRequests().map(\.identifier) } else { pending = [] }
        guard !Task.isCancelled, store.server == origin, NativeAlertsStore.shared.revisionForEdit == token,
              NativeAlertsStore.shared.doc == doc, month == CivilDate.month() else { return }
        let quiet = doc.record("quiet")
        var log = self.log
        for rule in doc.records("rules") where rule["enabled"]?.bool != false && ["paceAbove", "recurringOver"].contains(rule.text("type")) {
            guard !Task.isCancelled, store.server == origin, NativeAlertsStore.shared.revisionForEdit == token,
                  NativeAlertsStore.shared.doc == doc, month == CivilDate.month() else { return }
            log = self.log.merging(log) { max($0, $1) }
            let settings = NativeFinanceAlertRules.settings(rule)
            let prefix = rule.text("id") + "|"
            let candidates: [NativeFinanceAlertCandidate]
            if rule.text("type") == "recurringOver" {
                guard let canonical else { continue } // Legacy/standalone/unavailable: no estimate-based recurring alert.
                let ruleId = rule.text("id")
                log = canonical.migratedLog(log, ruleId: ruleId)
                let obsolete = canonical.obsoleteLegacyPending(pending, ruleId: ruleId) +
                    canonical.obsoleteStablePending(pending, ruleId: ruleId)
                if !obsolete.isEmpty { center.removePendingNotificationRequests(withIdentifiers: obsolete) }
                candidates = canonical.candidates(ruleId: ruleId)
            } else {
                candidates = NativeFinanceAlertRules.candidates(finance: finance, transactions: transactions, settings: settings, month: month)
            }
            var ruleLog = log.filter { $0.key.hasPrefix(prefix) }
            for candidate in candidates
            where NativeFinanceAlertRules.allowed(prefix + candidate.key, now: now, log: ruleLog, frequency: settings.frequency) {
                guard !Task.isCancelled, store.server == origin, NativeAlertsStore.shared.revisionForEdit == token,
                      NativeAlertsStore.shared.doc == doc, month == CivilDate.month() else { return }
                let content = UNMutableNotificationContent()
                content.title = rule.text("type") == "paceAbove" ? rule.text("name", fallback: candidate.title) : candidate.title
                content.body = candidate.body
                switch rule.text("delivery", fallback: "sound") {
                case "silent": content.sound = nil
                case "quiet": content.sound = nil; content.interruptionLevel = .passive
                default: content.sound = .default
                }
                content.userInfo = ["route": "dashboard"]
                content.threadIdentifier = rule.text("id")
                let at = NativeFinanceAlertRules.delivery(after: now, from: quiet.text("from", fallback: "22:00"), to: quiet.text("to", fallback: "07:00"))
                let trigger = UNTimeIntervalNotificationTrigger(timeInterval: max(5, at.timeIntervalSince(now)), repeats: false)
                do {
                    try await center.add(UNNotificationRequest(identifier: "financealert-" + rule.text("id") + "-" + candidate.key, content: content, trigger: trigger))
                    // A second candidate in this refresh must respect the same weekly/monthly cap.
                    ruleLog[prefix + candidate.key] = now
                    log[prefix + candidate.key] = now
                    self.log = self.log.merging(log) { max($0, $1) }
                    recent.insert(candidate, at: 0); recent = Array(recent.prefix(3))
                } catch {}
            }
        }
        self.log = self.log.merging(log) { max($0, $1) }
    }
}
