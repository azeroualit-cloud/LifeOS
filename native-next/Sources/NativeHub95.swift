import Foundation
import HealthKit
import UserNotifications

/// SITE-ADMIN-HUB-2026-11-23: the site is where goals, alert rules and prayer notifications are
/// managed; the iPhone stays light. On launch and when the app becomes active it reads the shared
/// settings, keeps the nutrition goals in step (revisioned edits), tells the site its computed
/// targets, schedules the local notifications and reports the ones already shown.
@MainActor final class NativeHub95 {
    static let shared = NativeHub95()
    private let defaults = UserDefaults.standard
    nonisolated private static let goalsModifiedKey = "native-nutrition-goals-modified-95"
    private static let fibreGoalKey = "native-fibre-goal-95"
    private static let loggedKey = "native-alert-log-sent-95"
    static let prefix = "hub95-"
    private var running = false
    let goalJournal = NativeGoalSettingJournal()

    /// Fibre target (FIBRE-GOAL-2026-11-24): set on the site or in Obiettivi; 30 g until one is chosen.
    static let defaultFibre = 30.0
    var fibreGoal: Double? {
        let value = defaults.double(forKey: Self.fibreGoalKey)
        return value > 0 ? value : nil
    }
    /// The editor freezes its source revision when opened and writes only the
    /// fields it actually changed. Journal intent precedes local UI persistence.
    func saveGoalDraft(_ goals: NativeNutritionGoals, initial: NativeNutritionGoals, fibre: Double, initialFibre: Double, basedOn token: String?) {
        let before = Self.record(initial), after = Self.record(goals)
        var patch = after.filter { before[$0.key] != $0.value }
        if fibre != initialFibre { patch["fibre"] = .number(fibre) }
        guard !patch.isEmpty else { return }
        goalJournal.edit(patch, basedOn: token)
        if let pending = goalJournal.pendingPatch { applyGoalDocument(pending) }
    }
    func resolveGoalConflict(keepLocal: Bool) {
        goalJournal.resolve(keepLocal: keepLocal)
        if let replace = goalJournal.takeReplacement() { applyGoalDocument(replace, canonical: true) }
    }
    private func applyGoalDocument(_ doc: Record, canonical: Bool = false) {
        let preferences = NativeHealthPreferences.shared
        if let goals = Self.goals(from: doc, base: preferences.goals), goals != preferences.goals { preferences.goals = goals }
        if case .number(let fibre)? = doc["fibre"], fibre.isFinite, fibre > 0 { defaults.set(fibre, forKey: Self.fibreGoalKey) }
        else if canonical { defaults.removeObject(forKey: Self.fibreGoalKey) }
    }

    func refresh(store: NativeStore, health: NativeHealthStore) async {
        guard !running, !store.isDemo, store.server != nil else { return }
        running = true; defer { running = false }
        await NativeIslamicDays.scheduleReminders() // CALENDAR-RAMADAN-EID-2026-11-24
        let read: (String, [JSONValue]) async throws -> JSONValue = { method, args in try await store.read(method, args: args) }
        await syncGoals(read)
        await NativeSupplementStackStore.shared.sync(read)
        await publishTargets(read, health: health)
        guard let probe = try? await read("getSettings", [.string("alerts")]) else { return } // Worker not updated yet
        // ALERTS-UNIFIED-2026-12-14: document version 2 (one list of rules). An old document first takes this phone's Finance
        // alert settings (newest copy wins, as before), then is migrated and written back once.
        var doc = probe.object.record("doc"), modified = probe.object.amount("modified")
        if !NativeAlertsDoc.isV2(doc) {
            doc = NativeAlertsDoc.migrate(await syncFinanceAlerts(probe.object, read))
            let stamp = max(modified + 1, Date().timeIntervalSince1970 * 1000)
            if let saved = try? await read("saveSettings", [.string("alerts"), .object(doc), .number(stamp)]).object {
                doc = NativeAlertsDoc.migrate(saved.record("doc")); modified = saved.amount("modified")
            }
        }
        NativeAlertsStore.shared.apply(doc, modified: modified)
        // CATEGORY-ADMIN-2026-11-24: categories edited in Admin on the site.
        if let categories = try? await read("getSettings", [.string("finance-categories")]).object { NativeFinanceCategories.store(categories.record("doc")) }
        // NAV-E-SLOT-2026-11-25: fifth tab chosen in Admin on the site.
        if let layout = try? await read("getSettings", [.string("app-layout")]).object { NativeAppLayout.shared.apply(layout.record("doc")) }
        await reportDelivered(read)
        schedule(doc, store: store, health: health)
        NativeServerAlerts.scheduleNext() // SERVER-ALERTS-100
    }

