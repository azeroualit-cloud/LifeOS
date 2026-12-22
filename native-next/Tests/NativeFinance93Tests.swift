import XCTest
@testable import LifeOSProbe

/// Build 93 Finanza data (BUILD93-PREVIEW-FINAL-2026-11-21, FINANCE-ALERTS-2026-11-21).
final class NativeFinance93Tests: XCTestCase {
    private func row(_ name: String, _ amount: Double) -> Record { ["name": .string(name), "amount": .number(amount)] }

    func testSalaryMapGroupsCommitmentsSavingsSpendingAndFree() {
        let summary: Record = ["monthlySalary": .number(1850), "monthlyRemaining": .number(210),
                               "monthlyBudgetBreakdown": .array([.object(row("Affitto", 450)), .object(row("Accantonamenti", 200))])]
        let categories = [row("Spesa", 260), row("Ristoranti", 120), row("Carburante", 90), row("Svago", 40), row("Farmaci", 30), row("Regali", 0)]
        let items = NativeSalaryMap.items(summary: summary, categories: categories)
        XCTAssertEqual(items.first { $0.name == "Affitto" }?.group, 0)
        XCTAssertEqual(items.first { $0.name == "Accantonamenti" }?.group, 1)
        // IPA-102: every category is kept (each reaches its own area in «Per area»).
        XCTAssertEqual(items.filter { $0.group == 2 }.map(\.name), ["Spesa", "Ristoranti", "Carburante", "Svago", "Farmaci"])
        XCTAssertEqual(items.first { $0.group == 3 }?.value, 210)
        XCTAssertEqual(NativeSalaryMap.salary(summary: summary, items: items), 1850)
        XCTAssertEqual(NativeSalaryMap.percent(450, of: 1850), "24%")
        XCTAssertEqual(NativeSalaryMap.percent(30, of: 1850).replacingOccurrences(of: ",", with: "."), "1.6%")
    }

    /// SALARY-MAP-PLAN-KIND-2026-11-26: same rule as the site; a yearly insurance is set aside, not a commitment.
    func testSalaryMapSortsPlansByKindLikeTheSite() {
        func plan(_ name: String, _ kind: String, _ cents: Int, every months: Int = 1) -> Record {
            ["name": .string(name), "kind": .string(kind), "contributionCents": .number(Double(cents)), "intervalMonths": .number(Double(months))]
        }
        let plans = [plan("Affitto", "fixed", 60000), plan("Assicurazione auto", "fixed", 5000, every: 12),
                     plan("Vacanze", "goal", 15000), plan("Luce", "estimated", 10000)]
        let summary: Record = ["monthlySalary": .number(2000), "monthlySpent": .number(400), "monthlyRemaining": .number(600),
                               "monthlyBudgetBreakdown": .array([.object(["name": .string("Affitto"), "amount": .number(600), "planId": .string("p1")]),
                                                                 .object(row("Abbonamento palestra", 40))])]
        let items = NativeSalaryMap.items(summary: summary, categories: [row("Spesa", 400)], plans: plans)
        let group = { (name: String) in items.first { $0.name == name }?.group }
        XCTAssertEqual(group("Assicurazione auto"), 0, "PLAN-PURPOSE-100: a yearly fixed cost pays someone, so it is a commitment")
        XCTAssertEqual(group("Vacanze"), 1)
        XCTAssertEqual(group("Affitto"), 0); XCTAssertEqual(group("Luce"), 4, "bills go to Utenze"); XCTAssertEqual(group("Abbonamento palestra"), 4, "subscriptions too")
        XCTAssertEqual(items.filter { $0.name == "Affitto" }.count, 1, "the breakdown row of a plan is not counted twice")
        XCTAssertNil(items.first { $0.name == "Altri impegni del mese" }, "the unexplained part is a note, not a tile")
        XCTAssertEqual(NativeSalaryMap.unassigned(summary: summary, plans: plans), 60, accuracy: 0.001)
        XCTAssertEqual(items.reduce(0) { $0 + $1.value } + 60, 2000, accuracy: 0.001, "tiles plus the note add up to the salary")
    }

