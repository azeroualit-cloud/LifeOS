import Foundation
import HealthKit
import SwiftUI

// STATS-HEALTH-108 (Nas 13/12): Passi e Allenamenti in Statistiche, come sul sito.
// Allenamenti = solo «mi sono allenato» e quanto tempo (il tipo non interessa a Nas). Passi = totale del giorno come in Salute.
// Dati letti dal telefono (HealthKit), niente server. Qui logica pura (testabile) e lettura dei passi.

extension NativeStats100 {
    /// Salute è letta al massimo per gli ultimi 400 giorni (come l'agenda del Calendario).
    static let healthDays = 400

    /// The period cut to what Salute can give (last 400 days) and to today.
    static func healthPeriod(_ p: Period, today: String) -> Period {
        let first = CivilDate.adding(-(healthDays - 1), to: today)
        let from = max(p.from, first), to = min(p.to, today)
        return Period(from: from, to: max(from, to))
    }

    struct StepStats: Equatable {
        var average: Double, over10k: Int, best: Double, total: Double, days: Int
    }
    /// nil under 3 days with steps (too thin).
    static func stepStats(period p: Period, data: DayData, today: String) -> StepStats? {
        let v = healthPeriod(p, today: today).days.compactMap { data.steps[$0] }.filter { $0 > 0 }
        guard v.count >= 3 else { return nil }
        return StepStats(average: mean(v), over10k: v.filter { $0 >= 10_000 }.count, best: v.max() ?? 0, total: sum(v), days: v.count)
    }

    struct TrainStats: Equatable {
        var days: Int, perWeek: Double, minutes: Double, sessions: Int, perSession: Double
    }
    /// «Days» = days with at least one workout. nil when there is none in the period.
    static func trainStats(period p: Period, data: DayData, today: String) -> TrainStats? {
        let hp = healthPeriod(p, today: today)
        let trained = hp.days.filter { (data.trainCount[$0] ?? 0) > 0 }
        guard !trained.isEmpty else { return nil }
        let minutes = trained.reduce(0.0) { $0 + (data.trainMin[$1] ?? 0) }
        let sessions = trained.reduce(0) { $0 + (data.trainCount[$1] ?? 0) }
        return TrainStats(days: trained.count, perWeek: Double(trained.count) / (Double(hp.count) / 7), minutes: minutes, sessions: sessions, perSession: minutes / Double(max(sessions, 1)))
    }

    /// Hours with one decimal when short («37 h», «1,5 h»), else the minutes.
    static func duration(minutes m: Double) -> String { m >= 90 ? number(m / 60, m >= 600 ? 0 : 1) + " h" : number(m, 0) + " min" }

    /// One column per week or month: steps as the mean of days with data, workouts as total minutes.
    static func healthSeries(_ values: [String: Double], period p: Period, buckets b: Buckets, today: String, average: Bool) -> [Double] {
        var per = [[Double]](repeating: [], count: b.keys.count)
        for day in healthPeriod(p, today: today).days {
            guard let v = values[day], average ? v > 0 : true, let i = b.keys.firstIndex(of: b.of(day)) else { continue }
            per[i].append(v)
        }
        return per.map { $0.isEmpty ? 0 : (average ? mean($0) : sum($0)) }
    }
    /// Count of days trained per column (for the little chart in the tile).
    static func trainDaySeries(period p: Period, data: DayData, buckets b: Buckets, today: String) -> [Double] {
        var out = [Double](repeating: 0, count: b.keys.count)
        for day in healthPeriod(p, today: today).days where (data.trainCount[day] ?? 0) > 0 {
            if let i = b.keys.firstIndex(of: b.of(day)) { out[i] += 1 }
        }
        return out
    }

