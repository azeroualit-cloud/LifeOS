import Foundation

@main
struct AdapterTest {
    static func main() throws {
        let path = CommandLine.arguments[1]
        let all = try JSONSerialization.jsonObject(with: Data(contentsOf: URL(fileURLWithPath: path))) as! [String: Any]
        func payload(_ key: String) throws -> Data {
            try JSONSerialization.data(withJSONObject: all[key]!)
        }
        let base = try payload("base"), update = try payload("updated"), restored = try payload("restored")
        let when = Date(timeIntervalSince1970: 1_798_000_000)
        var a = FinanceCatalogReadAdapter(accountScope: "fixture/staging")
        let fallback = [FinanceLegacyGroup(id: "legacy", label: "Da build 111", values: ["Affitto", "Affitto"])]
        var model = a.picker(kind: .expense, current: "  Storica Sconosciuta ", fallback: fallback)
        precondition(model.groups[0].choices.count == 1)
        precondition(model.retainedOriginal?.status == .unknown)
        precondition(model.storedValue(for: model.selection!) == "  Storica Sconosciuta ")
        a.noteFailure(.offline)
        precondition(a.readStatus(now: when) == .fallback(.offline))
        precondition(a.receive(base, now: when) == .accepted(0))
        precondition(a.receive(update, now: when) == .accepted(1))
        precondition(a.readStatus(now: when) == .fresh(1))
        precondition(a.receive(base, now: when.addingTimeInterval(1)) == .stale(0))
        precondition(a.readStatus(now: when) == .fresh(1), "late older reply cannot downgrade a fresh result")

        model = a.picker(kind: .expense, current: "Alimentari", fallback: fallback)
        let moved = model.groups.first { $0.id == "casa" }?.choices.first { $0.id == .category("alimentari") }
        precondition(moved?.label == "Spesa al mercato")
        precondition(moved?.storedValue == "Alimentari")
        precondition(model.storedValue(for: model.selection!) == "Alimentari")
        precondition(!model.groups.flatMap(\.choices).contains { $0.id == .category("caffe") })
        let expected = all["expectedLegacy"] as! [String: Any]
        let expectedGroups = expected["groups"] as! [[String: Any]]
        precondition(model.groups.map(\.label) == expectedGroups.map { $0["name"] as! String })
        precondition(model.groups.map { $0.choices.map(\.storedValue) } == expectedGroups.map { $0["items"] as! [String] })
        let income = a.picker(kind: .income, current: "Alimentari")
        precondition(income.groups.flatMap(\.choices).map(\.storedValue) == expected["income"] as! [String])
        precondition(income.groups.flatMap(\.choices).last?.label == "Buono spesa")

        let original = "   CAFFE\u{300}\u{FEFF}"
        let archived = a.historical(original, kind: .expense)
        precondition(archived.status == .archived && archived.label == "Caffè")
        precondition(Array(archived.storedValue.utf8) == Array(original.utf8))
        model = a.picker(kind: .expense, current: original)
        precondition(model.retainedOriginal?.status == .archived)
        precondition(Array(model.storedValue(for: model.selection!)!.utf8) == Array(original.utf8))
        let alternate = a.picker(kind: .expense, current: "alimentari ")
        precondition(alternate.retainedOriginal?.status == .active && alternate.retainedOriginal?.storedValue == "alimentari ")
        precondition(a.picker(kind: .expense, current: nil).selection == nil)
        precondition(a.picker(kind: .expense, current: "").retainedOriginal?.storedValue == "")

        func mutated(_ revision: Int, _ change: (inout [String: Any]) -> Void) throws -> Data {
            var wrapper = (all["updated"] as! [String: Any])["data"] as! [String: Any]
            var doc = wrapper["doc"] as! [String: Any]
            wrapper["revision"] = revision
            change(&doc)
            wrapper["doc"] = doc
            return try JSONSerialization.data(withJSONObject: ["data": wrapper])
        }
        let wrongSchema = try mutated(2) { $0["schema"] = 2 }
        precondition(a.receive(wrongSchema, now: when) == .rejected(.malformed))
        let corruptGroup = try mutated(2) { doc in
            var values = doc["categories"] as! [[String: Any]]
            values[0]["groupId"] = "missing"
            doc["categories"] = values
        }
        precondition(a.receive(corruptGroup, now: when) == .rejected(.malformed))
        let confusedLegacy = try mutated(2) { doc in
            var values = doc["categories"] as! [[String: Any]]
            values[0]["legacy"] = "Nuovo valore"
            doc["categories"] = values
        }
        precondition(a.receive(confusedLegacy, now: when) == .rejected(.identityChanged))
        let revisionCollision = try mutated(1) { doc in
            var values = doc["categories"] as! [[String: Any]]
            values[0]["label"] = "Etichetta diversa"
            doc["categories"] = values
        }
        precondition(a.receive(revisionCollision, now: when) == .rejected(.revisionMismatch))
        precondition(a.receive(Data(repeating: 65, count: 132_000), now: when) == .rejected(.malformed))
        precondition(a.snapshot?.revision == 1)
        precondition(a.readStatus(now: when) == .cached(1, .rejected(.malformed)))

        let cache = a.cacheData()!
        var rebooted = FinanceCatalogReadAdapter(accountScope: "fixture/staging", cachedData: cache, now: when)
        precondition(rebooted.readStatus(now: when) == .cached(1, nil))
        rebooted.noteFailure(.offline)
        precondition(rebooted.readStatus(now: when) == .cached(1, .offline))
        precondition(rebooted.historical("Alimentari", kind: .expense).label == "Spesa al mercato")
        precondition(FinanceCatalogReadAdapter(accountScope: "fixture/other", cachedData: cache, now: when).snapshot == nil)
        precondition(FinanceCatalogReadAdapter(accountScope: "fixture/staging", cachedData: Data("{}".utf8), now: when).snapshot == nil)
        precondition(rebooted.receive(update, now: when) == .confirmed(1))
        precondition(rebooted.readStatus(now: when.addingTimeInterval(86_401)) == .cached(1, .expired))

        precondition(rebooted.receive(restored, now: when) == .accepted(2))
        precondition(rebooted.historical("Progetto sintetico", kind: .expense).status == .archived)
        precondition(rebooted.historical("Alimentari", kind: .expense).label == "Alimentari")
        rebooted.reset()
        precondition(rebooted.snapshot == nil && rebooted.cacheData() == nil)
        print("Finance catalog Swift adapter: JS parity, rename/move, legacy bytes, archived/unknown choices, malformed/stale/offline recovery, scoped cache, undo OK")
    }
}