    /// IPA-102 (SALARY-AREAS / SALARY-MODE 2026-12-07): the same items by life area or by nature; Libero stays apart.
    func testSalaryMapByAreaAndByNature() {
        let items = [NativeSalaryItem(name: "Affitto", group: 0, value: 550, category: "Affitto", kind: "fixed"),
                     NativeSalaryItem(name: "Assicurazione auto", group: 0, value: 50, category: "Assicurazione", kind: "fixed"),
                     NativeSalaryItem(name: "Vacanze", group: 1, value: 100, kind: "goal"),
                     NativeSalaryItem(name: "Spesa", group: 2, value: 260, category: "Alimentari"),
                     NativeSalaryItem(name: "Trasporti", group: 2, value: 40, category: "Mezzi"),
                     NativeSalaryItem(name: "Proteine", group: 2, value: 30, category: "Altro"),
                     NativeSalaryItem(name: "Libero", group: 3, value: 300)]
        let byArea = NativeSalaryMap.regroup(items, mode: .area)
        let title = { (name: String) in byArea.first { $0.name == name }.map { NativeSalaryMap.groupTitles[$0.group] } }
        XCTAssertEqual(title("Affitto"), "Casa"); XCTAssertEqual(title("Assicurazione auto"), "Spostamenti")
        XCTAssertEqual(title("Vacanze"), "Risparmio"); XCTAssertEqual(title("Spesa"), "Cibo"); XCTAssertEqual(title("Trasporti"), "Spostamenti")
        XCTAssertEqual(title("Proteine"), "Salute e cura"); XCTAssertEqual(title("Libero"), "Libero")
        let byNature = NativeSalaryMap.regroup(items, mode: .natura)
        XCTAssertEqual(Set(byNature.filter { $0.group == 16 }.map(\.name)), ["Affitto", "Assicurazione auto"])
        XCTAssertEqual(byNature.first { $0.name == "Vacanze" }?.group, 18)
        XCTAssertEqual(byNature.first { $0.name == "Spesa" }?.group, 17)
        XCTAssertEqual(NativeDesign.salaryGroups.count, NativeSalaryMap.groupTitles.count)
    }

    func testRecoveryPlansFormTheirOwnGroup() {
        let plan: Record = ["name": .string("Recupero · Dentista"), "kind": .string("recovery"), "contributionCents": .number(8000), "intervalMonths": .number(1)]
        let items = NativeSalaryMap.items(summary: ["monthlySalary": .number(1500), "monthlySpent": .number(0), "monthlyRemaining": .number(1420)], categories: [], plans: [plan])
        XCTAssertEqual(items.first { $0.name == "Dentista" }?.group, 5)
        XCTAssertEqual(NativeSalaryMap.groupTitles[5], "Spese rateizzate")
    }

    func testSalaryMapCountsARentPaymentOnceAndCapsSpending() {
        let summary: Record = ["monthlySalary": .number(1749), "monthlyRemaining": .number(62), "monthlySpent": .number(445),
                               "monthlyBudgetBreakdown": .array([.object(row("Affitto", 550))])]
        let categories = [row("Affitto", 550), row("Benzina", 136), row("Altre", 400)]
        let items = NativeSalaryMap.items(summary: summary, categories: categories)
        XCTAssertEqual(items.filter { $0.name == "Affitto" }.count, 1)
        XCTAssertEqual(items.filter { $0.group == 2 }.reduce(0) { $0 + $1.value }, 445, accuracy: 0.01)
    }
    func testSalaryGroupsAndFlooredTilesKeepSmallSharesReadable() {
        let items = [NativeSalaryItem(name: "Affitto", group: 0, value: 550), NativeSalaryItem(name: "Bollette", group: 0, value: 100),
                     NativeSalaryItem(name: "Spesa", group: 2, value: 12), NativeSalaryItem(name: "Libero", group: 3, value: 840)]
        XCTAssertEqual(NativeSalaryMap.groups(items).map(\.group), [3, 0, 2])
        XCTAssertEqual(NativeSalaryMap.groups(items).first { $0.group == 0 }?.total, 650)
        let floored = NativeSalaryMap.floored([840, 650, 12], minShare: 0.08)
        XCTAssertEqual(floored[2], 1502 * 0.08, accuracy: 0.001, "a 0.8% share is drawn at 8% so its name fits")
        XCTAssertEqual(floored[0], 840)
    }
    func testAnalysisMonthsAndTypicalDay() {
        XCTAssertEqual(NativeFinanceAnalysis93.months(from: "2026-10", to: "2027-01"), ["2026-10", "2026-11", "2026-12", "2027-01"])
        let typical = NativeFinanceAnalysis93.typicalDaily(["2026-10": [7: 10], "2026-11": [7: 30, 31: 0]])
        XCTAssertEqual(typical[7] ?? 0, 20, accuracy: 0.001)
        XCTAssertEqual(typical[31] ?? -1, 0, accuracy: 0.001) // only October has a 31st, nothing spent
    }
    func testSquarifyFillsTheRectangleWithProportionalAreas() {
        let rect = CGRect(x: 0, y: 0, width: 326, height: 220)
        let values: [Double] = [450, 260, 200, 120, 90, 30]
        let rects = NativeSalaryMap.squarify(values, in: rect)
        let total = values.reduce(0, +)
        for (index, value) in values.enumerated() {
            let area = Double(rects[index].width * rects[index].height)
            XCTAssertEqual(area, value / total * Double(rect.width * rect.height), accuracy: 1)
            XCTAssertTrue(rect.insetBy(dx: -0.5, dy: -0.5).contains(rects[index]))
        }
        let tiles = NativeSalaryMap.tiles([NativeSalaryItem(name: "A", group: 0, value: 3), NativeSalaryItem(name: "B", group: 1, value: 1)], in: rect)
        XCTAssertEqual(tiles.count, 2)
        XCTAssertEqual(Double(tiles[0].rect.width * tiles[0].rect.height), 0.75 * Double(rect.width * rect.height), accuracy: 1)
    }