    // MARK: Finance alerts (set in the app, shown and edited on the site too)

    /// The alerts doc carries a copy of the app's Finance alerts under «finance» with «financeModified»:
    /// the newest copy wins; when the phone's is newer it is written back into the doc.
    private func syncFinanceAlerts(_ remote: Record, _ read: (String, [JSONValue]) async throws -> JSONValue) async -> Record {
        var doc = remote.record("doc")
        let alerts = NativeFinanceAlerts.shared
        let remoteModified = doc.amount("financeModified")
        if remoteModified > alerts.modified, let data = try? JSONEncoder().encode(doc.record("finance")),
           let value = try? JSONDecoder().decode(NativeFinanceAlertSettings.self, from: data) {
            alerts.applyRemote(value, modified: remoteModified)
            return doc
        }
        guard alerts.modified > remoteModified || doc["finance"] == nil,
              let data = try? JSONEncoder().encode(alerts.settings), let value = try? JSONDecoder().decode(JSONValue.self, from: data) else { return doc }
        let stamp = max(alerts.modified, 1)
        doc["finance"] = value; doc["financeModified"] = .number(stamp)
        _ = try? await read("saveSettings", [.string("alerts"), .object(doc), .number(max(remote.amount("modified"), Date().timeIntervalSince1970 * 1000))])
        return doc
    }

    // MARK: Goals

    private func syncGoals(_ read: (String, [JSONValue]) async throws -> JSONValue) async {
        if let pending = goalJournal.pendingPatch { applyGoalDocument(pending) }
        var local = Self.record(NativeHealthPreferences.shared.goals)
        if let fibre = fibreGoal { local["fibre"] = .number(fibre) }
        if let document = await goalJournal.sync(local: local, legacyStamp: defaults.double(forKey: Self.goalsModifiedKey), read: read) {
            applyGoalDocument(document, canonical: true)
            defaults.set(0, forKey: Self.goalsModifiedKey)
        }
        // The current micronutrient goals belong to the server even while a macro edit is in conflict.
        if let observed = goalJournal.lastObservedDocument {
            NativeTrackedNutrient.cacheGoalDocument(["doc": .object(observed)], in: defaults)
        }
    }

    static func goals(from doc: Record, base: NativeNutritionGoals) -> NativeNutritionGoals? {
        guard !doc.isEmpty else { return nil }
        var goals = base
        if let mode = NativeNutritionGoals.CalorieMode(rawValue: doc.text("calorieMode")) { goals.calorieMode = mode }
        if doc["adjustment"]?.number != nil { goals.adjustment = doc.amount("adjustment") }
        if doc["fixedCalories"]?.number != nil { goals.fixedCalories = doc.amount("fixedCalories") }
        if let unit = NativeNutritionGoals.MacroUnit(rawValue: doc.text("proteinUnit")) { goals.proteinUnit = unit }
        if doc["protein"]?.number != nil { goals.protein = doc.amount("protein") }
        if let unit = NativeNutritionGoals.MacroUnit(rawValue: doc.text("fatUnit")) { goals.fatUnit = unit }
        if doc["fat"]?.number != nil { goals.fat = doc.amount("fat") }
        return goals
    }
    static func record(_ goals: NativeNutritionGoals) -> Record {
        ["calorieMode": .string(goals.calorieMode.rawValue), "adjustment": .number(goals.adjustment), "fixedCalories": .number(goals.fixedCalories),
         "proteinUnit": .string(goals.proteinUnit.rawValue), "protein": .number(goals.protein), "fatUnit": .string(goals.fatUnit.rawValue), "fat": .number(goals.fat)]
    }

