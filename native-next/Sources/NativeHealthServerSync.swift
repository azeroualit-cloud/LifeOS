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
    /// Body and nutrition: what LifeOS reads and writes. Activity is not included (Nas 13/12, first option).
    static let kinds: [Kind] = [
        Kind(id: .bodyMass, unit: .gramUnit(with: .kilo), label: "kg"),
        Kind(id: .bodyFatPercentage, unit: .percent(), label: "%", scale: 100),
        Kind(id: .leanBodyMass, unit: .gramUnit(with: .kilo), label: "kg"),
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
    static var readTypes: Set<HKObjectType> { Set(kinds.compactMap { HKObjectType.quantityType(forIdentifier: $0.id) }) }

    /// Samples per page and per call to the server (the server accepts up to 1000).
    static let batch = 400
    static let anchorPrefix = "lifeos-health-anchor-106-"
    static let sentKey = "lifeos-health-sent-106"
    static let doneKey = "lifeos-health-done-106"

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
            for kind in Self.kinds {
                guard let type = HKObjectType.quantityType(forIdentifier: kind.id) else { continue }
                try await syncType(type, kind, read)
            }
            serverMissing = false
            complete = true; defaults.set(true, forKey: Self.doneKey)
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
            let page = try await anchored(type, from: anchor(kind.id))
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

    private func anchor(_ id: HKQuantityTypeIdentifier) -> HKQueryAnchor? {
        guard let data = defaults.data(forKey: Self.anchorPrefix + id.rawValue) else { return nil }
        return try? NSKeyedUnarchiver.unarchivedObject(ofClass: HKQueryAnchor.self, from: data)
    }
    private func save(_ anchor: HKQueryAnchor, for id: HKQuantityTypeIdentifier) {
        guard let data = try? NSKeyedArchiver.archivedData(withRootObject: anchor, requiringSecureCoding: true) else { return }
        defaults.set(data, forKey: Self.anchorPrefix + id.rawValue)
    }

    private struct Page { var samples: [HKQuantitySample]; var deleted: [HKDeletedObject]; var anchor: HKQueryAnchor? }
    private func anchored(_ type: HKQuantityType, from anchor: HKQueryAnchor?) async throws -> Page {
        try await withCheckedThrowingContinuation { continuation in
            let query = HKAnchoredObjectQuery(type: type, predicate: nil, anchor: anchor, limit: Self.batch) { _, samples, deleted, next, error in
                if let error { continuation.resume(throwing: error) }
                else { continuation.resume(returning: Page(samples: samples?.compactMap { $0 as? HKQuantitySample } ?? [], deleted: deleted ?? [], anchor: next)) }
            }
            health.execute(query)
        }
    }
}