    private var finance: Record {
        let yearly: [JSONValue] = [("2026-07", 1600.0), ("2026-08", 1500.0), ("2026-09", 1700.0), ("2026-10", 1900.0), ("2026-11", 400.0), ("2026-12", 0.0)].map { month, spent in
            .object(["month": .string(month), "income": .number(month == "2026-12" ? 0 : 1850), "spent": .number(spent), "hasRecords": .bool(month < "2026-12")])
        }
        return ["yearly": .array(yearly),
                "forecastHistory": .array([.object(["observed": .bool(true), "ordinaryNet": .number(20)]), .object(["observed": .bool(true), "ordinaryNet": .number(50)])]),
                "planning": .object(["now": .number(3900)]),
                "recurring": .array([.object(["name": .string("Gas"), "estimate": .number(40)]), .object(["name": .string("Acqua"), "estimate": .number(25)])]),
                "summary": .object(["monthlyRemaining": .number(210)])]
    }

    func testCashIncludesCurrentReceiptsAndReconciliationOnlyOnce() {
        let data: Record = ["yearly": .array([
            .object(["month": .string("2030-01"), "income": .number(900)]),
            .object(["month": .string("2029-12"), "income": .number(1200), "reconciledIncome": .number(700), "spent": .number(40)])
        ])]
        let cash = NativeFinanceAnalysis93.cashFlows(data, through: "2029-12")
        XCTAssertEqual(cash.map(\.income), [1900])
        XCTAssertEqual(cash.first?.spent, 40)
        XCTAssertEqual(NativeFinanceAnalysis93.cashFlows(finance, through: "2026-11").last?.month, "2026-11")
        XCTAssertTrue(NativeFinanceAnalysis93.flows(data, before: "2029-12").isEmpty)
    }

    func testRhythmNormAndPaceUseCompleteMonthsOnly() throws {
        let flows = NativeFinanceAnalysis93.flows(finance, before: "2026-11")
        XCTAssertEqual(flows.map(\.month), ["2026-07", "2026-08", "2026-09", "2026-10"])
        XCTAssertEqual(try XCTUnwrap(NativeFinanceAnalysis93.norm(flows)), 1675, accuracy: 0.001)
        XCTAssertEqual(try XCTUnwrap(NativeFinanceAnalysis93.pace(flows, months: 1)), 1900.0 / 1675 - 1, accuracy: 0.0001)
        XCTAssertEqual(try XCTUnwrap(NativeFinanceAnalysis93.pace(flows, months: 3)), 1700.0 / 1675 - 1, accuracy: 0.0001)
        XCTAssertNil(NativeFinanceAnalysis93.pace(flows, months: 5))
        XCTAssertEqual(NativeFinanceAnalysis93.percent(0.08), "+8%")
        XCTAssertEqual(NativeFinanceAnalysis93.percent(-0.01), "−1%")
        XCTAssertEqual(flows.last?.saved, -50)
    }

