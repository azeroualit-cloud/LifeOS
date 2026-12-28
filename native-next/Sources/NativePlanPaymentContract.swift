import Foundation

/// Complete direct payment intent. Dates/amounts are never inferred from the nominal plan rate.
struct NativePlanPaymentDraft: Codable, Equatable {
    let planId: String
    let date: String
    let cycleMonth: String
    let amountCents: Int
    let competenceMonths: Int
    let competenceStartMonth: String?
    let competenceEndMonth: String?
}

struct NativePlanPaymentQuote: Decodable, Equatable {
    struct Period: Decodable, Equatable {
        let start: String
        let end: String
        let count: Int
    }
    let version: Int
    let planId: String
    let categoryId: String
    let utilityCostFund: Bool
    let date: String
    let cycleMonth: String
    let amountCents: Int
    let competenceMonths: Int
    let utilityPeriod: Period?
    let availableCents: Int
    let fromFundCents: Int
    let uncoveredCents: Int
    let firstOpenMonth: String
    let planRevision: Int
    let catalogRevision: Int
    let clientScope: String

    func validate(_ draft: NativePlanPaymentDraft) throws {
        guard version == 1, !planId.isEmpty, !categoryId.isEmpty,
              planId == draft.planId, date == draft.date, cycleMonth == draft.cycleMonth,
              amountCents == draft.amountCents, (1...100_000_000).contains(amountCents),
              competenceMonths == draft.competenceMonths, (1...12).contains(competenceMonths),
              availableCents >= 0, availableCents <= 9_007_199_254_740_991,
              fromFundCents == min(amountCents, availableCents), uncoveredCents == amountCents - fromFundCents,
              planRevision >= 0, planRevision < 9_007_199_254_740_991,
              catalogRevision >= 0, catalogRevision <= 9_007_199_254_740_991,
              clientScope.range(of: #"^[a-f0-9]{64}$"#, options: .regularExpression) != nil,
              NativePlanRules.validMonth(firstOpenMonth), NativePlanRules.validMonth(cycleMonth),
              CivilDate.day(CivilDate.date(date)) == date,
              date <= CivilDate.day(), cycleMonth <= CivilDate.month(),
              firstOpenMonth == max(String(date.prefix(7)), CivilDate.month()) else { throw Message(text: "Anteprima pagamento non valida. Aggiornala prima di confermare.") }
        if let period = utilityPeriod {
            guard utilityCostFund, period.start == draft.competenceStartMonth,
                  period.end == draft.competenceEndMonth, period.count == competenceMonths,
                  (try? NativePlanRules.months(period.start, period.end).count) == period.count else {
                throw Message(text: "Periodo della bolletta cambiato. Aggiorna l'anteprima.")
            }
        } else if draft.competenceStartMonth != nil || draft.competenceEndMonth != nil {
            throw Message(text: "Periodo della bolletta non confermato.")
        }
    }
}

/// Proof is tied to the connected origin and its in-memory generation when the quote arrived.
struct NativePlanPaymentProof {
    let draft: NativePlanPaymentDraft
    let quote: NativePlanPaymentQuote
    let origin: String
    let connectionRevision: Int
}

struct NativePaymentShare: Codable, Equatable {
    let month: String
    let cents: Int
}

struct NativeCanonicalPlanCommand: Codable, Equatable {
    let type: String
    let planId: String
    let date: String
    let cycleMonth: String
    let amountCents: Int
    let competenceMonths: Int
    let competenceStartMonth: String?
    let competenceEndMonth: String?
    let expectedAvailableCents: Int
    let utilitySavingsCents: Int?
    let billBudgetMonths: [String]?
    let recoveryAmountCents: Int?
    let recoveryMonths: [String]?
    var recoveryAllocations: [NativePaymentShare]? = nil
    var billBudgetAllocations: [NativePaymentShare]? = nil
}

struct NativeCanonicalPlanRequest: Codable, Equatable {
    let requestId: String
    let expectedRevision: Int
    let catalogRevision: Int
    let command: NativeCanonicalPlanCommand
}

/// Durable manual-only unresolved payment. Not NativeArchive.pending (no background replay).
struct NativePlanPaymentIntent: Codable, Equatable {
    let origin: String
    let scope: String
    let request: NativeCanonicalPlanRequest

    init(proof: NativePlanPaymentProof, savingsCents: Int, budgetMonths: [String], requestID: String, exact: [NativePaymentShare]? = nil) throws {
        let q = proof.quote, draft = proof.draft
        try q.validate(draft)
        guard requestID.range(of: #"^[a-zA-Z0-9-]{8,80}$"#, options: .regularExpression) != nil,
              (0...q.uncoveredCents).contains(savingsCents) else { throw Message(text: "Ripartizione non valida.") }
        let budget = q.uncoveredCents - savingsCents
        let months = budgetMonths.sorted()
        guard months.count <= 12, Set(months).count == months.count,
              months.allSatisfy({ NativePlanRules.validMonth($0) && $0 >= q.firstOpenMonth }),
              budget == 0 || !months.isEmpty else { throw Message(text: "Scegli mesi di budget aperti.") }
        let isBill = q.utilityPeriod != nil
        if let exact {
            guard !exact.isEmpty, exact.map(\.month) == months,
                  exact.allSatisfy({ (1...100_000_000).contains($0.cents) && $0.month <= (isBill ? "2099-12" : "2039-12") }),
                  exact.reduce(0, { $0 + $1.cents }) == budget else {
                throw Message(text: "Controlla le quote e i mesi selezionati.")
            }
        }
        origin = proof.origin; scope = q.clientScope
        request = NativeCanonicalPlanRequest(requestId: requestID, expectedRevision: q.planRevision, catalogRevision: q.catalogRevision,
            command: NativeCanonicalPlanCommand(type: "pay", planId: q.planId, date: q.date, cycleMonth: q.cycleMonth,
                amountCents: q.amountCents, competenceMonths: q.competenceMonths,
                competenceStartMonth: q.utilityPeriod?.start, competenceEndMonth: q.utilityPeriod?.end,
                expectedAvailableCents: q.availableCents,
                utilitySavingsCents: isBill ? savingsCents : nil,
                billBudgetMonths: isBill && budget > 0 ? months : nil,
                recoveryAmountCents: !isBill && budget > 0 ? budget : nil,
                recoveryMonths: !isBill && budget > 0 ? months : nil,
                recoveryAllocations: isBill ? nil : exact,
                billBudgetAllocations: isBill ? exact : nil))
    }
}

struct NativeCanonicalPlanReceipt: Decodable, Equatable {
    let status: String
    let revision: Int
    let planId: String?
    let paymentId: String?
}

enum NativeCanonicalPlanResult: Equatable {
    case applied(NativeCanonicalPlanReceipt)
    case stale
}
