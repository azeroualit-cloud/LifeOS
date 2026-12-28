import Foundation

/// Connected finance reads the same signed-cent projection as the backend budget. Missing DTOs never trigger legacy heuristics.
struct NativeConnectedSalaryPresentation {
    struct Totals: Equatable {
        let salary: Int?
        let committed: Int?
        let spent: Int?
        let remaining: Int?
    }
    struct Entry: Identifiable, Equatable {
        let id: String
        let label: String
        let cents: Int
        let kind: String
        let groupId: String?
        let groupName: String?
        let planKind: String?
        let commitment: Bool
    }
    struct Group: Identifiable, Equatable {
        let id: String
        let label: String
        let color: Int
        let entries: [Entry]
        var cents: Int { entries.reduce(0) { $0 + $1.cents } }
    }
    private struct Allocation {
        let totals: Totals
        let complete: Bool
        let entries: [Entry]
    }
    let totals: Totals
    private let allocation: Allocation?
    var signedAdjustments: [Entry] { allocation?.entries.filter { $0.cents < 0 } ?? [] }

    init(summary: Record, month: String) {
        let observedSalary = summary["salaryObservationAvailable"] == .bool(true)
        let fallback = Totals(salary: observedSalary ? Self.euros(summary["monthlySalary"]) : nil,
                              committed: Self.euros(summary["monthlyCommitted"]), spent: Self.euros(summary["monthlySpent"]),
                              remaining: observedSalary ? Self.euros(summary["monthlyRemaining"]) : nil)
        let validated = Self.decode(summary, month: month, fallback: fallback)
        allocation = validated
        totals = validated?.totals ?? fallback
    }

    /// The hero's discretionary budget is the signed spent plus signed remaining.
    /// A negative spent amount or unavailable denominator cannot be represented by a progress bar.
    var budgetTotalCents: Int? {
        guard let spent = totals.spent, let remaining = totals.remaining else { return nil }
        let (total, overflow) = spent.addingReportingOverflow(remaining)
        return !overflow && abs(Double(total)) <= Self.safe ? total : nil
    }
    var canShowBudgetBar: Bool {
        guard let spent = totals.spent, let total = budgetTotalCents else { return false }
        return spent >= 0 && total > 0
    }

