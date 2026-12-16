import Foundation
import HealthKit
import UIKit

/// HEALTH-SYNC-106 (Nas 13/12: «sincronizzarsi completamente 1:1 con Apple Health, anche le entry di mesi fa»).
/// Apple Health → LifeOS database, one row per Health sample (its uuid), the whole history.
/// Every type is read with an anchored query in pages of `batch`: new or changed samples are sent with
/// `importHealthSamples`, samples deleted in Health with `deleteHealthSamples`. The anchor of a type is
/// saved only after the server confirmed the page, so a sync stopped halfway (app closed, no network,
/// iPhone locked) starts again from the last confirmed page and never sends a page twice into two rows.
/// A Worker without these methods («Operazione non disponibile») leaves everything as it is.
@MainActor final class NativeHealthServerSync: ObservableObject {
    static let shared = NativeHealthServerSync()
    typealias Reader = NativeOnlineSync.Reader

    struct Kind {
        let id: HKQuantityTypeIdentifier
        let unit: HKUnit
        let label: String
        var scale: Double = 1
    }

    private static let mg = HKUnit.gramUnit(with: .milli)
    private static let mcg = HKUnit.gramUnit(with: .micro)
    /// Weight and nutrition, sample by sample (Nas 13/12: «allenamenti, alimentazione e peso […] passi si, calorie attive no,
    /// macro micro alcol si, sonno battito no»). Workouts and daily steps are handled below.
    static let kinds: [Kind] = [
        Kind(id: .bodyMass, unit: .gramUnit(with: .kilo), label: "kg"),
        Kind(id: .dietaryEnergyConsumed, unit: .kilocalorie(), label: "kcal"),
        Kind(id: .dietaryProtein, unit: .gram(), label: "g"),
        Kind(id: .dietaryCarbohydrates, unit: .gram(), label: "g"),
        Kind(id: .dietaryFatTotal, unit: .gram(), label: "g"),
        Kind(id: .dietaryFiber, unit: .gram(), label: "g"),
        Kind(id: .dietarySugar, unit: .gram(), label: "g"),
        Kind(id: .dietaryFatSaturated, unit: .gram(), label: "g"),
        Kind(id: .dietaryFatMonounsaturated, unit: .gram(), label: "g"),
        Kind(id: .dietaryFatPolyunsaturated, unit: .gram(), label: "g"),
        Kind(id: .dietaryCholesterol, unit: mg, label: "mg"),
        Kind(id: .dietarySodium, unit: mg, label: "mg"),
        Kind(id: .dietaryPotassium, unit: mg, label: "mg"),
        Kind(id: .dietaryCalcium, unit: mg, label: "mg"),
        Kind(id: .dietaryIron, unit: mg, label: "mg"),
        Kind(id: .dietaryMagnesium, unit: mg, label: "mg"),
        Kind(id: .dietaryPhosphorus, unit: mg, label: "mg"),
        Kind(id: .dietaryZinc, unit: mg, label: "mg"),
        Kind(id: .dietaryCopper, unit: mg, label: "mg"),
        Kind(id: .dietaryManganese, unit: mg, label: "mg"),
        Kind(id: .dietaryChloride, unit: mg, label: "mg"),
        Kind(id: .dietaryVitaminC, unit: mg, label: "mg"),
        Kind(id: .dietaryVitaminE, unit: mg, label: "mg"),
        Kind(id: .dietaryThiamin, unit: mg, label: "mg"),
        Kind(id: .dietaryRiboflavin, unit: mg, label: "mg"),
        Kind(id: .dietaryNiacin, unit: mg, label: "mg"),
        Kind(id: .dietaryPantothenicAcid, unit: mg, label: "mg"),
        Kind(id: .dietaryVitaminB6, unit: mg, label: "mg"),
        Kind(id: .dietaryCaffeine, unit: mg, label: "mg"),
        Kind(id: .dietaryVitaminA, unit: mcg, label: "µg"),
        Kind(id: .dietaryVitaminD, unit: mcg, label: "µg"),
        Kind(id: .dietaryVitaminK, unit: mcg, label: "µg"),
        Kind(id: .dietaryVitaminB12, unit: mcg, label: "µg"),
        Kind(id: .dietaryFolate, unit: mcg, label: "µg"),
        Kind(id: .dietaryBiotin, unit: mcg, label: "µg"),
        Kind(id: .dietaryIodine, unit: mcg, label: "µg"),
        Kind(id: .dietarySelenium, unit: mcg, label: "µg"),
        Kind(id: .dietaryChromium, unit: mcg, label: "µg"),
        Kind(id: .dietaryMolybdenum, unit: mcg, label: "µg"),
        Kind(id: .dietaryWater, unit: .literUnit(with: .milli), label: "mL"),
        Kind(id: .numberOfAlcoholicBeverages, unit: .count(), label: "count"),
    ]
    /// Asked together with the Health screen's own types, so iOS shows one permission sheet.
    static var readTypes: Set<HKObjectType> {
        Set(kinds.compactMap { HKObjectType.quantityType(forIdentifier: $0.id) } + [HKObjectType.workoutType(), HKQuantityType(.stepCount)])
    }

