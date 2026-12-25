import XCTest
@testable import LifeOSProbe

final class NativeDailyNutritionPresentationTests: XCTestCase {
    private let day = "2026-09-11"
    private let origin = URL(string: "https://daily-test.invalid")!
    private let aID = UUID(uuidString: "AAAAAAAA-AAAA-4AAA-AAAA-AAAAAAAAAAAA")!
    private let bID = UUID(uuidString: "BBBBBBBB-BBBB-4BBB-BBBB-BBBBBBBBBBBB")!
    private let stamp = Date(timeIntervalSince1970: 1_788_819_000)
    private func local(_ id: UUID, protein: Decimal = 10, zinc: Decimal = 2) -> NativeNutritionEntry {
        let at = NativeFoodDiarySync.date("2026-09-11T13:00:00.000+02:00")!
        return NativeNutritionEntry(id: id, revision: 1, date: at, protein: protein, carbohydrate: 20, fat: 5,
                                    confirmed: true, fibre: nil, labelCalories: 165, foodName: "Synthetic portion",
                                    nutrientValues: ["zinc": .init(amount: zinc, estimateSource: nil)], modifiedAt: stamp)
    }
    private func key(_ entries: [NativeNutritionEntry], sync: Date? = nil, date: String? = nil, server: URL? = nil,
                     signIn: Bool = false) -> NativeDailyNutritionKey {
        .init(origin: server ?? origin, day: date ?? day, entries: entries, lastSync: sync, active: true, syncing: false, signIn: signIn)
    }
    private func row(_ entry: NativeNutritionEntry) -> Record {
        ["id": .string(entry.id.uuidString.lowercased()), "at": .string(NativeFoodDiarySync.iso(entry.date)), "day": .string(day),
         "modified": .number(NativeFoodDiarySync.millis(entry.modifiedAt!)), "calories": .number(165),
         "protein": .number(NSDecimalNumber(decimal: entry.protein).doubleValue), "carbohydrate": .number(20), "fat": .number(5), "fibre": .null,
         "app": .object(["nutrientValues": .object(["zinc": .object(["amount": .number(NSDecimalNumber(decimal: entry.nutrientValues!["zinc"]!.amount).doubleValue), "estimateSource": .null])])])]
    }
    private func dto(_ entries: JSONValue?, calories: Double = 165, date: String? = nil) throws -> NativeCanonicalNutritionDay {
        func metric(_ value: Double?, _ goal: Double) -> JSONValue { .object(["amount": value.map(JSONValue.number) ?? .null, "goal": .number(goal)]) }
        var body: Record = [
            "day": .string(date ?? day),
            "macros": .object(["calories": metric(calories, 2400), "protein": metric(10, 100), "carbohydrate": metric(20, 250), "fat": metric(5, 80), "fibre": metric(nil, 30)]),
            "nutrients": .array([])
        ]
        if let entries { body["entries"] = entries }
        return try JSONDecoder().decode(NativeCanonicalNutritionDay.self, from: JSONEncoder().encode(JSONValue.object(body)))
    }

    func testDiaryAdditionInvalidatesImmediatelyAndPreAcknowledgementCannotRestoreOldSnapshot() throws {
        let a = local(aID), b = local(bID, protein: 31, zinc: 8)
        let old = key([a]), changed = key([a,b])
        let first = try dto(.array([.object(row(a))]))
        var state = NativeDailyNutritionPresentation()
        let firstRequest = state.begin(old)
        state.accept(first, requested: old, current: old, request: firstRequest)
        XCTAssertEqual(state.current(for: old)?.macros.calories.amount, 165)
        XCTAssertNil(state.current(for: changed), "New diary must invalidate old totals synchronously")
        let earlyRequest = state.begin(changed)
        state.accept(first, requested: changed, current: changed, request: earlyRequest)
        XCTAssertNil(state.current(for: changed))
        XCTAssertEqual(state.status(for: changed), .waitingForDiary)
        let afterSync = key([a,b], sync: stamp.addingTimeInterval(10))
        let reread = state.begin(afterSync)
        state.accept(first, requested: changed, current: afterSync, request: earlyRequest)
        XCTAssertNil(state.current(for: afterSync))
        // lastSync is a trigger, never proof that every row has been sent.
        state.accept(first, requested: afterSync, current: afterSync, request: reread)
        XCTAssertNil(state.current(for: afterSync))
        let matched = try dto(.array([.object(row(b)),.object(row(a))]), calories: 330)
        let ack = state.begin(afterSync)
        state.accept(matched, requested: afterSync, current: afterSync, request: ack)
        XCTAssertEqual(state.current(for: afterSync)?.macros.calories.amount, 330)
    }

