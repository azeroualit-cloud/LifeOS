import Foundation
import HealthKit
import Combine

struct NativeHealthFoodEntry: Identifiable {
    let id: UUID
    let lifeOSID: UUID?
    let date: Date
    let name: String?
    let calories: Double
}

@MainActor final class NativeHealthStore: ObservableObject {
    @Published private(set) var days: [HealthDay] = []
    @Published private(set) var loading = false
    @Published private(set) var message: String?
    @Published private(set) var localDays: [HealthDay] = []
    /// HealthKit only: local pending entries remain separate and are never added here.
    @Published private(set) var nutrientsByDay: [Date: [HKQuantityTypeIdentifier: Double]] = [:]
    var nutrientTotals: [HKQuantityTypeIdentifier: Double] { nutrients(on: .now) }
    func nutrients(on date: Date) -> [HKQuantityTypeIdentifier: Double] { nutrientsByDay[calendar.startOfDay(for: date)] ?? [:] }
    func calories(on date: Date) -> Double? { days.first { calendar.isDate($0.date, inSameDayAs: date) }?.calories }
    @Published private(set) var nutrientMessage: String?
    @Published private(set) var nutrientFailures: Set<HKQuantityTypeIdentifier> = []
    private static let nutrientTypes: [HKQuantityTypeIdentifier] = [.dietaryProtein, .dietaryCarbohydrates, .dietaryFatTotal, .dietaryFiber]
    private static var readTypes: Set<HKObjectType> {
        // HEALTH-SYNC-106: the types sent to the database are asked here too, so iOS shows one permission sheet.
        Set(([HKQuantityTypeIdentifier.bodyMass, .dietaryEnergyConsumed] + nutrientTypes).map { HKObjectType.quantityType(forIdentifier: $0)! })
            .union(NativeHealthServerSync.readTypes)
    }
    /// HEALTH-SYNC-106: first day read from Apple Health (HealthKit has nothing before 2014).
    nonisolated static let historyStart = Date(timeIntervalSince1970: 1_388_534_400) // 1 Jan 2014
    private let health = HKHealthStore()
    private var didStart = false
    private var demo = false
    /// PERF-109: energy samples by day (oldest first) and their totals, built off the main thread at each read.
    /// The views asked for today's meals at every redraw and walked the whole history each time.
    private var foodByDay: [Date: [HKQuantitySample]] = [:]
    private var foodTotals: [Date: Double] = [:]
    private var weights: [HKQuantitySample] = []
    private let calendar = Calendar.current
    /// Uses the TDEE criteria chosen on the TDEE screen (defaults: build 92 calibration).
    var estimate: HealthEstimate? { NativeHealthMath.estimate(days, criteria: NativeHealthPreferences.shared.criteria) }
    /// 7-day average weight used by per-kg nutrition goals.
    var goalWeight: Double? { NativeNutritionGoals.averageWeight(days) }
    var goalTargets: NativeNutritionGoals.Targets? {
        NativeHealthPreferences.shared.goals.targets(tdee: estimate?.tdee, weight: goalWeight)
    }
    private var preferenceUpdates: AnyCancellable?
    init() {
        // Goals and criteria change derived values: redraw every observer of the store.
        preferenceUpdates = NativeHealthPreferences.shared.objectWillChange.sink { [weak self] _ in self?.objectWillChange.send() }
    }
    var available: Bool { HKHealthStore.isHealthDataAvailable() }

    var todayCalories: Double? {
        days.first(where: { calendar.isDateInToday($0.date) })?.calories
    }

    var todayFoodEntries: [NativeHealthFoodEntry] { foodEntries(on: .now) }

    func foodEntries(on date: Date) -> [NativeHealthFoodEntry] {
        (foodByDay[calendar.startOfDay(for: date)] ?? []).reversed().compactMap { sample in
            let calories = sample.quantity.doubleValue(for: .kilocalorie())
            guard calories.isFinite, calories >= 0 else { return nil }
            return NativeHealthFoodEntry(id: sample.uuid, lifeOSID: NativeHealthRepair.lifeOSID(sample.metadata?[HKMetadataKeySyncIdentifier] as? String), date: sample.startDate,
                name: sample.metadata?[HKMetadataKeyFoodType] as? String, calories: calories)
        }
    }