    /// Samples per page and per call to the server (the server accepts up to 1000).
    static let batch = 400
    static let anchorPrefix = "lifeos-health-anchor-106-"
    static let sentKey = "lifeos-health-sent-106"
    static let doneKey = "lifeos-health-done-106"
    static let workoutAnchorKey = "lifeos-health-anchor-106-workouts"
    static let stepsFromKey = "lifeos-health-steps-from-106"

    @Published private(set) var running = false
    /// Samples confirmed by the server since the first sync (new and changed ones).
    @Published private(set) var sent: Int
    /// The whole history reached the server at least once.
    @Published private(set) var complete: Bool
    @Published private(set) var serverMissing = false
    @Published private(set) var problem: String?
    @Published private(set) var lastRun: Date?

    private let defaults: UserDefaults
    private let health = HKHealthStore()
    private var task: Task<Void, Never>?
    private var background: UIBackgroundTaskIdentifier = .invalid
    private func endBackground() {
        guard background != .invalid else { return }
        UIApplication.shared.endBackgroundTask(background); background = .invalid
    }

    init(defaults: UserDefaults = .standard) {
        self.defaults = defaults
        sent = defaults.integer(forKey: Self.sentKey)
        complete = defaults.bool(forKey: Self.doneKey)
        #if DEBUG
        if ProcessInfo.processInfo.arguments.contains("--health-sync-demo") { sent = 18_432; complete = true; lastRun = Date() }
        #endif
    }

    /// Starts a sync if none is running. It never blocks the caller: the online sync goes on with the rest.
    func start(_ read: @escaping Reader) {
        guard task == nil, HKHealthStore.isHealthDataAvailable() else { return }
        task = Task { [weak self] in
            await self?.run(read)
            self?.task = nil
        }
    }

    func run(_ read: Reader) async {
        // Before iOS asked for every type, a read returns nothing: wait for the Health screen's permission sheet.
        guard let status = try? await health.statusForAuthorizationRequest(toShare: [], read: Self.readTypes), status == .unnecessary else { return }
        running = true; problem = nil
        // A few more seconds when the app goes to the background; the anchors keep the rest for later.
        background = UIApplication.shared.beginBackgroundTask(withName: "lifeos-health-sync") { [weak self] in
            self?.task?.cancel(); self?.endBackground()
        }
        defer { running = false; lastRun = Date(); endBackground() }
        do {
            // HEALTH-B6-109: one type the server refuses (VitaminB6 did, for its digit) must not stop the others:
            // until 14/12 B6, B12, water, alcohol, workouts and steps never reached the database.
            var refused = 0
            func each(_ step: () async throws -> Void) async throws {
                do { try await step() }
                catch let error as NativeRequestRejected where !error.message.contains("Operazione non disponibile") { refused += 1 }
            }
            for kind in Self.kinds {
                guard let type = HKObjectType.quantityType(forIdentifier: kind.id) else { continue }
                try await each { try await syncType(type, kind, read) }
            }
            try await each { try await syncWorkouts(read) }
            try await each { try await syncSteps(read) }
            serverMissing = false
            if refused > 0 { problem = "Alcuni dati di Salute non sono stati accettati dal server: riprovo al prossimo aggiornamento." }
            else { complete = true; defaults.set(true, forKey: Self.doneKey) }
        } catch let error as NativeRequestRejected where error.message.contains("Operazione non disponibile") {
            serverMissing = true // Worker not updated yet: nothing is lost, the anchors did not move.
        } catch is CancellationError {
        } catch {
            problem = "Sincronizzazione con Salute sospesa, riprendo al prossimo aggiornamento."
        }
    }

