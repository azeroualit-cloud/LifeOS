import Foundation
import XCTest
@testable import LifeOSProbe

final class NativeRecurringAlertParityTests: XCTestCase {
    private let month = "2026-12", token = "fixture-settings"
    private var catalog: NativeFinanceCategoryDoc {
        .init(groups: [], income: [], catalogVersion: 2, catalogRevision: 7,
              catalogGroups: [.init(id: "transport", name: "Trasporti", archived: false)],
              categories: [.init(id: "fuel", groupId: "transport", name: "Benzina", kind: "expense", archived: false, legacyKeys: ["Carburante"], aliases: [])])
    }
    private var candidate: Record {
        ["ruleId": .string("rule"), "categoryId": .string("fuel"), "name": .string("Benzina"), "observations": .number(2),
         "actualCents": .number(30000), "averageCents": .number(21750), "deltaPercent": .number(38)]
    }
    private func answer(_ rows: [Record] = [], revision: Int = 7, token: String = "fixture-settings") -> Record {
        ["version": .number(2), "revision": .int(revision), "month": .string(month), "settingsToken": .string(token),
         "candidates": .array(rows.map(JSONValue.object)), "notificationWrites": .bool(false)]
    }
    private func snapshot(_ doc: NativeFinanceCategoryDoc? = nil, _ response: Record?, token: String? = "fixture-settings") -> NativeRecurringAlertSnapshot? {
        NativeRecurringAlertSnapshot(catalog: doc, response: response, month: month, settingsToken: token)
    }
    func testStartupUsesFreshCatalogWithoutConsultingCache() throws {
        // A known-empty canonical response (220 vs 210/225) must not use a fixed estimate of 100.
        XCTAssertNil(snapshot(nil, answer()))
        let empty = try XCTUnwrap(snapshot(catalog, answer()))
        XCTAssertEqual(empty.candidates(ruleId: "rule"), [])
        let over = try XCTUnwrap(snapshot(catalog, answer([candidate])))
        XCTAssertEqual(over.candidates(ruleId: "rule").map(\.key), ["recurring-fuel"])
        XCTAssertTrue(over.candidates(ruleId: "rule")[0].body.contains("2 mesi"))
    }
    func testFetchUsesFreshCatalogEvenWhenNoLocalCachedCatalogIsAvailable() async throws {
        let encoded = try JSONEncoder().encode(catalog)
        let doc = try JSONDecoder().decode(JSONValue.self, from: encoded)
        var calls: [String] = []
        let fetched = await NativeRecurringAlertSnapshot.fetch(month: month, settingsToken: token) { method, args in
            calls.append(method)
            if method == "getSettings" {
                XCTAssertEqual(args, [.string("finance-categories")])
                return (.object(["doc": doc]), false)
            }
            XCTAssertEqual(args, [])
            return (.object(self.answer()), false)
        }
        XCTAssertEqual(calls, ["getSettings", "getFinanceAlertCandidates"])
        XCTAssertEqual(try XCTUnwrap(fetched).candidates(ruleId: "rule"), [])
        let offline = await NativeRecurringAlertSnapshot.fetch(month: month, settingsToken: token) { _, _ in
            throw URLError(.notConnectedToInternet)
        }
        XCTAssertNil(offline)
        let cachedCatalog = await NativeRecurringAlertSnapshot.fetch(month: month, settingsToken: token) { _, _ in
            (.object(["doc": doc]), true)
        }
        XCTAssertNil(cachedCatalog)
        let cachedCandidates = await NativeRecurringAlertSnapshot.fetch(month: month, settingsToken: token) { method, _ in
            method == "getSettings" ? (.object(["doc": doc]), false) : (.object(self.answer([self.candidate])), true)
        }
        XCTAssertNil(cachedCandidates)
    }

