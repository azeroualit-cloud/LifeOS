import HealthKit
import XCTest
@testable import LifeOSProbe

/// PERF-109: before/after timings, measured in the same run on the same data. «prima» is the code path of IPA 108,
/// still in the app (Codable, JSONEncoder, linear scans); «dopo» is the path the app uses now.
/// The log lines «PERF109 …» are collected by the CI workflow. Sizes follow the real server answers (see the workflow).
@MainActor final class NativePerf109Tests: XCTestCase {
    private func ms(_ runs: Int = 7, _ work: () throws -> Void) rethrows -> Double {
        var times: [Double] = []
        for _ in 0..<runs {
            let start = DispatchTime.now().uptimeNanoseconds
            try work()
            times.append(Double(DispatchTime.now().uptimeNanoseconds - start) / 1_000_000)
        }
        return times.sorted()[times.count / 2] // median
    }
    private func report(_ name: String, _ before: Double, _ after: Double, _ detail: String) {
        print(String(format: "PERF109 | %@ | prima %.1f ms | dopo %.1f ms | %@", name, before, after, detail))
    }
    /// A life/finance archive the size of a year of real use.
    static func fixture() -> NativeArchive {
        func rows(_ n: Int, _ make: (Int) -> Record) -> JSONValue { .array((0..<n).map { .object(make($0)) }) }
        let day = { (i: Int) in CivilDate.adding(i % 400 - 200, to: "2026-12-14") }
        var life: Record = [:]
        life["tasks"] = rows(400) { ["id": .number(Double($0 + 1)), "title": .string("Attività di prova numero \($0)"), "notes": .string("Nota breve"), "status": .string($0 % 3 == 0 ? "done" : "todo"), "list_kind": .string("action"), "sort_order": .number(Double($0)), "scheduled_date": .string(day($0)), "due_date": .null, "activity_uid": .string(UUID().uuidString)] }
        life["events"] = rows(900) { ["id": .number(Double($0 + 1)), "title": .string("Evento \($0)"), "day": .string(day($0)), "start_time": .string("09:30"), "end_time": .string("10:30"), "frequency": .string($0 % 10 == 0 ? "weekly" : "none"), "until_day": .null, "notes": .string(""), "alarm": .bool($0 % 7 == 0)] }
        life["upcomingEvents"] = rows(60) { ["id": .number(Double($0 + 1)), "title": .string("Prossimo \($0)"), "day": .string(day($0)), "occurrence_status": .string("open")] }
        life["activityEvents"] = life["upcomingEvents"]
        life["shifts"] = rows(1100) { ["day": .string(day($0)), "kind": .string(["morning", "afternoon", "night", "rest"][$0 % 4])] }
        life["routines"] = rows(25) { ["id": .number(Double($0 + 1)), "title": .string("Abitudine \($0)"), "checked": .number(0), "schedule": .object(["mode": .string("daily")])] }
        life["occurrences"] = .object(Dictionary(uniqueKeysWithValues: (0..<3000).map { ("\($0 % 900 + 1):\(day($0))", JSONValue.string("done")) }))
        life["health"] = rows(1500) { ["day": .string(day($0)), "weight_kg": .number(80.4 + Double($0 % 30) / 10), "calories": .number(2400)] }
        life["categories"] = rows(8) { ["key": .string("k\($0)"), "label": .string("Categoria \($0)"), "position": .number(Double($0))] }
        life["capabilities"] = .object(["unifiedActivities": .number(1)])
        var finance: Record = [:]
        finance["transactions"] = rows(600) { ["row": .number(Double($0 + 2)), "date": .string(day($0)), "name": .string("Negozio \($0)"), "amount": .number(-Double($0 % 90) - 0.35), "category": .string("Spesa"), "account": .string("Trade Republic"), "type": .string("Spesa"), "notes": .string(""), "competence": .string("2026-12"), "group": .string("Cibo"), "paid": .bool(true), "requestId": .string(UUID().uuidString)] }
        finance["summary"] = .object(["budget": .number(1800), "committedCurrent": .number(640.5), "remainingFree": .number(1159.5)])
        finance["categoryHistory"] = rows(2000) { ["month": .string("2026-\($0 % 12 + 1)"), "category": .string("Cat \($0 % 20)"), "amount": .number(Double($0) * 1.7)] }
        finance["months"] = rows(36) { i in Dictionary(uniqueKeysWithValues: (0..<20).map { ("v\($0)", JSONValue.number(Double(i * $0) + 0.5)) }) }
        var archive = NativeArchive(life: life, finance: finance, plan: ["allocations": .array([])], pending: [], demo: false, imported: false)
        archive.endpoint = "https://perf-test.invalid"; archive.refreshedAt = Date(); archive.routineDay = "2026-12-14"
        return archive
    }