    func start(demo: Bool) async {
        guard !didStart else { return }
        didStart = true; self.demo = demo
        if demo {
            #if DEBUG
            if !ProcessInfo.processInfo.arguments.contains("--empty-home") { days = NativeHealthMath.demo() }
            NativeNutritionStore.shared.showDemoDiary()
            if ProcessInfo.processInfo.arguments.contains("--health-week-review") {
                nutrientsByDay = Dictionary(uniqueKeysWithValues: days.enumerated().map { index, day in
                    (day.date, [.dietaryProtein: Double(115 + index % 7), .dietaryCarbohydrates: 220, .dietaryFatTotal: 65, .dietaryFiber: 25])
                })
            }
            #endif
            return
        }
        guard available else { message = "Salute non è disponibile su questo dispositivo."; return }
        loading = true
        do {
            let types = Self.readTypes
            let status = try await health.statusForAuthorizationRequest(toShare: [], read: types)
            loading = false
            if status == .shouldRequest { await connect() }
            else { await refresh() }
        } catch {
            loading = false
            message = "Salute non è accessibile. Verifica che la firma dell’app includa HealthKit. Controlla i permessi in Impostazioni > Salute."
        }
    }
    func connect() async {
        guard !demo, !loading else { return }
        guard available else { message = "Salute non è disponibile su questo dispositivo."; return }
        loading = true; message = nil
        do {
            let types = Self.readTypes
            try await health.requestAuthorization(toShare: [], read: types)
            loading = false
            await refresh()
        } catch {
            days = []; setFood([]); weights = []; nutrientsByDay = [:]; nutrientFailures = []
            rebuild()
            loading = false; message = "Accesso a Salute non completato. Verifica i permessi in Impostazioni > Salute."
        }
    }
    func refresh() async {
        guard !demo, !loading, available else { return }
        loading = true; message = nil
        defer { loading = false }
        do {
            // HEALTH-SYNC-106 (Nas 13/12): the whole history, not only the last 6 months.
            let start = Self.historyStart
            let end = Date()
            // PERF-109: the six HealthKit reads run together (they ran one after the other), and the per-day sums
            // over twelve years of samples are made off the main thread.
            async let weightRead = samples(.bodyMass, start: start, end: end)
            async let foodRead = samples(.dietaryEnergyConsumed, start: start, end: end)
            async let nutrientRead = readNutrients(start: start, end: end)
            let newWeights = try await weightRead
            var newFood = try await foodRead
            // HEALTH-REPAIR-104 (Nas 11/12: macro manuali spariti da Apple Salute): meals still in the LifeOS diary
            // whose energy sample is gone from Apple Health are written again (same ids, higher version).
            let present = Set(newFood.compactMap { NativeHealthRepair.lifeOSID($0.metadata?[HKMetadataKeySyncIdentifier] as? String) })
            let missing = NativeHealthRepair.missing(NativeNutritionStore.shared.entries, inHealth: present, now: end, calendar: calendar)
            if !missing.isEmpty, await NativeNutritionStore.shared.restoreInHealth(missing) > 0 {
                newFood = try await samples(.dietaryEnergyConsumed, start: start, end: end)
            }
            weights = newWeights
            let dayCalendar = self.calendar, sorted = newFood
            let index = await Task.detached(priority: .userInitiated) { Self.indexFood(sorted, calendar: dayCalendar) }.value
            foodByDay = index.byDay; foodTotals = index.totals
            rebuild()
            // Each read has an independent outcome; one failure must not hide other nutrients.
            // Every readable HealthKit source contributes; the local journal is not added.
            let (totals, failures) = await nutrientRead
            if nutrientsByDay != totals { nutrientsByDay = totals }
            if nutrientFailures != failures { nutrientFailures = failures }
            nutrientMessage = failures.isEmpty ? nil : "Alcuni nutrienti non sono stati letti. Aggiorna per riprovare."

        } catch {
            // Clear old samples rather than continuing to expose stale or revoked data.
            days = []; setFood([]); weights = []; nutrientsByDay = [:]; nutrientFailures = []
            rebuild()
            message = "Lettura Salute non riuscita. Sblocca iPhone e riprova; verifica anche la firma HealthKit dell’app."
        }
    }
    private func setFood(_ samples: [HKQuantitySample]) {
        let index = Self.indexFood(samples, calendar: calendar)
        foodByDay = index.byDay; foodTotals = index.totals
    }
    /// PERF-109: same grouping and sums as before (calorieTotals, nutrientTotal), once per read.
    nonisolated static func indexFood(_ samples: [HKQuantitySample], calendar: Calendar) -> (byDay: [Date: [HKQuantitySample]], totals: [Date: Double]) {
        (Dictionary(grouping: samples) { calendar.startOfDay(for: $0.startDate) }, calorieTotals(samples, calendar: calendar))
    }
    private func readNutrients(start: Date, end: Date) async -> (totals: [Date: [HKQuantityTypeIdentifier: Double]], failures: Set<HKQuantityTypeIdentifier>) {
        let dayCalendar = self.calendar
        var reads: [HKQuantityTypeIdentifier: [HKQuantitySample]] = [:]
        var failures: Set<HKQuantityTypeIdentifier> = []
        await withTaskGroup(of: (HKQuantityTypeIdentifier, [HKQuantitySample]?).self) { group in
            for type in Self.nutrientTypes {
                group.addTask { [weak self] in (type, try? await self?.samples(type, start: start, end: end)) }
            }
            for await (type, values) in group {
                if let values { reads[type] = values } else { failures.insert(type) }
            }
        }
        let collected = reads
        let totals = await Task.detached(priority: .userInitiated) { () -> [Date: [HKQuantityTypeIdentifier: Double]] in
            var totals: [Date: [HKQuantityTypeIdentifier: Double]] = [:]
            for (type, values) in collected {
                for (day, rows) in Dictionary(grouping: values, by: { dayCalendar.startOfDay(for: $0.startDate) }) {
                    if let value = Self.nutrientTotal(rows) { totals[day, default: [:]][type] = value }
                }
            }
            return totals
        }.value
        return (totals, failures)
    }
    enum WeightSaveError: LocalizedError {
        case invalid, unavailable, denied, busy
        var errorDescription: String? {
            switch self {
            case .invalid: return "Inserisci un peso valido in kg e una data non futura."
            case .unavailable: return "Apple Health non è disponibile su questo dispositivo."
            case .denied: return "Consenti a Life OS di scrivere il peso in Impostazioni > Salute, poi riprova."
            case .busy: return "Attendi il completamento della lettura di Salute e riprova."
            }
        }
    }
    func saveWeight(_ kilograms: Double, at date: Date, requestID: UUID? = nil) async throws {
        guard kilograms.isFinite, kilograms > 0, kilograms <= 500, date <= Date() else { throw WeightSaveError.invalid }
        guard !loading else { throw WeightSaveError.busy }
        if demo {
            #if DEBUG
            let day = calendar.startOfDay(for: date)
            // Match HealthKit's latest-measurement-per-day presentation in the test fixture.
            if let index = days.firstIndex(where: { $0.date == day }) { days[index].weight = kilograms }
            else { days.append(HealthDay(date: day, weight: kilograms)); days.sort { $0.date < $1.date } }
            return
            #else
            throw WeightSaveError.unavailable
            #endif
        }
        guard available else { throw WeightSaveError.unavailable }
        loading = true
        defer { loading = false }
        let type = HKObjectType.quantityType(forIdentifier: .bodyMass)!
        let readTypes: Set<HKObjectType> = [type, HKObjectType.quantityType(forIdentifier: .dietaryEnergyConsumed)!]
        try await health.requestAuthorization(toShare: [type], read: readTypes)
        guard health.authorizationStatus(for: type) == .sharingAuthorized else { throw WeightSaveError.denied }
        let metadata: [String: Any]? = requestID.map { [HKMetadataKeySyncIdentifier: "lifeos-weight-" + $0.uuidString, HKMetadataKeySyncVersion: NSNumber(value: 1)] }
        let sample = HKQuantitySample(type: type, quantity: HKQuantity(unit: .gramUnit(with: .kilo), doubleValue: kilograms), start: date, end: date, metadata: metadata)
        try await health.save(sample)
        weights.append(sample)
        message = nil
        rebuild()
        NotificationCenter.default.post(name: .lifeOSWeightSaved, object: nil)
    }