    private func publishTargets(_ read: (String, [JSONValue]) async throws -> JSONValue, health: NativeHealthStore) async {
        guard goalJournal.state == .synced, let ruleToken = goalJournal.confirmedToken, let targets = health.goalTargets else { return }
        var doc: Record = ["calories": .number(targets.calories), "protein": .number(targets.protein), "carbohydrate": .number(targets.carbohydrate), "fat": .number(targets.fat)]
        if let tdee = health.estimate?.tdee { doc["tdee"] = .number(tdee.rounded()) }
        if let weight = health.goalWeight { doc["weight"] = .number((weight * 10).rounded() / 10) }
        guard let remote = try? await read("getSettings", [.string("nutrition-targets")]).object,
              remote.text("ruleToken") == ruleToken, !remote.text("token").isEmpty,
              goalJournal.confirmedToken == ruleToken, remote.record("doc") != doc else { return }
        // Both the observation and the rule it was computed from are checked by the server.
        _ = try? await read("saveSettings", [.string("nutrition-targets"), .object(doc), .number(Date().timeIntervalSince1970 * 1000),
                                             .string(remote.text("token")), .string(ruleToken)])
    }

    // MARK: Log of shown alerts

    private func reportDelivered(_ read: (String, [JSONValue]) async throws -> JSONValue) async {
        let delivered = await UNUserNotificationCenter.current().deliveredNotifications().filter { $0.request.identifier.hasPrefix(Self.prefix) }
        var sent = Set(defaults.stringArray(forKey: Self.loggedKey) ?? [])
        let fresh = delivered.filter { !sent.contains($0.request.identifier) }
        guard !fresh.isEmpty else { return }
        let rows: [JSONValue] = fresh.prefix(100).map { note in
            .object(["id": .string(note.request.identifier), "rule": .string(note.request.content.threadIdentifier),
                     "at": .string(ISO8601DateFormatter().string(from: note.date)), "title": .string(note.request.content.title), "body": .string(note.request.content.body)])
        }
        if (try? await read("addAlertLog", [.array(rows)])) != nil {
            sent.formUnion(fresh.map(\.request.identifier))
            defaults.set(Array(sent.suffix(400)), forKey: Self.loggedKey)
        }
    }

    // MARK: Scheduling

    private func schedule(_ doc: Record, store: NativeStore, health: NativeHealthStore) {
        let now = Date()
        // SERVER-ALERTS-100: messages computed by the Worker (rules the app does not know) join the local plan.
        let served = NativeHubInbox.messages(doc: doc, now: now).map {
            NativeHubPlan.Item(id: Self.prefix + $0.id, rule: $0.rule, date: $0.date, title: $0.title, body: $0.body, delivery: $0.delivery)
        }
        let logKey = "lifeos.categoryOver.scheduled"
        let previous = defaults.dictionary(forKey: logKey) as? [String: Date] ?? [:]
        let categoryRules = Set(doc.records("rules").filter { $0.text("type") == "categoryOver" }.map { $0.text("id") })
        let plan = Array((NativeHubPlan.make(doc: doc, now: now, context: NativeHubContext(store: store, health: health), scheduled: previous) + served).sorted { $0.date < $1.date }.prefix(60))
        Task {
            let center = UNUserNotificationCenter.current()
            let pending = await center.pendingNotificationRequests().map(\.identifier).filter { $0.hasPrefix(Self.prefix) }
            center.removePendingNotificationRequests(withIdentifiers: pending)
            // Future requests were just cancelled. Keep only elapsed slots for this month.
            var log = previous.filter { $0.value <= now && CivilDate.calendar.isDate($0.value, equalTo: now, toGranularity: .month) }
            defaults.set(log, forKey: logKey)
            guard !plan.isEmpty else { return }
            let settings = await center.notificationSettings()
            if settings.authorizationStatus == .notDetermined {
                _ = try? await center.requestAuthorization(options: [.alert, .sound])
            }
            for item in plan {
                let content = UNMutableNotificationContent()
                content.title = item.title; content.body = item.body
                // ALERTS-CLARITY-2026-11-24: how each alert arrives, chosen on the site.
                switch item.delivery {
                case "silent": content.sound = nil
                case "quiet": content.sound = nil; content.interruptionLevel = .passive // only in the Notification Centre
                default: content.sound = .default
                }
                content.threadIdentifier = item.rule
                let parts = CivilDate.calendar.dateComponents([.year, .month, .day, .hour, .minute], from: item.date)
                let request = UNNotificationRequest(identifier: item.id, content: content, trigger: UNCalendarNotificationTrigger(dateMatching: parts, repeats: false))
                do {
                    try await center.add(request)
                    if categoryRules.contains(item.rule) {
                        log[item.rule] = item.date
                        defaults.set(log, forKey: logKey)
                    }
                } catch { continue }
            }
        }
    }
}

