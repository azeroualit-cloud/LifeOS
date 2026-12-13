import SwiftUI
import UserNotifications
import LocalAuthentication

// MARK: - CALENDAR-RAMADAN-EID-2026-11-24 (explicit names, user's choice)

enum NativeIslamicDays {
    private static let calendar: Calendar = {
        var c = Calendar(identifier: .islamicUmmAlQura)
        c.timeZone = TimeZone(identifier: "Europe/Rome") ?? .current
        return c
    }()
    private static func noon(_ day: String) -> Date? {
        let parts = day.split(separator: "-").compactMap { Int($0) }
        guard parts.count == 3 else { return nil }
        var g = Calendar(identifier: .gregorian); g.timeZone = calendar.timeZone
        return g.date(from: DateComponents(year: parts[0], month: parts[1], day: parts[2], hour: 12))
    }

    /// «Inizio Ramadan», «Fine Ramadan», «Eid al-Fitr», «Eid al-Adha» on the matching days.
    static func events(on day: String) -> [String] {
        guard let date = noon(day), let next = noon(CivilDate.adding(1, to: day)) else { return [] }
        let h = calendar.dateComponents([.month, .day], from: date), n = calendar.dateComponents([.month], from: next)
        var out: [String] = []
        if h.month == 9 && h.day == 1 { out.append("Inizio Ramadan") }
        if h.month == 9 && n.month == 10 { out.append("Fine Ramadan") }
        if h.month == 10 && h.day == 1 { out.append("Eid al-Fitr") }
        if h.month == 12 && h.day == 10 { out.append("Eid al-Adha") }
        return out
    }

    /// Reminder at 20:00 the evening before each date of the next 400 days.
    static func scheduleReminders() async {
        let center = UNUserNotificationCenter.current()
        let pending = await center.pendingNotificationRequests().map(\.identifier).filter { $0.hasPrefix("hijri95-") }
        center.removePendingNotificationRequests(withIdentifiers: pending)
        let today = CivilDate.day()
        for offset in 1...400 {
            let day = CivilDate.adding(offset, to: today)
            for title in events(on: day) {
                let eve = CivilDate.adding(-1, to: day).split(separator: "-").compactMap { Int($0) }
                guard eve.count == 3 else { continue }
                let content = UNMutableNotificationContent()
                content.title = "Domani: " + title
                content.body = CivilDate.agendaTitle(day)
                content.sound = .default
                let trigger = UNCalendarNotificationTrigger(dateMatching: DateComponents(year: eve[0], month: eve[1], day: eve[2], hour: 20, minute: 0), repeats: false)
                try? await center.add(UNNotificationRequest(identifier: "hijri95-" + day + "-" + title, content: content, trigger: trigger))
            }
        }
    }
}

struct NativeIslamicTag: View {
    let title: String
    var body: some View {
        Text(title).font(.caption2.weight(.semibold))
            .padding(.horizontal, NativeDesign.Space.small).padding(.vertical, NativeDesign.Space.xxs)
            .foregroundStyle(NativeDesign.nutritionTitle)
            .background(NativeDesign.nutritionTitle.opacity(0.16), in: Capsule())
            .accessibilityIdentifier("calendar-hijri")
    }
}

// MARK: - CALENDAR-PRIVATE-ENTRY-2026-11-24

/// The private log (server setting «private-log»), shared by the calendar mark, the sheet and Statistiche.
@MainActor enum NativePrivateLog {
    /// IPA-107 (Nas 13/12): «aggiorna il server» only when the server really lacks the settings; a dropped or cancelled
    /// request says nothing (it is read again at the next opening), any other error shows its own text.
    nonisolated static func loadProblem(_ error: Error) -> String? {
        if error is CancellationError || (error as? URLError)?.code == .cancelled { return nil }
        if let rejected = error as? NativeRequestRejected,
           rejected.message.contains("Operazione non disponibile") || rejected.message.contains("Impostazione sconosciuta") {
            return "Eventi personali non disponibili: aggiorna il server."
        }
        return "Eventi personali non letti: " + error.localizedDescription
    }
    static func load(_ store: NativeStore) async -> [Record] {
        if store.isDemo { return demo() }
        return (try? await store.read("getSettings", args: [.string("private-log")]).object.record("doc").records("entries")) ?? []
    }
    /// INCONTRI-EASY-ADD-97: the whole log with its revision, for painting meetings on days.
    static func read(_ store: NativeStore) async throws -> (entries: [Record], modified: Double) {
        if store.isDemo { return (demo(), 0) }
        let r = try await store.read("getSettings", args: [.string("private-log")]).object
        return (r.record("doc").records("entries"), r.amount("modified"))
    }
    static func save(_ store: NativeStore, _ list: [Record], after modified: Double) async throws -> (entries: [Record], modified: Double) {
        if store.isDemo { return (list, modified) }
        let when = max(Date().timeIntervalSince1970 * 1000, modified + 1)
        let r = try await store.read("saveSettings", args: [.string("private-log"), .object(["entries": .array(list.map(JSONValue.object))]), .number(when)]).object
        return (r.record("doc").records("entries"), r.amount("modified"))
    }
    /// Demo only: neutral names, a few entries in the last months (tour and screenshots).
    static func demo(today: String = CivilDate.day()) -> [Record] {
        let offsets: [(Int, String)] = [(0, "Persona A"), (-2, "Persona A"), (-5, "Persona B"), (-9, "Persona A"), (-12, "Persona A"),
                                        (-16, "Persona B"), (-20, "Persona A"), (-23, "Persona A"), (-30, "Persona B"), (-34, "Persona A"),
                                        (-41, "Persona A"), (-47, "Persona C"), (-52, "Persona A"), (-60, "Persona A"), (-66, "Persona B"),
                                        (-73, "Persona A"), (-80, "Persona A"), (-88, "Persona B")]
        return offsets.enumerated().map { index, item in
            ["id": .string("demo-\(index)"), "day": .string(CivilDate.adding(item.0, to: today)), "person": .string(item.1)]
        }
    }
}

/// A small neutral ring under the day number: the day has a private note, without any text (CALENDAR-PRIVATE-ENTRY).
struct NativePrivateMark: View {
    var body: some View {
        Circle().strokeBorder(NativeDesign.secondary, lineWidth: NativeDesign.Space.hairline)
            .frame(width: NativeDesign.Space.small, height: NativeDesign.Space.small)
            .accessibilityHidden(true)
    }
}