    func setLegacyRecords(_ records: [Record]) {
        let local = NativeHealthLegacy.days(records, calendar: calendar)
        guard local != localDays else { return }
        localDays = local
        if !demo { rebuild() }
    }
    func waitUntilIdle() async throws {
        while loading { try await Task.sleep(nanoseconds: 50_000_000) }
        try Task.checkCancellation()
    }
    func rebuild() {
        guard !demo else { return }
        var result = Dictionary(localDays.map { ($0.date, $0) }, uniquingKeysWith: { _, last in last })
        for sample in weights.sorted(by: { $0.startDate < $1.startDate }) {
            let value = sample.quantity.doubleValue(for: .gramUnit(with: .kilo))
            guard value.isFinite, value > 0 else { continue }
            let day = calendar.startOfDay(for: sample.startDate)
            var item = result[day] ?? HealthDay(date: day)
            item.weight = value // latest sample for a day
            result[day] = item
        }
        for (day, calories) in foodTotals {
            var item = result[day] ?? HealthDay(date: day)
            item.calories = calories // HealthKit wins over a local fallback, never sum both.
            result[day] = item
        }
        days = result.values.sorted { $0.date < $1.date }
        if days.isEmpty {
            message = "Nessun dato leggibile. Potrebbero mancare le registrazioni o i permessi: iOS non distingue questi casi."
        }
    }
    /// Every returned HealthKit energy sample contributes, irrespective of source app.
    nonisolated static func calorieTotals(_ samples: [HKQuantitySample], calendar: Calendar = .current) -> [Date: Double] {
        var totals: [Date: Double] = [:]
        for sample in samples {
            let value = sample.quantity.doubleValue(for: .kilocalorie())
            guard value.isFinite, value >= 0 else { continue }
            totals[calendar.startOfDay(for: sample.startDate), default: 0] += value
        }
        return totals
    }
    /// nil means no readable sample; zero is a valid recorded quantity.
    nonisolated static func nutrientTotal(_ samples: [HKQuantitySample]) -> Double? {
        let values = samples.map { $0.quantity.doubleValue(for: .gram()) }.filter { $0.isFinite && $0 >= 0 }
        return values.isEmpty ? nil : values.reduce(0, +)
    }
    private func samples(_ identifier: HKQuantityTypeIdentifier, start: Date, end: Date) async throws -> [HKQuantitySample] {
        let type = HKObjectType.quantityType(forIdentifier: identifier)!
        let predicate = HKQuery.predicateForSamples(withStart: start, end: end, options: .strictStartDate)
        return try await withCheckedThrowingContinuation { continuation in
            let query = HKSampleQuery(sampleType: type, predicate: predicate, limit: HKObjectQueryNoLimit,
                                      sortDescriptors: [NSSortDescriptor(key: HKSampleSortIdentifierStartDate, ascending: true)]) { _, samples, error in
                if let error { continuation.resume(throwing: error) }
                else { continuation.resume(returning: samples as? [HKQuantitySample] ?? []) }
            }
            health.execute(query)
        }
    }
}

