import SwiftUI

protocol NativeScopedResponse: Decodable {
    var clientScope: String { get }
}

protocol NativeFinanceReport: NativeScopedResponse {
    static var route: String { get }
}

struct NativePurposeReport: NativeFinanceReport {
    static let route = "purpose-period"
    let clientScope: String
    let version: Int
    let months: [Month]
    struct Month: Decodable {
        let month: String
        let observed: Bool
        let trackedSpendingCents, withdrawalCents, purposeReviewCount: Int
        let leaves: [Leaf]
    }
    struct Leaf: Decodable, Identifiable {
        let id, name: String
        let cents: Int
        let sources: [Source]
    }
    struct Source: Decodable {
        let categoryId: String?
        let cents, count: Int
    }
}

struct NativeCorrectedBudget: NativeFinanceReport {
    static let route = "budget-corrected"
    let clientScope: String
    let adjustmentCents: Int
    let budget: Budget?
    let closedSnapshot: Snapshot?
    struct Snapshot: Decodable { let capturedOn: String }
    struct Budget: Decodable {
        let month: String
        let complete: Bool
        let salaryCents, remainingCents: Int?
        let committedCents, spentCents: Int
    }
}

struct NativeCoverageReport: NativeFinanceReport {
    static let route = "utility-coverage"
    let clientScope, planId, referenceMonth: String
    let version, unknownCount, unverifiedCount, pendingCount, unassignedCount: Int
    let months: [Month]
    struct Month: Decodable {
        let month: String
        let covered: Bool
    }
}

struct NativeFinanceReports: View {
    @EnvironmentObject private var store: NativeStore
    @Environment(\.scenePhase) private var phase
    @AppStorage("native-hide-money") private var hidden = false
    let planID: String?
    @State private var retry = 0

    var body: some View {
        Group {
            if hidden || phase != .active {
                Label("Dettagli nascosti", systemImage: "eye.slash")
            } else if store.needsSignIn || store.server == nil {
                Text("Accedi dalle Impostazioni per consultare i dati.")
            } else {
                List {
                    if let planID {
                        NativeReportSection<NativeCoverageReport, AnyView>(query: [
                            URLQueryItem(name: "planId", value: planID), monthQuery
                        ]) { report in
                            guard report.version == 1, report.planId == planID,
                                  report.referenceMonth == store.financeMonth,
                                  report.months.contains(where: { $0.month == report.referenceMonth }) else { return nil }
                            return AnyView(coverage(report))
                        }
                    } else {
                        if store.financeMonth < CivilDate.month() {
                            NavigationLink("Rettifica spese e pagamenti") {
                                NativeCorrectionList(month: store.financeMonth) { retry += 1 }
                            }
                        }
                        NativeReportSection<NativePurposeReport, AnyView>(query: [
                            URLQueryItem(name: "last", value: store.financeMonth),
                            URLQueryItem(name: "count", value: "3")
                        ]) { report in
                            guard report.version == 1, report.months.count == 3,
                                  let month = report.months.last, month.month == store.financeMonth else { return nil }
                            return AnyView(purposes(month))
                        }
                        NativeBudgetSection(month: store.financeMonth)
                        NativeImpactSection(last: store.financeMonth)
                    }
                }
                .id([store.server?.absoluteString ?? "", String(store.reportGeneration), store.financeMonth, planID ?? "", String(retry)])
                .refreshable { retry += 1 }
            }
        }
        .navigationTitle(planID == nil ? CivilDate.monthTitle(store.financeMonth) : "Competenza")
        .navigationBarTitleDisplayMode(.inline)
        .privacySensitive()
    }

    private var monthQuery: URLQueryItem { URLQueryItem(name: "month", value: store.financeMonth) }
    private func money(_ cents: Int) -> String {
        (Decimal(cents) / 100).formatted(.currency(code: "EUR"))
    }

    private func purposes(_ month: NativePurposeReport.Month) -> some View {
        Section("Spese registrate") {
            if month.observed {
                LabeledContent("Spese tracciate", value: money(month.trackedSpendingCents))
                LabeledContent("Prelievi", value: money(month.withdrawalCents))
                if month.purposeReviewCount > 0 {
                    LabeledContent("Da verificare", value: String(month.purposeReviewCount))
                }
                ForEach(month.leaves) { leaf in
                    DisclosureGroup {
                        ForEach(leaf.sources.indices, id: \.self) { index in
                            let source = leaf.sources[index]
                            let category = NativeFinanceCategories.current?.categories?.first { $0.id == source.categoryId }
                            LabeledContent((category?.name ?? "Categoria da verificare") + " · \(source.count)", value: money(source.cents))
                        }
                    } label: {
                        LabeledContent(leaf.name, value: money(leaf.cents))
                    }
                }
            } else { Text("Nessuna spesa registrata nel mese.") }
        }
    }

    private func coverage(_ report: NativeCoverageReport) -> some View {
        Section("Copertura per mese") {
            if report.unknownCount > 0 || report.unverifiedCount > 0 || report.unassignedCount > 0 || report.pendingCount > 0 {
                Text("Ci sono pagamenti in attesa o da verificare. La copertura può essere incompleta.")
            }
            ForEach(report.months, id: \.month) { item in
                LabeledContent(CivilDate.monthTitle(item.month), value: item.covered ? "Coperto" : "Scoperto")
            }
        }
    }
}

struct NativeBudgetSection: View {
    let month: String
    var body: some View {
        NativeReportSection<NativeCorrectedBudget, AnyView>(query: [URLQueryItem(name: "month", value: month)]) { report in
            guard report.budget?.month == month else { return nil }
            return AnyView(budget(report))
        }
    }
    private func money(_ cents: Int) -> String { (Decimal(cents) / 100).formatted(.currency(code: "EUR")) }
    private func budget(_ report: NativeCorrectedBudget) -> some View {
        Section("Budget e rettifiche") {
            if let snapshot = report.closedSnapshot { Text("Budget chiuso il " + snapshot.capturedOn) }
            if let budget = report.budget {
                if let salary = budget.salaryCents { LabeledContent("Stipendio", value: money(salary)) }
                LabeledContent("Impegni e ripartizioni", value: money(budget.committedCents))
                LabeledContent("Spese non coperte", value: money(budget.spentCents))
            }
            if report.budget?.complete == true, let remaining = report.budget?.remainingCents {
                LabeledContent("Residuo", value: money(remaining)).accessibilityIdentifier("budget-final-remaining")
            } else { Text("Residuo non disponibile") }
            LabeledContent("Rettifiche del mese", value: money(report.adjustmentCents))
        }
    }

}

struct NativeReportSection<Report: NativeFinanceReport, Content: View>: View {
    @EnvironmentObject private var store: NativeStore
    let query: [URLQueryItem]
    let render: (Report) -> Content?
    @State private var result: Report?
    @State private var failed = false
    @State private var retry = 0

    var body: some View {
        Group {
            if let result, let content = render(result) { content }
            else if failed || result != nil {
                Section {
                    Text("Dati non disponibili. Verifica la connessione o aggiorna il mese.")
                    Button("Riprova") { retry += 1 }
                }
            } else { ProgressView("Aggiornamento") }
        }
        .task(id: retry) {
            failed = false
            result = nil
            do {
                let fresh = try await store.financeReport(Report.self, query: query)
                try Task.checkCancellation()
                result = fresh
            } catch {
                if !Task.isCancelled { failed = true }
            }
        }
    }
}