/// What the rules can look at, read once when scheduling.
struct NativeHubContext {
    var remaining: Double?
    var daily: Double?
    var daysLeft: Int
    var categorySpend: [String: Double]
    var weekSpend: Double
    var eventsByDay: [String: [String]]
    var shiftByDay: [String: String]
    var intake: [String: Double]
    var goals: [String: Double]
    /// Habits ticked today (id and lowercase title): a site reminder tied to one of them (params.habit) stays silent.
    var doneHabits: Set<String> = []

    @MainActor init(store: NativeStore, health: NativeHealthStore) {
        let overview = NativeFinanceOverview(summary: store.summary, month: store.financeMonth)
        remaining = overview.remaining
        daily = overview.remaining == nil ? nil : overview.daily
        daysLeft = overview.days
        var spend: [String: Double] = [:], week = 0.0
        let month = CivilDate.month(), weekStart = CivilDate.adding(-6, to: CivilDate.day())
        for row in store.transactions where row.amount("amount") < 0 && row.text("type") != "Entrata" {
            let date = row.text("date")
            if date.hasPrefix(month) { spend[row.text("displayCategory", fallback: row.text("category")), default: 0] += -row.amount("amount") }
            if date >= weekStart { week += -row.amount("amount") }
        }
        categorySpend = spend; weekSpend = week
        var events: [String: [String]] = [:]
        for event in store.dashboardEvents where event.text("occurrence_status") != "skipped" {
            events[event.text("day"), default: []].append(event.text("title", fallback: "Evento"))
        }
        eventsByDay = events
        var shifts: [String: String] = [:]
        for offset in 0...8 { let day = CivilDate.adding(offset, to: CivilDate.day()); if let kind = store.shift(day) { shifts[day] = kind.title } }
        shiftByDay = shifts
        let values = health.nutrients(on: .now)
        intake = ["kcal": health.calories(on: .now) ?? 0, "protein": values[.dietaryProtein] ?? 0, "fibre": values[.dietaryFiber] ?? 0]
        var goal: [String: Double] = [:]
        if let targets = health.goalTargets { goal["kcal"] = targets.calories; goal["protein"] = targets.protein }
        if let fibre = NativeHub95.shared.fibreGoal { goal["fibre"] = fibre }
        goals = goal
        doneHabits = Set(store.routines.filter { $0.flag("checked") }.flatMap { [String($0.integer("id")), $0.text("title").lowercased()] })
    }
    init(remaining: Double?, daily: Double?, daysLeft: Int, categorySpend: [String: Double], weekSpend: Double, eventsByDay: [String: [String]], shiftByDay: [String: String], intake: [String: Double], goals: [String: Double]) {
        self.remaining = remaining; self.daily = daily; self.daysLeft = daysLeft; self.categorySpend = categorySpend; self.weekSpend = weekSpend
        self.eventsByDay = eventsByDay; self.shiftByDay = shiftByDay; self.intake = intake; self.goals = goals
    }
}

/// Notifications to schedule for the next days from the site's rules (pure, tested).
enum NativeHubPlan {
    struct Item: Equatable {
        let id: String; let rule: String; let date: Date; let title: String; let body: String
        /// «sound» (default), «silent» (no sound), «quiet» (no sound, Notification Centre only).
        var delivery = "sound"
    }
    static let prayerKeys = ["fajr", "sunrise", "dhuhr", "asr", "maghrib", "isha"]
    static let prayerNames = ["fajr": "Fajr", "sunrise": "Sorgere del sole", "dhuhr": "Dhuhr", "asr": "Asr", "maghrib": "Maghrib", "isha": "Isha"]