    private func syncType(_ type: HKQuantityType, _ kind: Kind, _ read: Reader) async throws {
        while true {
            try Task.checkCancellation()
            let page = try await anchored(type, from: anchor(kind.id), of: HKQuantitySample.self)
            let rows = page.samples.compactMap { Self.row($0, kind) }
            if !rows.isEmpty { _ = try await read("importHealthSamples", [.array(rows)]) }
            let gone = page.deleted.map { JSONValue.string($0.uuid.uuidString) }
            if !gone.isEmpty { _ = try await read("deleteHealthSamples", [.array(gone)]) }
            // An empty page keeps the old anchor: a type read without permission is read again from the start later.
            if let next = page.anchor, !page.samples.isEmpty || !page.deleted.isEmpty { save(next, for: kind.id) }
            if !rows.isEmpty { sent += rows.count; defaults.set(sent, forKey: Self.sentKey) }
            if page.samples.count + page.deleted.count < Self.batch || page.anchor == nil { return }
        }
    }

    // MARK: Mapping

    nonisolated static func row(_ sample: HKQuantitySample, _ kind: Kind) -> JSONValue? {
        guard sample.quantity.is(compatibleWith: kind.unit) else { return nil }
        let value = sample.quantity.doubleValue(for: kind.unit) * kind.scale
        guard value.isFinite else { return nil }
        var row: Record = [
            "uuid": .string(sample.uuid.uuidString),
            "type": .string(kind.id.rawValue),
            "start": .string(NativeFoodDiarySync.iso(sample.startDate)),
            "end": .string(NativeFoodDiarySync.iso(sample.endDate)),
            "value": .number(value),
            "unit": .string(kind.label),
            "source": .string(sample.sourceRevision.source.name),
        ]
        if let id = sample.metadata?[HKMetadataKeySyncIdentifier] as? String { row["syncId"] = .string(id) }
        if let version = sample.metadata?[HKMetadataKeySyncVersion] as? NSNumber { row["syncVersion"] = .number(version.doubleValue) }
        if let food = sample.metadata?[HKMetadataKeyFoodType] as? String { row["food"] = .string(food) }
        return .object(row)
    }

    // MARK: Anchors

    private func anchor(_ id: HKQuantityTypeIdentifier) -> HKQueryAnchor? { anchor(key: Self.anchorPrefix + id.rawValue) }
    private func anchor(key: String) -> HKQueryAnchor? {
        guard let data = defaults.data(forKey: key) else { return nil }
        return try? NSKeyedUnarchiver.unarchivedObject(ofClass: HKQueryAnchor.self, from: data)
    }
    private func save(_ anchor: HKQueryAnchor, for id: HKQuantityTypeIdentifier) { save(anchor, key: Self.anchorPrefix + id.rawValue) }
    private func save(_ anchor: HKQueryAnchor, key: String) {
        guard let data = try? NSKeyedArchiver.archivedData(withRootObject: anchor, requiringSecureCoding: true) else { return }
        defaults.set(data, forKey: key)
    }

    private struct Page<Sample: HKSample> { var samples: [Sample]; var deleted: [HKDeletedObject]; var anchor: HKQueryAnchor? }
    private func anchored<Sample: HKSample>(_ type: HKSampleType, from anchor: HKQueryAnchor?, of _: Sample.Type = Sample.self) async throws -> Page<Sample> {
        try await withCheckedThrowingContinuation { continuation in
            let query = HKAnchoredObjectQuery(type: type, predicate: nil, anchor: anchor, limit: Self.batch) { _, samples, deleted, next, error in
                if let error { continuation.resume(throwing: error) }
                else { continuation.resume(returning: Page(samples: samples?.compactMap { $0 as? Sample } ?? [], deleted: deleted ?? [], anchor: next)) }
            }
            health.execute(query)
        }
    }

    // MARK: Workouts and steps

    /// Workouts 1:1 like the other samples: duration in minutes, activity, distance and energy in `detail`.
    private func syncWorkouts(_ read: Reader) async throws {
        while true {
            try Task.checkCancellation()
            let page = try await anchored(HKObjectType.workoutType(), from: anchor(key: Self.workoutAnchorKey), of: HKWorkout.self)
            let rows = page.samples.map(Self.row)
            if !rows.isEmpty { _ = try await read("importHealthSamples", [.array(rows)]) }
            let gone = page.deleted.map { JSONValue.string($0.uuid.uuidString) }
            if !gone.isEmpty { _ = try await read("deleteHealthSamples", [.array(gone)]) }
            if let next = page.anchor, !page.samples.isEmpty || !page.deleted.isEmpty { save(next, key: Self.workoutAnchorKey) }
            if !rows.isEmpty { sent += rows.count; defaults.set(sent, forKey: Self.sentKey) }
            if page.samples.count + page.deleted.count < Self.batch || page.anchor == nil { return }
        }
    }

