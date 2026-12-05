import SwiftUI
import UserNotifications
import LocalAuthentication

// MARK: - TIMES-MONTH-CALENDAR-2026-11-24

/// The times of every day of a month, with the same neutral labels as the «Orari» sheet.
struct NativeTimesMonthScreen: View {
    @State private var month = CivilDate.month()

    var body: some View {
        let days = Self.days(of: month), today = CivilDate.day()
        let labels = NativeTimesGrid.schedule(day: days.first ?? today).map(\.label)
        List {
            Section {
                ForEach(days, id: \.self) { day in
                    let times = NativeTimesGrid.schedule(day: day)
                    VStack(alignment: .leading, spacing: NativeDesign.Space.xs) {
                        HStack(spacing: NativeDesign.Space.small) {
                            Text(CivilDate.agendaTitle(day)).font(.subheadline.weight(day == today ? .bold : .semibold))
                                .foregroundStyle(day == today ? NativeDesign.calendarTitle : .primary)
                            ForEach(NativeIslamicDays.events(on: day), id: \.self) { NativeIslamicTag(title: $0) }
                        }
                        // TIMES-GRID-6: always two full rows of three, same widths on every day, no hole at the bottom right.
                        Grid(alignment: .leading, horizontalSpacing: NativeDesign.Space.small, verticalSpacing: NativeDesign.Space.xxs) {
                            ForEach(0..<2, id: \.self) { row in
                                GridRow {
                                    ForEach(0..<3, id: \.self) { col in
                                        let index = row * 3 + col
                                        if index < times.count { cell(times[index]) } else { Color.clear.frame(height: 1) }
                                    }
                                }
                            }
                        }
                    }
                    .padding(.vertical, 0)
                    .accessibilityElement(children: .combine)
                    .accessibilityIdentifier("times-month-" + day)
                }
            } footer: {
                Text("Empoli · orari indicativi calcolati sul dispositivo. Colonne: " + labels.joined(separator: ", ") + ".")
            }
        }
        .modifier(NativeListAppearance())
        .navigationTitle(CivilDate.monthTitle(month))
        .navigationBarTitleDisplayMode(.inline)
        .toolbar {
            ToolbarItemGroup(placement: .topBarTrailing) {
                Button { month = Self.shift(month, -1) } label: { Image(systemName: "chevron.left") }.accessibilityLabel("Mese precedente")
                Button { month = Self.shift(month, 1) } label: { Image(systemName: "chevron.right") }.accessibilityLabel("Mese successivo")
            }
        }
        .accessibilityIdentifier("times-month")
    }

    private func cell(_ time: (label: String, time: String)) -> some View {
        VStack(alignment: .leading, spacing: NativeDesign.Space.none) {
            Text(time.label).font(.caption2).foregroundStyle(NativeDesign.secondary).lineLimit(1).minimumScaleFactor(0.8)
            Text(time.time).font(.footnote.weight(.medium)).monospacedDigit()
        }
        .frame(maxWidth: .infinity, alignment: .leading)
    }

    static func days(of month: String) -> [String] {
        let first = month + "-01"
        return (0..<31).map { CivilDate.adding($0, to: first) }.filter { $0.hasPrefix(month) }
    }
    static func shift(_ month: String, _ count: Int) -> String {
        String(CivilDate.adding(count, to: month + "-01", component: .month).prefix(7))
    }
}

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


// MARK: - TIMES-GRID-6: the five times of NativeNextTime plus «Alba» (sunrise), so the month grid has six cells.

enum NativeTimesGrid {
    static func schedule(day: String) -> [(label: String, time: String)] {
        var list = NativeNextTime.schedule(day: day)
        if let sunrise = sunrise(day: day) {
            // Right after «Prima dell'alba» (first), before the midday time.
            list.insert((label: "Alba", time: sunrise), at: min(1, list.count))
        }
        return list
    }

    /// Sunrise at Empoli (43.72 N, 10.95 E), NOAA approximation, shown in Europe/Rome time. Indicative, like the other times.
    static func sunrise(day: String) -> String? {
        let parts = day.split(separator: "-").compactMap { Int($0) }
        guard parts.count == 3 else { return nil }
        let lat = 43.72, lon = 10.95
        var utc = Calendar(identifier: .gregorian); utc.timeZone = TimeZone(identifier: "UTC")!
        guard let noon = utc.date(from: DateComponents(year: parts[0], month: parts[1], day: parts[2], hour: 12)),
              let doy = utc.ordinality(of: .day, in: .year, for: noon) else { return nil }
        let rad = Double.pi / 180
        let g = 2 * Double.pi / 365 * (Double(doy) - 1)
        let eqTime = 229.18 * (0.000075 + 0.001868 * cos(g) - 0.032077 * sin(g) - 0.014615 * cos(2 * g) - 0.040849 * sin(2 * g))
        let decl = 0.006918 - 0.399912 * cos(g) + 0.070257 * sin(g) - 0.006758 * cos(2 * g) + 0.000907 * sin(2 * g) - 0.002697 * cos(3 * g) + 0.00148 * sin(3 * g)
        let cosHA = cos(90.833 * rad) / (cos(lat * rad) * cos(decl)) - tan(lat * rad) * tan(decl)
        guard abs(cosHA) <= 1 else { return nil }
        let ha = acos(cosHA) / rad
        let minutesUTC = 720 - 4 * (lon + ha) - eqTime
        guard let rome = TimeZone(identifier: "Europe/Rome") else { return nil }
        let start = utc.startOfDay(for: noon)
        let moment = start.addingTimeInterval(minutesUTC * 60)
        var local = Calendar(identifier: .gregorian); local.timeZone = rome
        let c = local.dateComponents([.hour, .minute], from: moment.addingTimeInterval(30))
        return String(format: "%02d:%02d", c.hour ?? 0, c.minute ?? 0)
    }
}