    // Match the web editor's duplicateThreshold without rewriting legacy rules or their log IDs.
    private struct Threshold: Hashable {
        let category: String
        let amount: Double
        let time: String
        let delivery: String
        let weekdays: Set<Int>

        init(_ rule: Record) {
            let params = rule.record("params")
            category = params.text("category")
            amount = params.amount("amount")
            time = rule.text("time", fallback: "09:00")
            delivery = rule.text("delivery", fallback: "sound")
            let days = rule["days"]?.array ?? []
            weekdays = days.isEmpty ? Set(1...7) : Set(days.map { Int($0.number) })
        }
    }

    static func duplicateThreshold(_ rule: Record, in rules: [Record]) -> Bool {
        guard rule.text("type") == "categoryOver", rule["enabled"]?.bool != false else { return false }
        let target = Threshold(rule)
        return rules.contains {
            $0.text("id") != rule.text("id") && $0.text("type") == "categoryOver"
                && $0["enabled"]?.bool != false && Threshold($0) == target
        }
    }

    static func make(doc: Record, now: Date, context: NativeHubContext, days: Int = 2, scheduled: [String: Date] = [:]) -> [Item] {
        var queued = Set(scheduled.compactMap { id, date in
            date <= now && CivilDate.calendar.isDate(date, equalTo: now, toGranularity: .month) ? id : nil
        })
        let rules = doc.records("rules")
        var thresholds = Set(rules.filter {
            $0.text("type") == "categoryOver" && queued.contains($0.text("id"))
        }.map(Threshold.init))
        var items: [Item] = []
        let today = CivilDate.day(now)
        let quiet = doc.record("quiet")
        let maxPerDay = max(1, min(20, doc.integer("maxPerDay") == 0 ? 6 : doc.integer("maxPerDay")))
        for offset in 0..<days {
            let day = CivilDate.adding(offset, to: today)
            var count = 0
            for rule in rules where rule["enabled"]?.bool != false {
                let time = rule.text("time", fallback: "09:00")
                guard let date = moment(day, time), date > now, weekdayAllowed(rule, day: day),
                      !inQuiet(time, from: quiet.text("from"), to: quiet.text("to")), count < maxPerDay,
                      let text = content(rule, day: day, context: context) else { continue }
                if rule.text("type") == "categoryOver" {
                    guard day.prefix(7) == today.prefix(7), !queued.contains(rule.text("id")),
                          thresholds.insert(Threshold(rule)).inserted else { continue }
                    queued.insert(rule.text("id"))
                }
                count += 1
                items.append(Item(id: NativeHub95.prefix + rule.text("id") + "-" + day, rule: rule.text("id"), date: date, title: text.title, body: text.body,
                                  delivery: rule.text("delivery", fallback: "sound")))
            }
            for prayer in prayerSettings(doc) {
                let before = Double(max(0, min(60, prayer.before)))
                let times = SolarTimes.calculate(day)
                for (index, key) in prayerKeys.enumerated() where index < times.count && prayer.keys.contains(key) {
                    guard let base = moment(day, times[index].1) else { continue }
                    let date = base.addingTimeInterval(-before * 60)
                    guard date > now else { continue }
                    let name = prayerNames[key] ?? key
                    items.append(Item(id: NativeHub95.prefix + prayer.id + "-" + key + "-" + day, rule: prayer.id, date: date,
                                      title: name, body: before > 0 ? name + " tra " + String(Int(before)) + " minuti, alle " + times[index].1 : "È l'ora di " + name + " (" + times[index].1 + ")",
                                      delivery: prayer.delivery))
                }
            }
        }
        return Array(items.sorted { $0.date < $1.date }.prefix(60))
    }

