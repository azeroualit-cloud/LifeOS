import Foundation

/// Shared by the form, previews and the explicit demo adapter. Server remains authoritative.
enum NativeExpenseRouting {
    static let ordinary = "__ordinary"
    /// FINANCE-SAVINGS-RESTORE-2026-11-16: one bank movement kept out of the monthly budget.
    static let savings = "__savings"
    static func coveredMonths(_ record: Record) -> Int {
        let values = [record.integer("financePlanCompetenceMonths"), record.integer("competence_months"), record.integer("months")]
        return min(12, max(1, values.first(where: { $0 > 0 }) ?? 1))
    }
    static func plans(_ source: [Record], payments: [Record], category: String, day: String, bill: Bool = false) -> [Record] {
        source.filter { p in
            ["fixed", "estimated", "goal", "fund"].contains(p.text("kind")) && p.text("status") == "active" && p.text("category") == category && (p.text("startMonth") <= String(day.prefix(7)) || bill && NativeUtilityPeriodDraft.isCostFund(p)) &&
            (bill && NativeUtilityPeriodDraft.isCostFund(p) || !["fixed", "estimated"].contains(p.text("kind")) || !NativePlanRules.isPaid(p, payments: payments, month: String(day.prefix(7))))
        }.sorted { $0.text("name") < $1.text("name") }
    }
    /// EXPENSE-ROUTING-EXPLICIT-2026-11-25: only a single recurring due (fixed / estimated) is preselected.
    /// Goals and funds are never chosen for the user: paying a goal closes it, so an unrelated expense
    /// of the same category must not be linked to them silently.
    static func suggestion(_ plans: [Record]) -> String {
        if plans.isEmpty { return ordinary }
        if plans.count == 1, ["fixed", "estimated"].contains(plans[0].text("kind")) { return plans[0].text("id") }
        return ""
    }
    static func available(_ plan: Record) -> Int { max(0, plan.integer(plan["availableCents"] == nil ? "fundCents" : "availableCents")) }
    static func split(amount: Int, plan: Record) -> (fund: Int, savings: Int) {
        let fund = min(max(0, amount), available(plan)); return (fund, max(0, amount - fund))
    }
    static func destination(_ selected: String) -> Record {
        let kind = selected == ordinary ? "ordinary" : selected == savings ? "savings" : "plan"
        var payload: Record = ["expenseRoutingVersion": .int(1), "expenseDestination": .string(kind)]
        if kind == "plan" { payload["planId"] = .string(selected) }
        return payload
    }
}


/// Capability failures must never be presented as connectivity failures.
enum NativeExpenseCapabilityError: LocalizedError {
    case routing, utilityCompetence
    var errorDescription: String? {
        switch self {
        case .routing: return "Il server collegato deve essere aggiornato per gestire fondi e pagamenti. I dati inseriti restano nell’editor."
        case .utilityCompetence: return "Il server collegato non supporta ancora il periodo della bolletta. Occorre aggiornarlo prima di confermare. I dati inseriti restano nell’editor."
        }
    }
    static func message(for error: Error) -> String {
        if let capability = error as? NativeExpenseCapabilityError { return capability.localizedDescription }
        if let network = error as? URLError, [.notConnectedToInternet, .networkConnectionLost, .timedOut, .cannotFindHost, .cannotConnectToHost, .dnsLookupFailed].contains(network.code) {
            return "Connessione al server non disponibile. Controlla la rete e riprova. I dati inseriti restano nell’editor."
        }
        return "Non posso verificare la destinazione. " + NativeFailure.message(error) + " I dati inseriti restano nell’editor."
    }
}
