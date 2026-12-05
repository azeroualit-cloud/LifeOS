import SwiftUI

// MARK: - LIFE-STATS-2026-11-25
// «Statistiche»: shifts, spending, calories and the private log of the same days, side by side.
// The numbers show how things go together on the same days; they never claim a cause.

enum NativeLifeStats {
    /// «1 incontro», «3 incontri» (INCONTRI-NAME: singular and plural where needed).
    static func count(_ n: Int, _ one: String, _ many: String) -> String { String(n) + " " + (n == 1 ? one : many) }
    static let kinds = ["morning", "afternoon", "night", "rest", "holiday", "none"]

    static func title(_ kind: String) -> String { kind == "none" ? "Senza turno" : ShiftKind(rawValue: kind)?.title ?? kind }
    static func color(_ kind: String) -> Color { kind == "none" ? NativeDesign.secondary : (ShiftKind(rawValue: kind)?.color ?? NativeDesign.secondary) }

    struct Group: Identifiable, Equatable {
        let kind: String
        let days: Int
        let privateCount: Int
        /// Average spending per day of this kind (days without spending count as zero).
        let spend: Double
        /// Average kcal on the days with a diary; nil when no such day.
        let kcal: Double?
        var id: String { kind }
        var privateRate: Double { days > 0 ? Double(privateCount) / Double(days) : 0 }
    }

    struct Month: Identifiable, Equatable {
        let month: String
        let kind: String
        let count: Int
        var id: String { month + kind }
    }

    /// The days of the period, up to today.
    static func days(months: [String], today: String = CivilDate.day()) -> [String] {
        months.flatMap { month in (0..<31).map { CivilDate.adding($0, to: month + "-01") }.filter { $0.hasPrefix(month) && $0 <= today } }
    }

    static func groups(days: [String], shifts: [String: String], privateDays: [String: Int], spend: [String: Double], kcal: [String: Double]) -> [Group] {
        let byKind = Dictionary(grouping: days) { day -> String in
            let kind = shifts[day] ?? "none"
            return kinds.contains(kind) ? kind : "none"
        }
        return kinds.compactMap { kind in
            guard let list = byKind[kind], !list.isEmpty else { return nil }
            let logged = list.compactMap { kcal[$0] }.filter { $0 > 0 }
            return Group(kind: kind, days: list.count, privateCount: list.reduce(0) { $0 + (privateDays[$1] ?? 0) },
                         spend: list.reduce(0) { $0 + (spend[$1] ?? 0) } / Double(list.count),
                         kcal: logged.isEmpty ? nil : logged.reduce(0, +) / Double(logged.count))
        }
    }

    static func months(_ months: [String], shifts: [String: String]) -> [Month] {
        months.flatMap { month in
            ["morning", "afternoon", "night"].map { kind in
                Month(month: month, kind: kind, count: shifts.filter { $0.key.hasPrefix(month) && $0.value == kind }.count)
            }
        }
    }

    /// Short sentences on the clearest differences between kinds of day (at least 4 days per kind).
    static func insights(_ groups: [Group], includePrivate: Bool, hideMoney: Bool) -> [String] {
        let solid = groups.filter { $0.days >= 4 }
        let total = groups.reduce(0) { $0 + $1.days }
        guard total > 0, !solid.isEmpty else { return [] }
        var out: [String] = []
        let spendAverage = groups.reduce(0) { $0 + $1.spend * Double($1.days) } / Double(total)
        if spendAverage > 0, let top = solid.max(by: { $0.spend < $1.spend }), top.spend >= spendAverage * 1.2 {
            out.append("Nei giorni di " + title(top.kind) + " spendi di più: " + (hideMoney ? "••••" : top.spend.euro) + " al giorno contro " + (hideMoney ? "••••" : spendAverage.euro) + " di media.")
        }
        let withKcal = solid.compactMap { g in g.kcal.map { (g, $0) } }
        if withKcal.count >= 2, let top = withKcal.max(by: { $0.1 < $1.1 }), let low = withKcal.min(by: { $0.1 < $1.1 }), top.1 >= low.1 * 1.1 {
            out.append("Mangi di più nei giorni di " + title(top.0.kind) + " (" + String(Int(top.1.rounded())) + " kcal) che in quelli di " + title(low.0.kind) + " (" + String(Int(low.1.rounded())) + " kcal).")
        }
        if includePrivate {
            let count = groups.reduce(0) { $0 + $1.privateCount }
            let rate = Double(count) / Double(total)
            if count >= 3, let top = solid.max(by: { $0.privateRate < $1.privateRate }), top.privateRate >= rate * 1.3 {
                out.append("Incontri: più spesso nei giorni di " + title(top.kind) + " (" + per10(top.privateRate) + " ogni 10 giorni, in media " + per10(rate) + ").")
            }
        }
        return out
    }

    static func per10(_ rate: Double) -> String { String(format: "%.1f", rate * 10).replacingOccurrences(of: ".", with: ",") }
    static func shortMonth(_ month: String) -> String {
        let names = ["gen", "feb", "mar", "apr", "mag", "giu", "lug", "ago", "set", "ott", "nov", "dic"]
        return names[max(0, min(11, (Int(month.suffix(2)) ?? 1) - 1))]
    }

    /// Demo only: a regular rota with typical numbers, so the screen can be checked without real data.
    static func demo(days: [String]) -> (shifts: [String: String], spend: [String: Double], kcal: [String: Double]) {
        let rota = ["morning", "morning", "afternoon", "afternoon", "night", "night", "rest", "rest"]
        var shifts: [String: String] = [:], spend: [String: Double] = [:], kcal: [String: Double] = [:]
        for (index, day) in days.enumerated() {
            let kind = rota[index % rota.count]
            shifts[day] = kind
            let wobble = Double((index * 7) % 5)
            spend[day] = (kind == "rest" ? 26 : kind == "night" ? 17 : 12) + wobble * 2
            kcal[day] = (kind == "night" ? 2450 : kind == "rest" ? 2050 : 2200) + wobble * 30
        }
        return (shifts, spend, kcal)
    }
}