    private static let safe = 9_007_199_254_740_991.0
    private static func integer(_ value: JSONValue?) -> Int? {
        guard case .number(let n)? = value, n.isFinite, abs(n) <= safe, n.rounded() == n else { return nil }
        return Int(n)
    }
    private static func euros(_ value: JSONValue?) -> Int? {
        guard case .number(let n)? = value, n.isFinite else { return nil }
        let scaled = n * 100, rounded = scaled.rounded()
        guard abs(rounded) <= safe, abs(scaled - rounded) <= max(0.000001, abs(scaled) * Double.ulpOfOne * 2) else { return nil }
        return Int(rounded)
    }
    private static func nullableInteger(_ value: JSONValue?) -> Int?? {
        if value == .null { return .some(nil) }
        guard let n = integer(value) else { return nil }
        return .some(n)
    }
    private static func nullableText(_ value: JSONValue?) -> String?? {
        if value == .null { return .some(nil) }
        guard case .string(let text)? = value, !text.isEmpty else { return nil }
        return .some(text)
    }
    private static func sum(_ entries: [Entry]) -> Int? {
        var sum = 0
        for entry in entries {
            let (next, overflow) = sum.addingReportingOverflow(entry.cents)
            guard !overflow, abs(Double(next)) <= safe else { return nil }
            sum = next
        }
        return sum
    }
    private static func decode(_ summary: Record, month: String, fallback: Totals) -> Allocation? {
        guard case .object(let dto)? = summary["salaryAllocation"], dto["version"] == .int(1), dto["month"] == .string(month),
              dto.text("asOfDay").count == 10, CivilDate.day(CivilDate.date(dto.text("asOfDay"))) == dto.text("asOfDay"),
              let revision = integer(dto["revision"]), revision >= 0,
              let profile = integer(dto["profileRevision"]), profile >= 0, case .bool(let complete)? = dto["complete"],
              let salary = nullableInteger(dto["salaryCents"]), let remaining = nullableInteger(dto["remainingCents"]),
              let committed = integer(dto["committedCents"]), let spent = integer(dto["spentCents"]),
              let unknownCount = integer(dto["unknownCount"]), unknownCount >= 0, integer(dto["unknownCents"]) != nil,
              case .bool(let profileVerified)? = dto.record("coverage")["profileVerified"],
              case .bool(let unknownIncome)? = dto.record("coverage")["unknownIncome"],
              case .bool(let salaryObserved)? = summary["salaryObservationAvailable"], salaryObserved == (salary != nil),
              salary == fallback.salary, committed == fallback.committed, spent == fallback.spent,
              case .array(let commitments)? = dto["commitments"], case .array(let spending)? = dto["spending"] else { return nil }
        if complete {
            guard profileVerified, !unknownIncome, unknownCount == 0, let salary, let remaining,
                  remaining == fallback.remaining else { return nil }
            let (subtotal, overflow1) = salary.subtractingReportingOverflow(committed)
            let (residual, overflow2) = subtotal.subtractingReportingOverflow(spent)
            guard !overflow1, !overflow2, residual == remaining else { return nil }
        } else if remaining != nil { return nil }
        guard let commitmentRows = entries(commitments, commitment: true), let spendingRows = entries(spending, commitment: false),
              sum(commitmentRows) == committed, sum(spendingRows) == spent else { return nil }
        return Allocation(totals: Totals(salary: salary, committed: committed, spent: spent, remaining: remaining),
                          complete: complete, entries: commitmentRows + spendingRows)
    }
    private static func entries(_ rows: [JSONValue], commitment: Bool) -> [Entry]? {
        let kinds = commitment ? ["fixed", "extra", "advance", "recovery", "plan"] : ["ordinary", "refund"]
        var result: [Entry] = []
        for (index, item) in rows.enumerated() {
            guard case .object(let row) = item, kinds.contains(row.text("kind")), let cents = integer(row["cents"]),
                  let categoryId = nullableText(row["categoryId"]), let categoryName = nullableText(row["categoryName"]),
                  let groupId = nullableText(row["groupId"]), let groupName = nullableText(row["groupName"]),
                  groupId != nil || groupName == nil, categoryId != nil || (categoryName == nil && groupId == nil) else { return nil }
            let kind = row.text("kind"), planId = row.text("planId"), planKind = row.text("planKind")
            if kind == "plan", planId.isEmpty { return nil }
            let kindLabel = ["fixed": "Impegno", "extra": "Straordinarie", "advance": "Anticipi", "recovery": "Recuperi",
                             "plan": "Piano", "ordinary": "Spesa non attribuita", "refund": "Rimborso non attribuito"][kind] ?? "Non attribuito"
            let label = row.text("name", fallback: categoryName ?? kindLabel)
            let id = (commitment ? "commitment:" : "spending:") + kind + ":" + (categoryId ?? "-") + ":" + planId + ":" + String(index)
            result.append(Entry(id: id, label: label, cents: cents, kind: kind, groupId: groupId, groupName: groupName,
                                planKind: planKind.isEmpty ? nil : planKind, commitment: commitment))
        }
        return result
    }

    /// A treemap is a positive partition, not a way to hide credits/deficits. Signed rows are shown separately.
    func groups(mode: NativeSalaryMap.Mode) -> [Group]? {
        guard let allocation, allocation.complete, let salary = totals.salary, salary > 0,
              let remaining = totals.remaining, remaining >= 0,
              allocation.entries.allSatisfy({ $0.cents >= 0 && ($0.kind != "plan" || ["fixed", "estimated", "fund", "goal", "advance", "recovery"].contains($0.planKind ?? "")) }) else { return nil }
        var result: [String: Group] = [:]
        for entry in allocation.entries where entry.cents > 0 {
            let key: String, label: String, color: Int
            switch mode {
            case .area:
                if let group = entry.groupId, let name = entry.groupName {
                    key = "area:" + group; label = name
                    let hash = group.utf8.reduce(UInt64(1469598103934665603)) { ($0 ^ UInt64($1)) &* 1099511628211 }
                    color = 6 + Int(hash % 10)
                } else { key = "unallocated"; label = "Non attribuito"; color = 15 }
            case .natura:
                if !entry.commitment { key = "nature:spending"; label = "Spese di vita"; color = 17 }
                else if entry.planKind == "fund" || entry.planKind == "goal" { key = "nature:savings"; label = "Messo da parte"; color = 18 }
                else { key = "nature:commitments"; label = "Impegni del mese"; color = 16 }
            }
            let prior = result[key]?.entries ?? []
            result[key] = Group(id: key, label: label, color: color, entries: prior + [entry])
        }
        if remaining > 0 {
            let entry = Entry(id: "remaining", label: "Libero", cents: remaining, kind: "remaining", groupId: nil, groupName: nil, planKind: nil, commitment: false)
            result["remaining"] = Group(id: "remaining", label: "Libero", color: 3, entries: [entry])
        }
        let groups = result.values.sorted { $0.cents == $1.cents ? $0.id < $1.id : $0.cents > $1.cents }
        guard Self.sum(groups.flatMap(\.entries)) == salary else { return nil }
        return groups
    }
}
