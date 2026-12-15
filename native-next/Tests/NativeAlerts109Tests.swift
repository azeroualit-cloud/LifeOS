import XCTest
@testable import LifeOSProbe

/// ALERTS-UNIFIED-2026-12-14: same cases as web/tests/server-alerts.test.mjs (Worker) and web/tests/alerts109.mjs (site).
@MainActor final class NativeAlerts109Tests: XCTestCase {
    private let v1: Record = [
        "rules": .array([
            .object(["id": .string("r1"), "type": .string("micronutrientBelow"), "enabled": .bool(true)]),
            .object(["id": .string("w"), "type": .string("weeklySummary"), "enabled": .bool(true)]),
        ]),
        "finance": .object(["rhythmOn": .bool(false), "rhythmThreshold": .number(15), "recurringOn": .bool(true), "recurringPercent": .number(30), "recurringEuro": .number(20), "weeklyOn": .bool(false), "frequency": .number(2)]),
        "prayer": .object(["enabled": .bool(true), "before": .number(5), "delivery": .string("quiet"),
                           "prayers": .object(["fajr": .bool(true), "sunrise": .bool(false), "dhuhr": .bool(false), "asr": .bool(true), "maghrib": .bool(true), "isha": .bool(true)])]),
    ]

    func testMigrationTurnsFixedAlertsIntoRules() {
        let doc = NativeAlertsDoc.migrate(v1)
        XCTAssertTrue(NativeAlertsDoc.isV2(doc))
        let rules = Dictionary(uniqueKeysWithValues: doc.records("rules").map { ($0.text("id"), $0) })
        XCTAssertEqual(doc.records("rules").map { $0.text("id") }, ["r1", "fin-rhythm", "fin-recurring", "prayer", "system"])
        XCTAssertEqual(rules["fin-rhythm"]?.text("type"), "paceAbove")
        XCTAssertEqual(rules["fin-rhythm"]?.flag("enabled"), false)
        XCTAssertEqual(rules["fin-rhythm"]?.record("params").amount("percent"), 15)
        XCTAssertEqual(rules["fin-recurring"]?.record("params").amount("euro"), 20)
        XCTAssertEqual(rules["fin-recurring"]?.record("params").amount("frequency"), 2)
        XCTAssertEqual(rules["prayer"]?.record("params")["prayers"]?.array.map(\.string), ["fajr", "asr", "maghrib", "isha"])
        XCTAssertEqual(rules["prayer"]?.text("delivery"), "quiet")
        XCTAssertEqual(rules["system"]?.text("type"), "systemHealth")
        XCTAssertNil(rules["w"], "the weekly summary is no longer a rule")
        XCTAssertEqual(doc.record("weekly")["enabled"]?.bool, true, "an enabled weeklySummary rule keeps the window on")
        XCTAssertEqual(NativeAlertsDoc.migrate(doc), doc, "idempotent")
    }

    func testEmptyDocumentGetsTheStartingRules() {
        let doc = NativeAlertsDoc.migrate([:])
        XCTAssertEqual(doc.records("rules").map { $0.text("id") }, ["fin-rhythm", "fin-recurring", "prayer", "system"])
        XCTAssertEqual(doc.records("rules")[2].flag("enabled"), false)
        XCTAssertEqual(doc.record("weekly")["enabled"]?.bool, true)
    }

    func testWeeklyWindowOncePerWeekAndOnlyWhenOn() {
        let monday = NativeHubPlan.moment("2026-12-14", "08:00")!
        let doc = NativeAlertsDoc.migrate([:])
        XCTAssertEqual(NativeAlertsDoc.isoWeek(monday), "2026-W51")
        XCTAssertTrue(NativeAlertsDoc.weeklyDue(doc, seen: "2026-W50", now: monday))
        XCTAssertFalse(NativeAlertsDoc.weeklyDue(doc, seen: "2026-W51", now: NativeHubPlan.moment("2026-12-20", "21:00")!), "Sunday is still the same week")
        var off = doc; off["weekly"] = .object(["enabled": .bool(false)])
        XCTAssertFalse(NativeAlertsDoc.weeklyDue(off, seen: nil, now: monday))
        XCTAssertFalse(NativeAlertsDoc.weeklyDue(v1, seen: nil, now: monday), "old document: nothing until migrated")
    }