    func testLegacyCacheStaleRevisionTokenAndOfflineAreUnavailable() {
        let legacy = NativeFinanceCategoryDoc(groups: [.init(name: "Trasporti", items: ["Benzina"])], income: [])
        XCTAssertNil(snapshot(legacy, answer([candidate])))
        XCTAssertNil(snapshot(catalog, answer([candidate], revision: 6)))
        XCTAssertNil(snapshot(catalog, answer([candidate], token: "stale")))
        XCTAssertNil(snapshot(catalog, answer([candidate]), token: nil))
        XCTAssertNil(snapshot(catalog, nil))
        XCTAssertNil(snapshot(catalog, answer([candidate, candidate])))
        var malformed = answer(); malformed.removeValue(forKey: "candidates")
        XCTAssertNil(snapshot(catalog, malformed))
        var wrongMonth = answer(); wrongMonth["month"] = .string("2026-11")
        XCTAssertNil(snapshot(catalog, wrongMonth))
    }
    func testLegacyLogMigratesToStableIdentityAndOldPendingNoCandidateIsScoped() throws {
        let at = try XCTUnwrap(CivilDate.calendar.date(from: DateComponents(year: 2026, month: 12, day: 10)))
        let over = try XCTUnwrap(snapshot(catalog, answer([candidate])))
        let oldLog = ["rule|recurring-Carburante": at]
        let log = over.migratedLog(oldLog, ruleId: "rule")
        XCTAssertFalse(NativeFinanceAlertRules.allowed("rule|recurring-fuel", now: at, log: log, frequency: 1))
        let pending = ["financealert-rule-recurring-Benzina", "financealert-rule-recurring-Carburante", "financealert-rule-recurring-fuel", "financealert-other-recurring-Benzina", "unrelated"]
        XCTAssertTrue(over.obsoleteLegacyPending(pending, ruleId: "rule").isEmpty)
        let none = try XCTUnwrap(snapshot(catalog, answer()))
        XCTAssertEqual(Set(none.obsoleteLegacyPending(pending, ruleId: "rule")), Set(pending.prefix(2)))
        var ambiguous = catalog
        ambiguous.categories?.append(.init(id: "other", groupId: "transport", name: "Altro", kind: "expense", archived: false, legacyKeys: ["Benzina"], aliases: []))
        let uncertain = try XCTUnwrap(snapshot(ambiguous, answer()))
        XCTAssertEqual(uncertain.obsoleteLegacyPending(pending, ruleId: "rule"), ["financealert-rule-recurring-Carburante"])
    }
    func testOnlyConfirmedNoMatchCancelsOwnedStablePendingAndMalformedEvidenceFailsClosed() throws {
        let stable = "financealert-rule-recurring-fuel"
        let pending = [stable, "financealert-other-recurring-fuel", "financealert-rule-recurring-Carburante", "unrelated"]
        let row: Record = ["ruleId": .string("rule"), "categoryId": .string("fuel")]
        func evidence(_ rows: [Record], version: Int = 1, matches: [Record] = []) -> Record {
            var response = answer(matches)
            response["reconciliation"] = .object(["version": .int(version), "noMatches": .array(rows.map(JSONValue.object))])
            return response
        }
        let unknown = try XCTUnwrap(snapshot(catalog, answer()))
        XCTAssertTrue(unknown.obsoleteStablePending(pending, ruleId: "rule").isEmpty)
        let confirmed = try XCTUnwrap(snapshot(catalog, evidence([row])))
        XCTAssertEqual(confirmed.obsoleteStablePending(pending, ruleId: "rule"), [stable])
        XCTAssertTrue(confirmed.obsoleteStablePending(pending, ruleId: "other").isEmpty)
        XCTAssertTrue(confirmed.obsoleteStablePending(Array(pending.dropFirst()), ruleId: "rule").isEmpty)
        let conflicting = try XCTUnwrap(snapshot(catalog, evidence([row], matches: [candidate])))
        XCTAssertTrue(conflicting.obsoleteStablePending(pending, ruleId: "rule").isEmpty)
        XCTAssertEqual(conflicting.candidates(ruleId: "rule").map(\.key), ["recurring-fuel"])
        for bad in [evidence([row, row]), evidence([row], version: 2), evidence([row, ["ruleId": .string("rule"), "categoryId": .string("unknown")]])] {
            XCTAssertTrue(try XCTUnwrap(snapshot(catalog, bad)).obsoleteStablePending(pending, ruleId: "rule").isEmpty)
        }
    }

    func testDraftPreviewNeverPretendsToEvaluateUnsavedThresholds() {
        XCTAssertNil(NativeRecurringAlertSnapshot.previewMessage(ruleType: "paceAbove"))
        XCTAssertEqual(NativeRecurringAlertSnapshot.previewMessage(ruleType: "recurringOver"), "Anteprima non disponibile per questa bozza: il server valuta le regole salvate sulla media storica.")
    }
}