    /// Prayer notifications: version 2 = rules of type «prayerTimes» (ALERTS-UNIFIED-2026-12-14); older documents = doc.prayer.
    static func prayerSettings(_ doc: Record) -> [(id: String, before: Int, keys: Set<String>, delivery: String)] {
        if NativeAlertsDoc.isV2(doc) {
            return doc.records("rules").filter { $0.text("type") == "prayerTimes" && $0["enabled"]?.bool != false }.map { rule in
                let params = rule.record("params")
                return (rule.text("id", fallback: "prayer"), Int(params["before"]?.number ?? 10), Set((params["prayers"]?.array ?? []).map(\.string)), rule.text("delivery", fallback: "sound"))
            }
        }
        let prayer = doc.record("prayer")
        guard prayer.flag("enabled") else { return [] }
        return [("prayer", prayer.integer("before"), Set(prayerKeys.filter { prayer.record("prayers").flag($0) }), prayer.text("delivery", fallback: "sound"))]
    }

    static func content(_ rule: Record, day: String, context: NativeHubContext) -> (title: String, body: String)? {
        let params = rule.record("params"), name = rule.text("name", fallback: "Avviso")
        let tomorrow = CivilDate.adding(1, to: day)
        switch rule.text("type") {
        case "budgetBelow":
            guard let remaining = context.remaining, remaining < params.amount("amount") else { return nil }
            return (name, "Ti restano " + remaining.euro + (context.daysLeft > 0 ? " per " + String(context.daysLeft) + " giorni." : "."))
        case "categoryOver":
            let category = params.text("category"), spent = context.categorySpend[category] ?? 0
            guard !category.isEmpty, spent > params.amount("amount") else { return nil }
            return (name, category + ": " + spent.euro + " questo mese, oltre " + params.amount("amount").euro + ".")
        case "dailyBudget":
            guard let daily = context.daily else { return nil }
            return (name, "Oggi puoi spendere " + daily.euro + ".")
        case "nutritionBelow":
            let key = params.text("nutrient", fallback: "protein")
            guard let goal = context.goals[key], goal > 0 else { return nil }
            let value = context.intake[key] ?? 0, percent = params.amount("percent") > 0 ? params.amount("percent") : 70
            guard value < goal * percent / 100 else { return nil }
            let label = ["kcal": "Calorie", "protein": "Proteine", "fibre": "Fibre"][key] ?? key
            let unit = key == "kcal" ? " kcal" : " g"
            return (name, label + ": " + String(Int(value.rounded())) + " / " + String(Int(goal.rounded())) + unit + ".")
        case "eventTomorrow":
            guard let list = context.eventsByDay[tomorrow], !list.isEmpty else { return nil }
            return (name, "Domani: " + list.prefix(3).joined(separator: ", ") + (list.count > 3 ? " e altri." : "."))
        case "shiftTomorrow":
            guard let shift = context.shiftByDay[tomorrow] else { return nil }
            return (name, "Domani: " + shift + ".")
        case "weeklySummary":
            return (name, "Spesi " + context.weekSpend.euro + " negli ultimi 7 giorni.")
        case "custom":
            let habit = params.text("habit").lowercased()
            if !habit.isEmpty, day == CivilDate.day(), context.doneHabits.contains(habit) { return nil }
            let title = params.text("title", fallback: name)
            return (title, params.text("body"))
        default:
            return nil
        }
    }
    static func moment(_ day: String, _ time: String) -> Date? {
        let parts = time.split(separator: ":").compactMap { Int($0) }
        guard parts.count >= 2 else { return nil }
        return CivilDate.calendar.date(bySettingHour: parts[0], minute: parts[1], second: 0, of: CivilDate.date(day))
    }
    /// Days 1 = Monday … 7 = Sunday; an empty list means every day.
    static func weekdayAllowed(_ rule: Record, day: String) -> Bool {
        let allowed = (rule["days"]?.array ?? []).map { Int($0.number) }
        guard !allowed.isEmpty else { return true }
        let weekday = CivilDate.calendar.component(.weekday, from: CivilDate.date(day))
        return allowed.contains(weekday == 1 ? 7 : weekday - 1)
    }
    static func inQuiet(_ time: String, from: String, to: String) -> Bool {
        guard !from.isEmpty, !to.isEmpty, from != to else { return false }
        return from < to ? (time >= from && time < to) : (time >= from || time < to)
    }
}
