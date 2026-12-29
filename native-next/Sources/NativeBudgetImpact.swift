import SwiftUI

struct NativeBudgetImpact: NativeFinanceReport {
    static let route = "budget-impact-period"
    let clientScope: String
    let version: Int
    let revision: Int
    let purpose: Bool
    let categories: [Category]
    let asOfDay: String
    let months: [Month]

    struct Category: Decodable { let id, name: String }
    struct Row: Decodable {
        enum Component: String, Decodable { case spending, commitment }
        let component: Component
        let categoryId, planKind: String?
        let kind: String
        let cents: Int
        var title: String {
            switch kind {
            case "ordinary": "Spese ordinarie"
            case "refund": "Rimborsi"
            case "fixed": "Costi ricorrenti"
            case "recovery": "Ripartizioni"
            case "extra": "Spese straordinarie"
            case "advance": "Anticipi"
            case "correction": "Rettifiche"
            case "plan": planKind == "fund" ? "Accantonamenti" : "Impegni"
            default: component == .spending ? "Altre spese" : "Altri impegni"
            }
        }
    }

    struct Group: Identifiable {
        let id: String?
        let name: String
        let rows: [Row]
        var cents: Decimal { rows.reduce(Decimal.zero) { $0 + Decimal($1.cents) } }
    }

    struct Month: Decodable {
        enum State: String, Decodable {
            case unavailable, commitments, closed, current
        }
        let month: String
        let state: State
        let totalCents, spentCents, committedCents: Int?
        let rows: [Row]

        func groups(_ labels: [String: String]) -> [Group] {
            Dictionary(grouping: rows, by: \.categoryId).map { id, parts in
                let name = id.map { labels[$0] ?? "Categoria non disponibile" } ?? "Non attribuito"
                return Group(id: id, name: name, rows: parts)
            }.sorted { $0.name < $1.name }
        }
    }

    func labels(catalog: NativePlanCatalog? = nil) -> [String: String]? {
        let items: [Category]
        if purpose { items = categories }
        else {
            guard let catalog, catalog.clientScope == clientScope, catalog.catalogRevision == revision else { return nil }
            items = catalog.catalog.categories.map { Category(id: $0.id, name: $0.name) }
        }
        guard Set(items.map(\.id)).count == items.count else { return nil }
        return Dictionary(uniqueKeysWithValues: items.map { ($0.id, $0.name) })
    }

    func matches(last: String, count: Int) -> Bool {
        guard version == 1, [3, 6, 12].contains(count), months.count == count,
              asOfDay.count == 10, revision >= 0 else { return false }
        let today = String(asOfDay.prefix(7))
        for (index, item) in months.enumerated() {
            let day = CivilDate.adding(index + 1 - count, to: last + "-01", component: .month)
            guard item.month == String(day.prefix(7)) else { return false }
            let amounts = [item.totalCents, item.spentCents, item.committedCents]
            guard amounts.allSatisfy({ ($0 == nil) == (item.state == .unavailable) }) else { return false }
            if item.state == .unavailable {
                guard item.rows.isEmpty else { return false }
                continue
            }
            let expected: Month.State = item.month > today ? .commitments : (item.month == today ? .current : .closed)
            func sum(_ component: Row.Component) -> Decimal {
                item.rows.filter { $0.component == component }.reduce(Decimal.zero) { $0 + Decimal($1.cents) }
            }
            guard item.state == expected, let spent = item.spentCents, let held = item.committedCents,
                  let total = item.totalCents, sum(.spending) == Decimal(spent), sum(.commitment) == Decimal(held),
                  Decimal(total) == Decimal(spent) + Decimal(held) else { return false }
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
            if report.purpose {
                guard let labels = report.labels() else { return nil }
                return AnyView(details(report, labels))
            }
            return AnyView(NativeReportSection<NativePlanCatalog, AnyView>(query: [
                URLQueryItem(name: "month", value: String(report.asOfDay.prefix(7)))
            ]) { catalog in
                guard let labels = report.labels(catalog: catalog) else { return nil }
                return AnyView(details(report, labels))
            })
        }.id(count)
    }

    private func details(_ report: NativeBudgetImpact, _ labels: [String: String]) -> some View {
        Section(report.purpose ? "Per scopo" : "Per categoria") {
            ForEach(report.months.reversed(), id: \.month) { item in
                monthRow(item, labels)
            }
        }
    }

    private func money(_ cents: Int) -> String {
        (Decimal(cents) / 100).formatted(.currency(code: "EUR"))
    }

    @ViewBuilder private func monthRow(_ item: NativeBudgetImpact.Month, _ labels: [String: String]) -> some View {
        let title = CivilDate.monthTitle(item.month)
        if let total = item.totalCents, let spent = item.spentCents, let committed = item.committedCents {
            DisclosureGroup {
                if item.state != .commitments {
                    LabeledContent("Spese non coperte", value: money(spent))
                }
                LabeledContent("Impegni e ripartizioni", value: money(committed))
                ForEach(item.groups(labels)) { group in
                    DisclosureGroup {
                        ForEach(group.rows.indices, id: \.self) { i in
                            let row = group.rows[i]
                            LabeledContent(row.title, value: money(row.cents))
                        }
                    } label: {
                        LabeledContent(group.name, value: (group.cents / 100).formatted(.currency(code: "EUR")))
                    }
                }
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
