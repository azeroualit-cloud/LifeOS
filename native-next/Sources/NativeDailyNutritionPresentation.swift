import Foundation

/// Read-only identity of the diary displayed alongside canonical totals. The local
/// HealthKit sample revision is deliberately not a server revision.
struct NativeDailyNutritionKey: Equatable {
    let origin: URL?
    let day: String
    let entries: [NativeNutritionEntry]
    let lastSync: Date?
    let active: Bool
    let syncing: Bool
    let signIn: Bool
    let enabled: Bool
    let diaryLoaded: Bool

    init(origin: URL?, day: String, entries: [NativeNutritionEntry], lastSync: Date?, active: Bool, syncing: Bool, signIn: Bool, enabled: Bool = true, diaryLoaded: Bool = true) {
        self.origin = origin; self.day = day
        // Use the same Rome civil-day interval as NativeNutritionHistory, without
        // formatting every archived row on each SwiftUI render.
        if let interval = CivilDate.calendar.dateInterval(of: .day, for: CivilDate.date(day)), CivilDate.day(interval.start) == day {
            self.entries = entries.filter { $0.date >= interval.start && $0.date < interval.end }.sorted { $0.id.uuidString < $1.id.uuidString }
        } else { self.entries = [] }
        self.lastSync = lastSync; self.active = active; self.syncing = syncing; self.signIn = signIn
        self.enabled = enabled; self.diaryLoaded = diaryLoaded
    }
    var canRead: Bool { enabled && diaryLoaded && origin != nil && active && !syncing && !signIn }
}

enum NativeDailyNutritionProof: Equatable { case matched, different, unavailable }
enum NativeDailyNutritionStatus: Equatable { case pending, waitingForDiary, unavailable, current }

/// No cached totals can appear as current under a different diary/request key.
/// lastSync requests a fresh read but does not prove that the local write reached the server.
struct NativeDailyNutritionPresentation {
    private var key: NativeDailyNutritionKey?
    private var request: UUID?
    private var value: NativeCanonicalNutritionDay?
    private var phase: NativeDailyNutritionStatus = .pending

    mutating func begin(_ key: NativeDailyNutritionKey) -> UUID {
        let request = UUID()
        self.key = key; self.request = request; value = nil; phase = .pending
        return request
    }
    func status(for current: NativeDailyNutritionKey) -> NativeDailyNutritionStatus {
        if current.signIn || current.origin == nil || !current.diaryLoaded { return .unavailable }
        guard key == current, current.canRead else { return .pending }
        return phase
    }
    func current(for key: NativeDailyNutritionKey) -> NativeCanonicalNutritionDay? {
        status(for: key) == .current ? value : nil
    }
    private func accepts(_ requested: NativeDailyNutritionKey, _ current: NativeDailyNutritionKey, _ request: UUID) -> Bool {
        self.request == request && key == requested && requested == current && current.canRead
    }
    mutating func accept(_ response: NativeCanonicalNutritionDay, requested: NativeDailyNutritionKey, current: NativeDailyNutritionKey, request: UUID) {
        guard accepts(requested, current, request) else { return }
        self.request = nil
        switch response.diaryProof(for: current) {
        case .matched: value = response; phase = .current
        case .different: value = nil; phase = .waitingForDiary
        case .unavailable: value = nil; phase = .unavailable
        }
    }
    mutating func fail(requested: NativeDailyNutritionKey, current: NativeDailyNutritionKey, request: UUID) {
        guard accepts(requested, current, request) else { return }
        self.request = nil
        value = nil; phase = .unavailable
    }
}

extension NativeCanonicalNutritionDay {
    /// Compare only the actual recorded-intake inputs, never compute an alternate total.
    /// Backend row macros are rounded to 3 decimals; raw app micronutrients are not.
    func diaryProof(for context: NativeDailyNutritionKey) -> NativeDailyNutritionProof {
        guard day == context.day, case .array(let rows)? = entries else { return .unavailable }
        var remote: [UUID: NativeDailyDiaryInput] = [:]
        for value in rows {
            guard case .object(let row) = value, let input = NativeDailyDiaryInput(row, day: day),
                  remote[input.id] == nil else { return .unavailable }
            remote[input.id] = input
        }
        let local = context.entries
        guard local.allSatisfy({ $0.confirmed && $0.deletionPending != true }),
              Set(local.map(\.id)).count == local.count, remote.count == local.count,
              local.allSatisfy({ remote[$0.id]?.matches($0) == true }) else { return .different }
        return .matched
    }
}

private struct NativeDailyDiaryInput {
    let id: UUID
    let date: Date
    let modified: Double
    let macros: [Double?]
    let nutrients: [String: NativeNutrientAmount]

    init?(_ row: Record, day: String) {
        guard let id = NativeFoodDiarySync.validatedID(row), row.text("day") == day,
              let at = NativeFoodDiarySync.date(row.text("at")), CivilDate.day(at) == day,
              case .number(let stamp)? = row["modified"], stamp.isFinite, stamp > 0,
              case .object(let app)? = row["app"] else { return nil }
        var values: [Double?] = []
        for field in ["calories", "protein", "carbohydrate", "fat", "fibre"] {
            if field == "fibre", row[field] == .null { values.append(nil); continue }
            guard case .number(let amount)? = row[field], amount.isFinite, amount >= 0 else { return nil }
            values.append(amount)
        }
        let raw = app["nutrientValues"]
        let nutrients: [String: NativeNutrientAmount]
        if raw == nil || raw == .null { nutrients = [:] }
        else {
            guard let raw, case .object(_) = raw,
                  let data = try? JSONEncoder().encode(raw),
                  let decoded = try? JSONDecoder().decode([String: NativeNutrientAmount].self, from: data),
                  decoded.values.allSatisfy({ !$0.amount.isNaN && $0.amount >= 0 && NSDecimalNumber(decimal: $0.amount).doubleValue.isFinite }) else { return nil }
            nutrients = decoded
        }
        self.id = id; date = at; modified = stamp; macros = values; self.nutrients = nutrients
    }

    private static func normalized(_ amount: Double) -> Double { (amount * 1000).rounded() / 1000 }
    func matches(_ local: NativeNutritionEntry) -> Bool {
        // Old local rows may lack their remote modification stamp. In that case
        // exact semantic inputs below still prove the displayed numbers; do not
        // equate a HealthKit local revision to the remote revision.
        guard abs(date.timeIntervalSince(local.date)) <= 0.0011,
              local.modifiedAt.map({ NativeFoodDiarySync.millis($0) == modified }) ?? true else { return false }
        let localValues: [Decimal?] = [local.calories, local.protein, local.carbohydrate, local.fat, local.fibre]
        let values = localValues.map { number -> Double? in
            number.map { NSDecimalNumber(decimal: $0).doubleValue }
        }
        guard zip(macros, values).allSatisfy({ remote, local in
            switch (remote, local) {
            case (nil, nil): return true
            case (.some(let r), .some(let l)): return l.isFinite && l >= 0 && Self.normalized(r) == Self.normalized(l)
            default: return false
            }
        }) else { return false }
        let localNutrients = local.nutrientValues ?? [:]
        guard Set(nutrients.keys) == Set(localNutrients.keys) else { return false }
        return nutrients.allSatisfy { key, remote in
            guard let local = localNutrients[key], remote.estimateSource == local.estimateSource else { return false }
            let r = NSDecimalNumber(decimal: remote.amount).doubleValue, l = NSDecimalNumber(decimal: local.amount).doubleValue
            return l.isFinite && l >= 0 && abs(r - l) <= max(1, abs(r), abs(l)) * 1e-12
        }
    }
}