    func testFundRunwayAndSurplus() throws {
        XCTAssertEqual(NativeFinanceAnalysis93.fund(finance), 3900)
        XCTAssertEqual(try XCTUnwrap(NativeFinanceAnalysis93.surplus(finance)), 35, accuracy: 0.001)
        XCTAssertEqual(try XCTUnwrap(NativeFinanceAnalysis93.runway(fund: 3900, monthly: 1300)), 3, accuracy: 0.001)
        XCTAssertNil(NativeFinanceAnalysis93.runway(fund: 3900, monthly: 0))
        XCTAssertNil(NativeFinanceAnalysis93.fund(["planning": .object([:])]))
    }

    func testDailySpendingCountsOutflowsOfTheMonth() {
        let rows: [Record] = [
            ["date": .string("2026-11-03"), "amount": .number(-12.5), "type": .string("Spesa")],
            ["date": .string("2026-11-03"), "amount": .number(-800), "type": .string("Investimento")],
            ["date": .string("2026-11-03"), "amount": .number(-100), "type": .string("Trasferimento")],
            ["date": .string("2026-11-03"), "amount": .number(-7.5), "type": .string("Spesa")],
            ["date": .string("2026-11-04"), "amount": .number(1850), "type": .string("Entrata")],
            ["date": .string("2026-10-30"), "amount": .number(-9), "type": .string("Spesa")]
        ]
        XCTAssertEqual(NativeFinanceAnalysis93.daily(rows, month: "2026-11"), [3: 20])
        XCTAssertEqual(NativeFinanceAnalysis93.shortMonth("2026-07"), "lug")
    }

    func testRepeatedFuelEstimateProducesOneCandidateAndIdentifiesTheEstimate() {
        let estimate: Record = ["name": .string("Benzina"), "estimate": .number(100)]
        let movement: Record = ["date": .string("2026-11-10"), "amount": .number(-160), "category": .string("Benzina")]
        let candidates = NativeFinanceAlertRules.candidates(
            finance: ["recurring": .array([.object(estimate), .object(estimate)])],
            transactions: [movement], settings: NativeFinanceAlertSettings(), month: "2026-11")
        XCTAssertEqual(candidates.map(\.key), ["recurring-Benzina"])
        XCTAssertTrue(candidates.first?.body.contains("stima mensile") == true)
    }

    func testAlertsRespectThresholdsAndSwitches() {
        var settings = NativeFinanceAlertSettings()
        let gas: Record = ["date": .string("2026-11-10"), "amount": .number(-58), "category": .string("Gas")]
        let water: Record = ["date": .string("2026-11-10"), "amount": .number(-31), "category": .string("Acqua")]
        var keys = NativeFinanceAlertRules.candidates(finance: finance, transactions: [gas, water], settings: settings, month: "2026-11").map(\.key)
        // Pace +1.5% is under 10%; gas +45% and +18 € passes; water +24% fails the 25% threshold.
        XCTAssertEqual(keys, ["recurring-Gas"])
        settings.rhythmThreshold = 5; settings.recurringEuro = 20
        keys = NativeFinanceAlertRules.candidates(finance: finance, transactions: [gas, water], settings: settings, month: "2026-11").map(\.key)
        XCTAssertEqual(keys, [], "1.5% is still under 5%; 18 € is under 20 €")
        settings.recurringOn = false; settings.rhythmOn = false
        XCTAssertTrue(NativeFinanceAlertRules.candidates(finance: finance, transactions: [gas], settings: settings, month: "2026-11").isEmpty)
        var wild = NativeFinanceAlertSettings(); wild.rhythmThreshold = 99; wild.weeklyHour = 3; wild.frequency = 7
        XCTAssertEqual(wild.clamped.rhythmThreshold, 30); XCTAssertEqual(wild.clamped.weeklyHour, 6); XCTAssertEqual(wild.clamped.frequency, 2)
    }