    nonisolated static func row(_ workout: HKWorkout) -> JSONValue {
        var detail: Record = ["activity": .string(NativeWorkout.name(workout.workoutActivityType)), "code": .number(Double(workout.workoutActivityType.rawValue))]
        if let metres = workout.totalDistance?.doubleValue(for: .meter()), metres.isFinite, metres > 0 { detail["km"] = .number((metres / 10).rounded() / 100) }
        if let kcal = workout.totalEnergyBurned?.doubleValue(for: .kilocalorie()), kcal.isFinite, kcal > 0 { detail["kcal"] = .number(kcal.rounded()) }
        return .object([
            "uuid": .string(workout.uuid.uuidString),
            "type": .string("HKWorkoutTypeIdentifier"),
            "start": .string(NativeFoodDiarySync.iso(workout.startDate)),
            "end": .string(NativeFoodDiarySync.iso(workout.endDate)),
            "value": .number((workout.duration / 60 * 10).rounded() / 10),
            "unit": .string("min"),
            "source": .string(workout.sourceRevision.source.name),
            "detail": .object(detail),
        ])
    }

    /// Steps as one row per day with the total iOS shows in Salute (iPhone and Watch are not counted twice):
    /// the raw step samples are hundreds a day. Each run sends again the last 3 days, which can still change.
    private func syncSteps(_ read: Reader) async throws {
        let calendar = Calendar.current
        let today = calendar.startOfDay(for: Date())
        let saved = defaults.object(forKey: Self.stepsFromKey) as? Date
        let from = saved.flatMap { calendar.date(byAdding: .day, value: -3, to: $0) } ?? NativeHealthStore.historyStart
        let totals = try await dailySteps(from: from, calendar: calendar)
        let rows = totals.map { Self.stepRow(day: $0.day, steps: $0.steps, calendar: calendar) }
        for start in stride(from: 0, to: rows.count, by: Self.batch) {
            try Task.checkCancellation()
            _ = try await read("importHealthSamples", [.array(Array(rows[start..<min(rows.count, start + Self.batch)]))])
        }
        if !rows.isEmpty { defaults.set(today, forKey: Self.stepsFromKey) }
    }

    /// The same id for the same day, so a day sent again replaces its row.
    nonisolated static func stepRow(day: Date, steps: Double, calendar: Calendar = .current) -> JSONValue {
        let parts = calendar.dateComponents([.year, .month, .day], from: day)
        let number = (parts.year ?? 0) * 10_000 + (parts.month ?? 0) * 100 + (parts.day ?? 0)
        let end = calendar.date(byAdding: .day, value: 1, to: day) ?? day
        return .object([
            "uuid": .string("00000000-0000-4000-8000-" + String(String(number).suffix(12)).leftPadded(to: 12)),
            "type": .string("HKQuantityTypeIdentifierStepCount"),
            "start": .string(NativeFoodDiarySync.iso(day)),
            "end": .string(NativeFoodDiarySync.iso(end)),
            "value": .number(steps.rounded()),
            "unit": .string("count"),
            "source": .string("Totale del giorno"),
        ])
    }

    private func dailySteps(from: Date, calendar: Calendar) async throws -> [(day: Date, steps: Double)] {
        let start = calendar.startOfDay(for: from)
        let type = HKQuantityType(.stepCount)
        return try await withCheckedThrowingContinuation { continuation in
            let query = HKStatisticsCollectionQuery(quantityType: type, quantitySamplePredicate: HKQuery.predicateForSamples(withStart: start, end: Date()),
                                                    options: .cumulativeSum, anchorDate: start, intervalComponents: DateComponents(day: 1))
            query.initialResultsHandler = { _, collection, error in
                if let error { continuation.resume(throwing: error); return }
                var out: [(day: Date, steps: Double)] = []
                collection?.enumerateStatistics(from: start, to: Date()) { statistics, _ in
                    if let steps = statistics.sumQuantity()?.doubleValue(for: .count()), steps > 0 { out.append((statistics.startDate, steps)) }
                }
                continuation.resume(returning: out)
            }
            health.execute(query)
        }
    }
}