    func testSameIDStampMacroOrMicroEditsAndDeletionRequireActualRemoteInputs() throws {
        let original = local(aID), macroEdit = local(aID, protein: 31), microEdit = local(aID, zinc: 8)
        let previous = try dto(.array([.object(row(original))]))
        XCTAssertEqual(previous.diaryProof(for: key([original])), .matched)
        XCTAssertEqual(previous.diaryProof(for: key([macroEdit])), .different)
        XCTAssertEqual(previous.diaryProof(for: key([microEdit])), .different)
        XCTAssertEqual(previous.diaryProof(for: key([])), .different)
        XCTAssertEqual(try dto(.array([.object(row(microEdit))])).diaryProof(for: key([microEdit])), .matched)
        let empty = try dto(.array([]), calories: 0)
        XCTAssertEqual(empty.diaryProof(for: key([])), .matched)
        XCTAssertEqual(empty.macros.calories.amount, 0)
        var pendingDelete = original
        pendingDelete.deletionPending = true
        XCTAssertEqual(previous.diaryProof(for: key([pendingDelete])), .different)
        var pending = original
        pending.confirmed = false
        XCTAssertEqual(previous.diaryProof(for: key([pending])), .different)
    }

    func testMissingAndMalformedLegacyProofUnavailableAndLateReadsCannotReviveState() throws {
        let a = local(aID), same = key([a]), moved = key([], date: "2026-09-12")
        let valid = try dto(.array([.object(row(a))]))
        let legacy = try dto(nil)
        XCTAssertEqual(legacy.macros.calories.amount, 165, "Existing read DTO still decodes")
        XCTAssertEqual(legacy.diaryProof(for: same), .unavailable)
        XCTAssertEqual(try dto(.array([.object(["at": .string("2026-09-11T13:00:00+02:00")])])).diaryProof(for: same), .unavailable)
        XCTAssertEqual(try dto(.array([.object(row(a)),.object(row(a))])).diaryProof(for: same), .unavailable)
        var state = NativeDailyNutritionPresentation()
        let first = state.begin(same)
        let later = state.begin(same)
        state.accept(valid, requested: same, current: same, request: first)
        XCTAssertNil(state.current(for: same))
        state.fail(requested: same, current: same, request: later)
        XCTAssertEqual(state.status(for: same), .unavailable)
        state.accept(valid, requested: same, current: same, request: later)
        XCTAssertNil(state.current(for: same), "Terminal failure cannot be overwritten by a duplicate late result")
        state.accept(valid, requested: same, current: moved, request: later)
        XCTAssertNil(state.current(for: moved))
        let signedOut = key([a], signIn: true)
        XCTAssertNil(state.current(for: signedOut))
        XCTAssertNil(state.current(for: key([a], server: URL(string: "https://other.invalid")!)))
    }
    func testLegacyNumericNutrientsAndRoundedMacroInputsAreCompatibleWithoutInventedRevision() throws {
        var entry = local(aID, protein: Decimal(string: "10.1234")!, zinc: 2)
        var record = row(entry)
        record["protein"] = .number(10.123)
        record["app"] = .object(["nutrientValues": .object(["zinc": .number(2)])])
        record["revision"] = .int(0) // native sample version is 1, not the server revision
        XCTAssertEqual(try dto(.array([.object(record)])).diaryProof(for: key([entry])), .matched)
        entry.modifiedAt = nil // a local pre-stamp cache can still prove its numeric inputs
        XCTAssertEqual(try dto(.array([.object(record)])).diaryProof(for: key([entry])), .matched)
        record["fibre"] = .number(0)
        XCTAssertEqual(try dto(.array([.object(record)])).diaryProof(for: key([entry])), .different, "Unknown fibre is not zero")
        record.removeValue(forKey: "fibre")
        XCTAssertEqual(try dto(.array([.object(record)])).diaryProof(for: key([entry])), .unavailable)
    }

}