    func testAlertLimitsAndQuietHours() throws {
        let calendar = CivilDate.calendar
        let now = try XCTUnwrap(calendar.date(from: DateComponents(year: 2026, month: 11, day: 20, hour: 23)))
        let earlier = try XCTUnwrap(calendar.date(from: DateComponents(year: 2026, month: 11, day: 16, hour: 10)))
        let lastMonth = try XCTUnwrap(calendar.date(from: DateComponents(year: 2026, month: 10, day: 30, hour: 10)))
        XCTAssertFalse(NativeFinanceAlertRules.allowed("x", now: now, log: ["y": earlier], frequency: 0))
        XCTAssertTrue(NativeFinanceAlertRules.allowed("x", now: now, log: ["x": lastMonth], frequency: 0))
        XCTAssertTrue(NativeFinanceAlertRules.allowed("x", now: now, log: ["y": earlier], frequency: 1))
        XCTAssertFalse(NativeFinanceAlertRules.allowed("y", now: now, log: ["y": earlier], frequency: 1))
        XCTAssertFalse(NativeFinanceAlertRules.allowed("x", now: now, log: ["y": earlier], frequency: 2))
        let delivery = NativeFinanceAlertRules.delivery(after: now)
        XCTAssertEqual(calendar.component(.hour, from: delivery), 8)
        XCTAssertEqual(calendar.component(.day, from: delivery), 21)
        let noon = try XCTUnwrap(calendar.date(from: DateComponents(year: 2026, month: 11, day: 20, hour: 12)))
        XCTAssertLessThan(NativeFinanceAlertRules.delivery(after: noon).timeIntervalSince(noon), 10)
    }

    func testWeeklySummaryText() {
        let rows: [Record] = [
            ["date": .string("2026-11-18"), "amount": .number(-700), "type": .string("Investimento")],
            ["date": .string("2026-11-18"), "amount": .number(-800), "type": .string("Trasferimento")],
            ["date": .string("2026-11-20"), "amount": .number(-68), "category": .string("Ristoranti"), "type": .string("Spesa")],
            ["date": .string("2026-11-18"), "amount": .number(-146), "category": .string("Spesa"), "type": .string("Spesa")],
            ["date": .string("2026-11-01"), "amount": .number(-500), "category": .string("Affitto"), "type": .string("Spesa")]
        ]
        let text = NativeFinanceAlertRules.weekly(transactions: rows, today: "2026-11-21")
        XCTAssertTrue(text.hasPrefix("Spesi " + 214.0.euro), text)
        XCTAssertTrue(text.contains("Spesa la voce più alta"), text)
    }
}


extension NativeFinance93Tests {
    @MainActor func testDuplicateFuelThresholdsShareMonthlySlotAcrossRuleIDs() throws {
        func threshold(_ id: String, _ amount: Double, time: String = "10:00", delivery: String = "sound", enabled: Bool = true) -> JSONValue {
            .object(["id": .string(id), "type": .string("categoryOver"), "time": .string(time),
                     "delivery": .string(delivery), "enabled": .bool(enabled),
                     "params": .object(["category": .string("Benzina"), "amount": .number(amount)])])
        }
        let context = NativeHubContext(remaining: 40, daily: 8, daysLeft: 5, categorySpend: ["Benzina": 160],
                                       weekSpend: 0, eventsByDay: [:], shiftByDay: [:], intake: [:], goals: [:])
        let now = try XCTUnwrap(NativeHubPlan.moment("2026-11-23", "07:00"))
        var explicit = threshold("all", 150).object
        explicit["days"] = .array((1...7).map { .int($0) })
        let legacy = threshold("a", 150).object
        XCTAssertTrue(NativeHubPlan.duplicateThreshold(explicit, in: [legacy]))
        XCTAssertFalse(NativeHubPlan.duplicateThreshold(legacy, in: [legacy]))
        XCTAssertFalse(NativeHubPlan.duplicateThreshold(explicit, in: [threshold("off", 150, enabled: false).object]))
        let rules: [JSONValue] = [.object(explicit), threshold("a", 150), threshold("b", 150), threshold("other", 155),
                                  threshold("later", 150, time: "15:00"), threshold("quiet", 150, delivery: "quiet"),
                                  threshold("exact", 160), threshold("off", 100, enabled: false)]
        let doc: Record = ["rules": .array(rules)]
        let plan = NativeHubPlan.make(doc: doc, now: now, context: context)
        XCTAssertEqual(plan.map(\.rule).sorted(), ["all", "later", "other", "quiet"])
        let elapsed = try XCTUnwrap(NativeHubPlan.moment("2026-11-22", "10:00"))
        let refreshed = NativeHubPlan.make(doc: doc, now: now, context: context, scheduled: ["b": elapsed])
        XCTAssertEqual(refreshed.map(\.rule).sorted(), ["later", "other", "quiet"])
    }
}