private extension String {
    func leftPadded(to length: Int) -> String { count >= length ? self : String(repeating: "0", count: length - count) + self }
}

/// A workout from Apple Health, for the calendar agenda (Nas 13/12: «allenamenti (che poi posso vedere anche sul calendario)»).
struct NativeWorkout: Identifiable, Equatable {
    let id: UUID
    let start: Date
    let end: Date
    let name: String
    let kilometres: Double?
    var minutes: Int { max(1, Int((end.timeIntervalSince(start) / 60).rounded())) }
    var detail: String {
        var parts = [String(minutes) + " min"]
        if let kilometres { parts.append(kilometres.formatted(.number.precision(.fractionLength(1))) + " km") }
        return parts.joined(separator: " · ")
    }

    nonisolated static func name(_ type: HKWorkoutActivityType) -> String {
        switch type {
        case .traditionalStrengthTraining, .functionalStrengthTraining: "Forza"
        case .running: "Corsa"
        case .walking: "Camminata"
        case .cycling: "Bici"
        case .swimming: "Nuoto"
        case .highIntensityIntervalTraining: "HIIT"
        case .hiking: "Escursione"
        case .yoga: "Yoga"
        case .elliptical: "Ellittica"
        case .rowing: "Vogatore"
        case .stairClimbing, .stairs: "Scale"
        case .soccer: "Calcio"
        case .coreTraining: "Core"
        case .mixedCardio: "Cardio"
        case .cooldown: "Defaticamento"
        case .flexibility: "Mobilità"
        case .boxing, .kickboxing, .martialArts: "Combattimento"
        case .pilates: "Pilates"
        case .tennis: "Tennis"
        default: "Allenamento"
        }
    }
}

/// Workouts by civil day, read from Apple Health for the calendar (last 400 days, at most every 2 minutes).
@MainActor final class NativeHealthWorkouts: ObservableObject {
    static let shared = NativeHealthWorkouts()
    @Published private(set) var byDay: [String: [NativeWorkout]] = [:]
    private let health = HKHealthStore()
    private var loadedAt = Date.distantPast

    func load() async {
        #if DEBUG
        if ProcessInfo.processInfo.arguments.contains("--demo-workouts") { showDemo(); return }
        if ProcessInfo.processInfo.arguments.contains("--visual-test") { return }
        #endif
        guard HKHealthStore.isHealthDataAvailable(), Date().timeIntervalSince(loadedAt) > 120 else { return }
        loadedAt = Date()
        let start = Calendar.current.date(byAdding: .day, value: -400, to: Date()) ?? Date()
        let workouts: [HKWorkout] = await withCheckedContinuation { continuation in
            let query = HKSampleQuery(sampleType: HKObjectType.workoutType(), predicate: HKQuery.predicateForSamples(withStart: start, end: Date()),
                                      limit: HKObjectQueryNoLimit, sortDescriptors: [NSSortDescriptor(key: HKSampleSortIdentifierStartDate, ascending: true)]) { _, samples, _ in
                continuation.resume(returning: samples?.compactMap { $0 as? HKWorkout } ?? [])
            }
            health.execute(query)
        }
        byDay = Dictionary(grouping: workouts.map { workout in
            let metres = workout.totalDistance?.doubleValue(for: .meter())
            return NativeWorkout(id: workout.uuid, start: workout.startDate, end: workout.endDate, name: NativeWorkout.name(workout.workoutActivityType),
                                 kilometres: metres.flatMap { $0 > 0 ? $0 / 1000 : nil })
        }, by: { CivilDate.day($0.start) })
    }

    #if DEBUG
    private func showDemo() {
        guard byDay.isEmpty else { return }
        let calendar = Calendar.current, today = calendar.startOfDay(for: Date())
        func at(_ days: Int, _ hour: Int, _ minutes: Int) -> Date { calendar.date(byAdding: .minute, value: hour * 60, to: calendar.date(byAdding: .day, value: days, to: today)!)!.addingTimeInterval(Double(minutes) * 60) }
        let list = [
            NativeWorkout(id: UUID(), start: at(0, 18, 30), end: at(0, 19, 40), name: "Forza", kilometres: nil),
            NativeWorkout(id: UUID(), start: at(0, 7, 0), end: at(0, 7, 32), name: "Corsa", kilometres: 5.2),
        ]
        byDay = Dictionary(grouping: list.sorted { $0.start < $1.start }, by: { CivilDate.day($0.start) })
    }
    #endif
}