    enum HealthMetric { case steps, training }
    /// Per shift: mean steps (days with data) or share of days with a workout. n = days behind the value.
    static func healthByShift(_ metric: HealthMetric, period p: Period, data: DayData, today: String) -> [Row] {
        var days: [String: Int] = [:], steps: [String: [Double]] = [:], trained: [String: Int] = [:]
        for day in healthPeriod(p, today: today).days {
            let k = groupKey("turno", day: day, data: data)
            if metric == .steps { if let s = data.steps[day], s > 0 { steps[k, default: []].append(s) } }
            else { days[k, default: 0] += 1; if (data.trainCount[day] ?? 0) > 0 { trained[k, default: 0] += 1 } }
        }
        let keys = metric == .steps ? Array(steps.keys) : Array(days.keys)
        var rows: [Row] = keys.map { k in
            if metric == .steps {
                let v = mean(steps[k] ?? []), n = steps[k]?.count ?? 0
                return Row(key: k, label: groupLabel("turno", k), value: v, n: n, text: number(v, 0), dim: n < 4)
            }
            let n = days[k] ?? 0, v = n > 0 ? Double(trained[k] ?? 0) / Double(n) * 100 : 0
            return Row(key: k, label: groupLabel("turno", k), value: v, n: n, text: String(Int(v.rounded())) + "%", dim: n < 4)
        }.filter { $0.n > 0 }
        rows.sort { shiftKinds.firstIndex(of: $0.key) ?? 9 < shiftKinds.firstIndex(of: $1.key) ?? 9 }
        return rows
    }

    /// Short sentences like «Passi: 10.300 al giorno nei giorni di Riposo, 7.100 nei giorni di Mattina» (4 days per group, 30% or more).
    static func healthInsights(period p: Period, data: DayData, today: String) -> [String] {
        var out: [String] = []
        func pick(_ rows: [Row]) -> (top: Row, low: Row)? {
            let ok = rows.filter { $0.n >= 4 }
            guard ok.count >= 2, let top = ok.max(by: { $0.value < $1.value }), let low = ok.min(by: { $0.value < $1.value }),
                  top.value > 0, top.value >= max(low.value, 0.01) * 1.3 else { return nil }
            return (top, low)
        }
        if let (top, low) = pick(healthByShift(.steps, period: p, data: data, today: today)) {
            out.append("Passi: " + top.text + " al giorno nei giorni di " + top.label + ", " + low.text + " nei giorni di " + low.label + ".")
        }
        if let (top, low) = pick(healthByShift(.training, period: p, data: data, today: today)) {
            out.append("Allenamenti: " + top.text + " dei giorni di " + top.label + " hanno un allenamento, " + low.text + " dei giorni di " + low.label + ".")
        }
        return out
    }

    /// Demo only: steps every day and a workout about every third day, a bit more on rest days.
    static func demoHealth(days: [String], shifts: [String: String]) -> (steps: [String: Double], trainMin: [String: Double], trainCount: [String: Int]) {
        var steps: [String: Double] = [:], mins: [String: Double] = [:], count: [String: Int] = [:]
        for (i, day) in days.enumerated() {
            let rest = shifts[day] == "rest"
            steps[day] = Double(5200 + (i * 937) % 6200) + (rest ? 1800 : 0)
            if i % (rest ? 2 : 4) == 0 { mins[day] = Double(30 + (i * 7) % 50); count[day] = 1 }
        }
        return (steps, mins, count)
    }
}

/// Total steps per civil day, as iOS shows them in Salute (iPhone and Watch are not counted twice). Read only, on the phone.
enum NativeHealthSteps {
    static func daily(from: String, to: String) async -> [String: Double] {
        #if DEBUG
        if ProcessInfo.processInfo.arguments.contains("--visual-test") { return [:] }
        #endif
        guard HKHealthStore.isHealthDataAvailable() else { return [:] }
        let calendar = Calendar.current
        let start = calendar.startOfDay(for: CivilDate.date(from)), end = calendar.date(byAdding: .day, value: 1, to: calendar.startOfDay(for: CivilDate.date(to))) ?? Date()
        let store = HKHealthStore()
        return await withCheckedContinuation { continuation in
            let query = HKStatisticsCollectionQuery(quantityType: HKQuantityType(.stepCount), quantitySamplePredicate: HKQuery.predicateForSamples(withStart: start, end: end),
                                                    options: .cumulativeSum, anchorDate: start, intervalComponents: DateComponents(day: 1))
            query.initialResultsHandler = { _, collection, _ in
                var out: [String: Double] = [:]
                collection?.enumerateStatistics(from: start, to: end) { statistics, _ in
                    if let steps = statistics.sumQuantity()?.doubleValue(for: .count()), steps > 0 { out[CivilDate.day(statistics.startDate)] = steps }
                }
                continuation.resume(returning: out)
            }
            store.execute(query)
        }
    }
}
