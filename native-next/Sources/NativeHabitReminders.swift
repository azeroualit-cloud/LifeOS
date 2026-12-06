import Foundation

/// Notification per habit (IPA 100, block B1). The time is kept on the phone: the Worker routine has no field for it.
/// The notification is planned only for the days the habit is due, and today's is dropped as soon as the habit is ticked.
enum NativeHabitReminders {
    static let storageKey = "lifeos.habitReminders"
    static let defaultTime = "20:00"

    static func all(_ defaults: UserDefaults = .standard) -> [Int: String] {
        let raw = (defaults.dictionary(forKey: storageKey) as? [String: String]) ?? [:]
        return Dictionary(uniqueKeysWithValues: raw.compactMap { key, value in Int(key).map { ($0, value) } })
    }
    static func time(for id: Int, _ defaults: UserDefaults = .standard) -> String? { all(defaults)[id] }
    /// nil removes the reminder.
    static func set(_ id: Int, time: String?, _ defaults: UserDefaults = .standard) {
        var raw = (defaults.dictionary(forKey: storageKey) as? [String: String]) ?? [:]
        if let time, parts(time) != nil { raw[String(id)] = time } else { raw.removeValue(forKey: String(id)) }
        defaults.set(raw, forKey: storageKey)
    }
    static func parts(_ time: String) -> (Int, Int)? {
        let p = time.split(separator: ":").compactMap { Int($0) }
        guard p.count == 2, (0...23).contains(p[0]), (0...59).contains(p[1]) else { return nil }
        return (p[0], p[1])
    }
    static func date(clock time: String) -> Date {
        let (h, m) = parts(time) ?? (20, 0)
        return CivilDate.calendar.date(bySettingHour: h, minute: m, second: 0, of: Date()) ?? Date()
    }
    static func clock(of date: Date) -> String {
        let c = CivilDate.calendar.dateComponents([.hour, .minute], from: date)
        return String(format: "%02d:%02d", c.hour ?? 20, c.minute ?? 0)
    }

    static func plan(routines: [Record], reminders: [Int: String] = all(), now: Date = Date(), days: Int = 7) -> [LifeReminder] {
        guard !reminders.isEmpty else { return [] }
        let today = CivilDate.day(now)
        var result: [LifeReminder] = []
        for routine in routines {
            let id = routine.integer("id")
            guard let time = reminders[id], let (hour, minute) = parts(time) else { continue }
            for offset in 0..<days {
                let day = CivilDate.adding(offset, to: today)
                guard NativeRoutineSchedule.due(routine, day: day), !(day == today && routine.flag("checked")),
                      let date = CivilDate.calendar.date(bySettingHour: hour, minute: minute, second: 0, of: CivilDate.date(day)), date > now else { continue }
                result.append(LifeReminder(id: "habit-\(id)-" + day, title: routine.text("title", fallback: "Abitudine"),
                                           body: day == today ? "Oggi non l’hai ancora fatta." : "Abitudine di oggi: ricordati di farla.", date: date, route: "dashboard"))
            }
        }
        return result
    }
}
