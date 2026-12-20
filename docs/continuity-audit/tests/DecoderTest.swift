import Foundation

// Stand-ins for iOS-only surfaces. IO is synthetic; mapper/sync methods are extracted unchanged.
enum NativeSupplementUnit: String { case gram, millilitre; var basisTitle: String {rawValue}; var quantityTitle: String {rawValue} }
struct NativeRequestRejected: Error { let message: String }
struct NativeOnlineSync { typealias Reader = (String,[JSONValue]) async throws -> JSONValue }
@MainActor final class NativeNutritionStore {
    static let shared = NativeNutritionStore()
    var entries: [NativeNutritionEntry] = []
    var onLocalChange: ((UUID)->Void)?
    var failWrite = false
    var writes = 0
    func applyRemoteDeletion(_ id: UUID) async -> Bool { entries.removeAll{$0.id == id}; return true }
    func applyRemote(_ e: NativeNutritionEntry) async -> Bool {
        writes += 1
        var pending = e
        pending.confirmed = !failWrite
        if let n = entries.firstIndex(where: {$0.id == e.id}) { entries[n] = pending }
        else { entries.append(pending) }
        return !failWrite
    }
}
@main struct DecoderTest {
    @MainActor static func main() async throws {
        let cases = try JSONDecoder().decode([String:JSONValue].self, from:Data(contentsOf:URL(fileURLWithPath:CommandLine.arguments[1])))
        let row = cases["valid"]!.object
        let healthy = NativeFoodDiarySync.entry(row)!
        precondition(healthy.supplementQuantity == 2 && healthy.supplementUnit == "capsule")
        precondition(healthy.nutrientValues?["magnesium"]?.amount == 70)
        precondition(healthy.sharedNutrientKeys == nil)
        let food = NativeFoodDiarySync.entry(cases["food"]!.object)!
        precondition(food.supplementQuantity == nil && food.nutrientValues?["magnesium"]?.amount == 70)
        for label in ["missing","wrongID","wrongType","noApp"] {
            let bad = NativeFoodDiarySync.entry(cases[label]!.object)!
            precondition(bad.supplementQuantity == nil && bad.nutrientValues == nil && bad.foodID == nil)
            precondition(bad.id == healthy.id && bad.foodName == healthy.foodName)
        }
        let suite = "lifeos.pulse.synthetic."+UUID().uuidString
        let defaults = UserDefaults(suiteName:suite)!
        defer { defaults.removePersistentDomain(forName:suite) }
        defaults.set(true,forKey:NativeFoodDiarySync.transferredKey)
        defaults.set(true,forKey:NativeFoodDiarySync.reconciledKey)
        let fake = NativeNutritionStore()
        let sync = NativeFoodDiarySync(defaults:defaults,store:fake)
        let reader: NativeOnlineSync.Reader = { method, args in
            precondition(method == "listFoodDiary")
            return .object(["entries": .array(args[0].number < row.amount("modified") ? [.object(row)] : [])])
        }
        fake.failWrite = true
        try await sync.sync(reader)
        precondition(fake.writes == 1 && fake.entries.first?.confirmed == false)
        precondition(defaults.double(forKey:NativeFoodDiarySync.cursorKey) == 0)
        fake.failWrite = false
        try await sync.sync(reader)
        #if RETRY_PENDING
        precondition(fake.writes == 2 && fake.entries.first?.confirmed == true)
        precondition(fake.entries.first?.supplementQuantity == 2 && fake.entries.first?.nutrientValues?["magnesium"]?.amount == 70)
        precondition(defaults.double(forKey:NativeFoodDiarySync.cursorKey) == row.amount("modified"))
        try await sync.sync(reader)
        precondition(fake.writes == 2)
        print("Candidate Swift: equal pending retry succeeds once, restores type/mg and advances cursor.")
        #else
        precondition(fake.writes == 1 && fake.entries.first?.confirmed == false)
        precondition(defaults.double(forKey:NativeFoodDiarySync.cursorKey) == row.amount("modified"))
        print("Release 111 Swift: well-formed web row preserves supplement and mg; legacy/malformed app blobs lose all typed extras; after simulated partial HealthKit failure the delta cursor skips retry.")
        #endif
    }
}
