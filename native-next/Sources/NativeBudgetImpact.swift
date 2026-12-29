import SwiftUI

struct NativeBudgetImpact: NativeFinanceReport {
    static let route = "budget-impact-period"
    let clientScope: String
    let version: Int
    let months: [Month]

    struct Month: Decodable {
        enum State: String, Decodable {
            case unavailable, commitments, closed, current
        }
        let month: String
        let state: State
        let totalCents, spentCents, committedCents: Int?
    }

    func matches(last: String, count: Int) -> Bool {
        guard version == 1, [3, 6, 12].contains(count), months.count == count else { return false }
        for (index, item) in months.enumerated() {
            let day = CivilDate.adding(index + 1 - count, to: last + "-01", component: .month)
            guard item.month == String(day.prefix(7)) else { return false }
            let amounts = [item.totalCents, item.spentCents, item.committedCents]
            guard amounts.allSatisfy({ ($0 == nil) == (item.state == .unavailable) }) else { return false }
        }
        return true
    }
}

struct NativeImpactSection: View {
    let last: String
    @State private var count = 3

    var body: some View {
        Section("Impatto sul budget") {
            Picker("Periodo", selection: $count) {
                ForEach([3, 6, 12], id: \.self) { Text("\($0) mesi").tag($0) }
            }
        }
        NativeReportSection<NativeBudgetImpact, AnyView>(query: [
            URLQueryItem(name: "last", value: last),
            URLQueryItem(name: "count", value: String(count))
        ]) { report in
            guard report.matches(last: last, count: count) else { return nil }
            return AnyView(Section {
                ForEach(report.months.reversed(), id: \.month) { item in
                    monthRow(item)
                }
            })
        }.id(count)
    }

    private func money(_ cents: Int) -> String {
        (Decimal(cents) / 100).formatted(.currency(code: "EUR"))
    }

    @ViewBuilder private func monthRow(_ item: NativeBudgetImpact.Month) -> some View {
        let title = CivilDate.monthTitle(item.month)
        if let total = item.totalCents, let spent = item.spentCents, let committed = item.committedCents {
            DisclosureGroup {
                if item.state != .commitments {
                    LabeledContent("Spese non coperte", value: money(spent))
                }
                LabeledContent("Impegni e ripartizioni", value: money(committed))
            } label: {
                VStack(alignment: .leading) {
                    Text(title)
                    if item.state == .commitments { Text("Solo impegni").font(.caption) }
                    if item.state == .closed { Text("Mese chiuso").font(.caption) }
                }
                Spacer()
                Text(money(total))
            }
        } else {
            LabeledContent(title, value: "Non disponibile")
        }
    }
}
