import Foundation

enum MovementReview110 {
    static func deletionConfirmed(_ result: JSONValue) -> Bool {
        result == .bool(true) || result.object.integer("deleted") == 1
    }
    static func row(_ value: Record) -> Int {
        max(value.integer("source_row"), value.integer("row"))
    }
    static func matches(_ current: Record, _ saved: Record) -> Bool {
        guard !current.isEmpty, !saved.isEmpty else { return false }
        func fields(_ r: Record) -> [String] {
            [r.text("description", fallback: r.text("name")), r.text("actual_date", fallback: r.text("date")),
             r.text("movement_type", fallback: r.text("type")), r.text("category"), r.text("account"),
             r.text("notes", fallback: r.text("note")), r.text("recoveryMonths")]
        }
        let policy = saved.text("expenseDestination") == "savings" ? "savings" : saved.text("budgetTreatment", fallback: "auto")
        return fields(current) == fields(saved) && current.text("budgetTreatment", fallback: "auto") == policy
            && (abs(current.amount("amount")) * 100).rounded() == (abs(saved.amount("amount")) * 100).rounded()
            && (current.amount("recoveryAmount") * 100).rounded() == (saved.amount("recoveryAmount") * 100).rounded()
            && NativeExpenseRouting.coveredMonths(current) == NativeExpenseRouting.coveredMonths(saved)
    }
    static func restoredSplit(_ record: Record) -> NativeExpenseSplit? {
        guard record.text("budgetTreatment") == "recovery" else { return nil }
        let months = record.text("recoveryMonths").split(separator: ",").map { $0.trimmingCharacters(in: .whitespacesAndNewlines) }
        let day = record.text("actual_date", fallback: record.text("date"))
        let amount = Int((abs(record.amount("amount")) * 100).rounded())
        let recovery = Int((record.amount("recoveryAmount") * 100).rounded())
        guard recovery > 0, recovery <= amount, !months.isEmpty, Set(months).count == months.count,
              months.allSatisfy({ NativeExpenseSplit.offered(day: day).contains($0) }) else { return nil }
        return NativeExpenseSplit(savings: amount - recovery, months: months.sorted())
    }
    static func impact(cents: Int, available: Int, destination: String, bill: Bool, split: NativeExpenseSplit, day: String, month: String) -> Int {
        guard destination != NativeExpenseRouting.savings, !destination.isEmpty else { return 0 }
        let part = destination == NativeExpenseRouting.ordinary ? cents : max(0, cents - max(0, available))
        var share = split
        share.change(0, amount: part, allowsAll: bill || destination != NativeExpenseRouting.ordinary)
        return share.shares(part, day: bill ? NativeExpenseSplit.billDay(day) : day).first { $0.month == month }?.cents ?? 0
    }
}

extension NativeStore {
    func historyRow110(_ reference: Record) async throws -> Int {
        let reply = try await readDetailed("getMovementIdentity110", args: [.object(reference)], useCache: false).value.object
        guard case .number(let n)? = reply["row"], n.isFinite, n >= 0, n < Double(Int.max), n.rounded() == n else {
            throw Message(text: "Identità del movimento non verificata.")
        }
        return Int(n)
    }
    func checkRestoration110(_ before: Record, id: String) async throws {
        let row = MovementReview110.row(before)
        guard row >= 2, !id.isEmpty,
              try await historyRow110(["row": .int(row)]) == 0,
              try await historyRow110(["id": .string(id)]) == 0 else {
            throw Message(text: "Il movimento risulta già presente. Ricarica il registro prima di procedere.")
        }
    }
}
