import Foundation
import SwiftUI

/// A read-only snapshot of the same recorded diary period shown on the web.
/// Never substitute HealthKit or reconstructed label energy for an unavailable server value.
struct NativeNutritionPeriodSnapshot {
    let rows: [String: NativeCanonicalNutritionPeriodDay]
    let micronutrientGoals: [String: Double]

    init(periods: [NativeCanonicalNutritionPeriod]) throws {
        var rows: [String: NativeCanonicalNutritionPeriodDay] = [:]
        var goals: [String: Double]?
        var macroGoals: [Double?]?
        for period in periods {
            var nextGoals: [String: Double] = [:]
            for nutrient in period.nutrients {
                guard nextGoals.updateValue(nutrient.goal, forKey: nutrient.key) == nil else {
                    throw URLError(.cannotParseResponse)
                }
            }
            guard goals == nil || goals == nextGoals else { throw URLError(.cannotParseResponse) }
            goals = nextGoals
            for row in period.days {
                let nextMacroGoals = [row.macros.calories.goal, row.macros.protein.goal, row.macros.carbohydrate.goal, row.macros.fat.goal, row.macros.fibre.goal]
                guard macroGoals == nil || macroGoals == nextMacroGoals else { throw URLError(.cannotParseResponse) }
                macroGoals = nextMacroGoals
                guard rows.updateValue(row, forKey: row.day) == nil else { throw URLError(.cannotParseResponse) }
            }
        }
        self.rows = rows
        micronutrientGoals = goals ?? [:]
    }

    func value(_ metric: NativeStatsMetric, day: Date) -> Double? {
        guard let row = rows[CivilDate.day(day)], row.entries > 0 else { return nil }
        switch metric.id {
        case "calories": return row.macros.calories.amount
        case "protein": return row.macros.protein.amount
        case "carbohydrate": return row.macros.carbohydrate.amount
        case "fat": return row.macros.fat.amount
        case "fibre": return row.macros.fibre.amount
        default: return row.nutrients[metric.id] ?? nil
        }
    }

    func goal(_ metric: NativeStatsMetric) -> Double? {
        guard let row = rows.values.first else { return nil }
        switch metric.id {
        case "calories": return row.macros.calories.goal
        case "protein": return row.macros.protein.goal
        case "carbohydrate": return row.macros.carbohydrate.goal
        case "fat": return row.macros.fat.goal
        case "fibre": return row.macros.fibre.goal
        default: return micronutrientGoals[metric.id]
        }
    }

    var macroDays: [Date: NativeMacroDay] {
        var result: [Date: NativeMacroDay] = [:]
        for row in rows.values where row.entries > 0 {
            guard let calories = row.macros.calories.amount, let p = row.macros.protein.amount,
                  let c = row.macros.carbohydrate.amount, let f = row.macros.fat.amount else { continue }
            result[CivilDate.date(row.day)] = NativeMacroDay(protein: p, carbohydrate: c, fat: f, recordedCalories: calories)
        }
        return result
    }
}

/// One range read for all metrics. A custom range may exceed the server's 366-day limit.
/// Requests are bound to the endpoint and selected dates to avoid publishing stale responses.
@MainActor final class NativeNutritionPeriodReader: ObservableObject {
    struct Request: Equatable {
        var endpoint: URL?
        var from: String
        var to: String
        var enabled: Bool
        var ready: Bool
        var localEntries: [NativeNutritionEntry]

        @MainActor init(store: NativeStore, start: Date, end: Date, entries: [NativeNutritionEntry], enabled: Bool = true) {
            endpoint = store.server
            let first = CivilDate.day(start), last = CivilDate.day(end)
            from = first
            to = last
            self.enabled = enabled && Self.usesCanonical(store)
            ready = !store.syncing && !store.needsSignIn
            localEntries = self.enabled ? entries.filter { let day = CivilDate.day($0.date); return day >= first && day <= last } : []
        }

        @MainActor static func usesCanonical(_ store: NativeStore) -> Bool {
            !NativeHealthLaunchPolicy.simulated && !store.isDemo && store.server != nil
        }
    }

    @Published private var completed: Request?
    @Published private var snapshot: NativeNutritionPeriodSnapshot?
    @Published private var failed: Request?
    private var generation = 0

    func snapshot(for request: Request) -> NativeNutritionPeriodSnapshot? {
        guard request.enabled, request.ready, completed == request else { return nil }
        return snapshot
    }

    func unavailable(_ request: Request) -> Bool { request.enabled && failed == request }

    func load(_ request: Request, store: NativeStore) async {
        generation += 1
        let current = generation
        completed = nil; snapshot = nil; failed = nil
        guard request.enabled, request.ready else { return }
        do {
            var periods: [NativeCanonicalNutritionPeriod] = []
            var first = request.from
            while first <= request.to {
                try Task.checkCancellation()
                guard store.server == request.endpoint, !store.needsSignIn else { throw CancellationError() }
                let last = min(CivilDate.adding(365, to: first), request.to)
                periods.append(try await store.readCanonicalNutritionPeriod(from: first, to: last))
                first = CivilDate.adding(1, to: last)
            }
            try Task.checkCancellation()
            guard generation == current, store.server == request.endpoint, !store.needsSignIn else { return }
            snapshot = try NativeNutritionPeriodSnapshot(periods: periods)
            completed = request
        } catch {
            guard !Task.isCancelled, generation == current else { return }
            failed = request
        }
    }
}
