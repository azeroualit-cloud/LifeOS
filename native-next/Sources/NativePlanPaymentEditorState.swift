import Foundation

/// Gate an asynchronously loaded quote to the exact currently edited direct-payment intent.
/// No payment or retry is triggered by receipt of a quote.
struct NativePlanPaymentEditorState {
    private(set) var generation = 0
    private(set) var proof: NativePlanPaymentProof?
    private(set) var loading = false
    private(set) var failure: String?
    private(set) var lastAccepted: NativePlanPaymentDraft?
    private(set) var lastUncovered: Int?
    private(set) var lastOpenMonth: String?

    mutating func begin(_ draft: NativePlanPaymentDraft?) -> Int {
        generation += 1; proof = nil; failure = nil; loading = draft != nil
        return generation
    }
    /// A changed draft starts with the existing all-savings default. A fresh quote for the same
    /// draft retains a valid user choice; if funds changed, the view explicitly asks for review.
    mutating func accept(_ value: NativePlanPaymentProof, for current: NativePlanPaymentDraft?, token: Int,
                         pending: Bool, split: NativeExpenseSplit) -> (savings: Int, resetMonths: Bool, changed: Bool)? {
        guard token == generation, !pending, let current, value.draft == current,
              (try? value.quote.validate(current)) != nil else { return nil }
        let same = lastAccepted == current
        let savings = split.savings
        let validSavings = savings >= 0 && savings <= value.quote.uncoveredCents
        let validMonths = value.quote.utilityPeriod != nil || savings == value.quote.uncoveredCents ||
            split.chosenMonths(day: value.quote.firstOpenMonth + "-01").allSatisfy { $0 >= value.quote.firstOpenMonth }
        let changed = same && (lastUncovered != value.quote.uncoveredCents || lastOpenMonth != value.quote.firstOpenMonth || !validMonths)
        let wasAllSavings = same && lastUncovered == savings
        let nextSavings = same && validSavings && !wasAllSavings ? savings : value.quote.uncoveredCents
        proof = value; loading = false; failure = nil
        lastAccepted = current; lastUncovered = value.quote.uncoveredCents; lastOpenMonth = value.quote.firstOpenMonth
        return (nextSavings, !same || !validSavings || !validMonths || wasAllSavings, changed)
    }
    mutating func reject(_ text: String, token: Int) {
        guard token == generation else { return }
        proof = nil; loading = false; failure = text
    }
    func usable(for draft: NativePlanPaymentDraft?, pending: Bool) -> NativePlanPaymentProof? {
        guard !pending, !loading, let draft, let proof, proof.draft == draft,
              (try? proof.quote.validate(draft)) != nil else { return nil }
        return proof
    }
    /// Bills have a competence period and, independently, default open budget month.
    /// Non-bills retain the user's chosen open months; all-saving remainder has none.
    static func allocation(quote: NativePlanPaymentQuote, split: NativeExpenseSplit) -> (savings: Int, months: [String])? {
        let savings = split.savings
        guard (0...quote.uncoveredCents).contains(savings) else { return nil }
        if savings == quote.uncoveredCents { return (savings, []) }
        let months = quote.utilityPeriod != nil ? [quote.firstOpenMonth] : split.chosenMonths(day: quote.firstOpenMonth + "-01")
        guard !months.isEmpty, months.count <= 12, Set(months).count == months.count,
              months.allSatisfy({ NativePlanRules.validMonth($0) && $0 >= quote.firstOpenMonth }) else { return nil }
        return (savings, months)
    }
    static func canonicalUtility(_ plan: Record) -> Bool? {
        guard case .bool(let value)? = plan["utilityCostFund"] else { return nil }
        return value
    }
}

struct NativePlanQuoteLoadKey: Equatable {
    let draft: NativePlanPaymentDraft?
    let refresh: Int
}