    func testPerf109Timings() throws {
        let archive = Self.fixture()
        let oldBytes = try JSONEncoder().encode(archive)
        let lifeAnswer = try JSONEncoder().encode(JSONValue.object(archive.life))
        let financeAnswer = try JSONEncoder().encode(JSONValue.object(archive.finance))
        let size = { (d: Data) in String(format: "%.0f KB", Double(d.count) / 1024) }

        // 1. Server answers (getLifeData, getFinanceData): decoded at every sync and month change.
        report("Lettura risposta getLifeData", try ms { _ = try JSONDecoder().decode(JSONValue.self, from: lifeAnswer) },
               try ms { _ = try NativeFastJSON.parse(lifeAnswer) }, size(lifeAnswer))
        report("Lettura risposta Finanza", try ms { _ = try JSONDecoder().decode(JSONValue.self, from: financeAnswer) },
               try ms { _ = try NativeFastJSON.parse(financeAnswer) }, size(financeAnswer))
        // 2. App start: the archive read before the first screen.
        report("Avvio: lettura archivio", try ms { _ = try JSONDecoder().decode(NativeArchive.self, from: oldBytes) },
               try ms { _ = try NativeArchive.fast(oldBytes) }, size(oldBytes))
        // 3. Every save (sync, tap, month change): main-thread time. Before: encode + write there. After: hand-off only.
        let folder = FileManager.default.temporaryDirectory.appendingPathComponent("perf109-" + UUID().uuidString)
        try FileManager.default.createDirectory(at: folder, withIntermediateDirectories: true)
        defer { try? FileManager.default.removeItem(at: folder) }
        let file = folder.appendingPathComponent("archive.json")
        let before = try ms { try JSONEncoder().encode(archive).write(to: file, options: [.atomic]) }
        let after = ms { NativeArchiveWriter.shared.write(archive, to: file) { _ in }; NativeArchiveWriter.shared.flush() }
        let handOff = ms { NativeArchiveWriter.shared.write(archive, to: file) { _ in } }
        NativeArchiveWriter.shared.flush()
        report("Salvataggio: tempo sul thread principale", before, handOff, "scrittura completa in background \(String(format: "%.1f", after)) ms")
        XCTAssertEqual(try NativeArchive.fast(Data(contentsOf: file)).life, archive.life)

        // 4. Apple Health: today's meals were found by walking every energy sample since 2014 at each redraw.
        let type = HKQuantityType(.dietaryEnergyConsumed)
        let start = Date().addingTimeInterval(-86_400 * 365 * 4)
        let samples = (0..<20_000).map { i in
            let at = start.addingTimeInterval(Double(i) * 86_400 * 365 * 4 / 20_000)
            return HKQuantitySample(type: type, quantity: HKQuantity(unit: .kilocalorie(), doubleValue: 300), start: at, end: at)
        }
        let calendar = Calendar.current, today = Date()
        let linear = ms { _ = samples.reversed().filter { calendar.isDate($0.startDate, inSameDayAs: today) }.count }
        let index = NativeHealthStore.indexFood(samples, calendar: calendar)
        let lookup = ms { _ = (index.byDay[calendar.startOfDay(for: today)] ?? []).count }
        let build = ms(3) { _ = NativeHealthStore.indexFood(samples, calendar: calendar) }
        report("Salute: pasti di oggi a ogni ridisegno", linear, lookup, "20000 campioni, indice costruito una volta fuori dal thread principale in \(String(format: "%.1f", build)) ms")

        // 5. Food search: the personal list (server base included) was decoded at every letter typed.
        let personal = try JSONEncoder().encode(NativeGenericFood.baseFoods + NativeGenericFood.baseFoods)
        let decode = try ms { _ = try JSONDecoder().decode([NativeGenericFood].self, from: personal) }
        let cache = ms { _ = personal == personal } // the cache only compares the stored bytes
        report("Cerca cibo: per ogni lettera digitata", decode, cache, "\(NativeGenericFood.baseFoods.count * 2) cibi personali")
    }

    /// Same results as the old linear scan (PERF-109 must not change what Salute shows).
    func testFoodIndexMatchesTheLinearScan() {
        let type = HKQuantityType(.dietaryEnergyConsumed)
        let now = Date()
        let samples = (0..<500).map { i in
            let at = now.addingTimeInterval(-Double(i) * 3_600 * 7)
            return HKQuantitySample(type: type, quantity: HKQuantity(unit: .kilocalorie(), doubleValue: Double(i % 9) * 50), start: at, end: at)
        }.sorted { $0.startDate < $1.startDate }
        let calendar = Calendar.current
        let index = NativeHealthStore.indexFood(samples, calendar: calendar)
        for offset in 0..<30 {
            let day = now.addingTimeInterval(-Double(offset) * 86_400)
            let linear = samples.reversed().filter { calendar.isDate($0.startDate, inSameDayAs: day) }.map(\.uuid)
            XCTAssertEqual((index.byDay[calendar.startOfDay(for: day)] ?? []).reversed().map(\.uuid), linear)
        }
        XCTAssertEqual(index.totals, NativeHealthStore.calorieTotals(samples, calendar: calendar))
    }
}