/// HEALTH-REPAIR-104: the LifeOS diary is the source of truth for meals; Apple Health only receives copies.
/// HEALTH-SYNC-106: the check covers the whole history (Apple Health is now read from 2014), at most
/// `perRead` meals per read, newest first, so an old gap is closed over a few reads without a burst of writes.
/// A rewritten meal keeps its sync identifier with a higher version, so Apple Health keeps one copy; the
/// database follows Health 1:1 (the new sample arrives, the old uuid is removed), so no duplicate stays there either.
enum NativeHealthRepair {
    static let prefix = "lifeos-nutrition-"
    /// Meals written again at most on each read of Apple Health.
    static let perRead = 60

    /// The diary id written in the energy sample's sync identifier («lifeos-nutrition-<uuid>-3»).
    static func lifeOSID(_ syncIdentifier: String?) -> UUID? {
        guard let key = syncIdentifier, key.hasPrefix(prefix), key.hasSuffix("-3") else { return nil }
        return UUID(uuidString: String(key.dropFirst(prefix.count).dropLast(2)))
    }

    /// Confirmed diary meals with energy that Apple Health no longer has, the newest `perRead`.
    /// Nothing is reported when Apple Health shows no LifeOS meal at all (reading not allowed or not finished):
    /// rewriting everything in that case would only repeat the same writes at every read.
    static func missing(_ entries: [NativeNutritionEntry], inHealth: Set<UUID>, now: Date, calendar: Calendar = .current) -> Set<UUID> {
        guard !inHealth.isEmpty else { return [] }
        let lost = entries.filter {
            $0.confirmed && $0.deletionPending != true && $0.nutritionNotDeclared != true
                && $0.date >= NativeHealthStore.historyStart && $0.date <= now && !inHealth.contains($0.id)
        }
        return Set(lost.sorted { $0.date > $1.date }.prefix(perRead).map(\.id))
    }
}