    func testSystemChecksAndLateHourlyCheck() {
        let checked = NativeHubPlan.moment("2026-12-15", "03:07")!
        var doc = NativeAlertsDoc.migrate([:])
        doc["system"] = .object(["checked": .string(ISO8601DateFormatter().string(from: checked)), "checks": .array([
            .object(["key": .string("server"), "label": .string("Sito e server"), "ok": .bool(true), "detail": .string("risponde")]),
            .object(["key": .string("health"), "label": .string("Salute dall'iPhone"), "ok": .bool(false), "detail": .string("3 giorni fa")]),
        ])])
        let fresh = NativeAlertsDoc.checks(doc, now: checked.addingTimeInterval(3600))
        XCTAssertEqual(fresh.map(\.id), ["server", "cron", "health"])
        XCTAssertEqual(fresh.filter { !$0.ok }.map(\.id), ["health"])
        let late = NativeAlertsDoc.checks(doc, now: checked.addingTimeInterval(9 * 3600))
        XCTAssertEqual(late.filter { !$0.ok }.map(\.id), ["cron", "health"])
        XCTAssertTrue(NativeAlertsDoc.checks(NativeAlertsDoc.migrate([:]), now: checked).isEmpty)
    }

    func testPrayerRuleSchedulesLikeTheOldSettings() {
        var doc = NativeAlertsDoc.migrate(v1)
        XCTAssertEqual(NativeHubPlan.prayerSettings(doc).first?.keys, ["fajr", "asr", "maghrib", "isha"])
        XCTAssertEqual(NativeHubPlan.prayerSettings(doc).first?.before, 5)
        doc["rules"] = .array(doc.records("rules").map { rule in var rule = rule; if rule.text("type") == "prayerTimes" { rule["enabled"] = .bool(false) }; return .object(rule) })
        XCTAssertTrue(NativeHubPlan.prayerSettings(doc).isEmpty, "switched off in the list = no prayer notifications, legacy doc.prayer ignored")
        XCTAssertEqual(NativeHubPlan.prayerSettings(v1).first?.id, "prayer", "old document still works")
    }

    func testFinanceRuleSettingsAndQuietDelivery() {
        let rule: Record = ["id": .string("x"), "type": .string("recurringOver"), "params": .object(["percent": .number(40), "euro": .number(10), "frequency": .number(0)])]
        let settings = NativeFinanceAlertRules.settings(rule)
        XCTAssertFalse(settings.rhythmOn); XCTAssertTrue(settings.recurringOn); XCTAssertFalse(settings.weeklyOn)
        XCTAssertEqual(settings.recurringPercent, 40); XCTAssertEqual(settings.recurringEuro, 10); XCTAssertEqual(settings.frequency, 0)
        let night = NativeHubPlan.moment("2026-12-15", "23:30")!
        XCTAssertEqual(NativeAlertsDoc.clock(NativeFinanceAlertRules.delivery(after: night, from: "22:00", to: "07:00")), "07:00")
        XCTAssertEqual(CivilDate.day(NativeFinanceAlertRules.delivery(after: night, from: "22:00", to: "07:00")), "2026-12-16")
        let noon = NativeHubPlan.moment("2026-12-15", "12:00")!
        XCTAssertLessThan(NativeFinanceAlertRules.delivery(after: noon, from: "22:00", to: "07:00").timeIntervalSince(noon), 10)
    }

    func testEveryTypeHasADetailLine() {
        for type in NativeAlertType.all {
            var rule: Record = ["type": .string(type.key), "time": .string("09:00")]
            rule["params"] = .object(Dictionary(uniqueKeysWithValues: type.fields.map { ($0.key, $0.initial) }))
            XCTAssertFalse(NativeAlertType.detail(rule).isEmpty, type.key)
            XCTAssertFalse(type.sample(rule.record("params")).isEmpty, type.key)
        }
    }
}
