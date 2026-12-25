import SwiftUI

/// Positive exact allocation uses the existing treemap component. If no valid partition exists, only signed server totals are shown.
struct NativeConnectedSalaryMapCard: View {
    let summary: Record
    let month: String
    let hidden: Bool
    @AppStorage("lifeos-sc-mode") private var mode = NativeSalaryMap.Mode.area.rawValue
    @ScaledMetric(relativeTo: .body) private var mapHeight: CGFloat = 200
    @State private var selected: Selection?
    private struct Selection: Identifiable { let id: String }

    private func money(_ cents: Int?) -> String {
        guard !hidden else { return "••••" }
        return cents.map { (Double($0) / 100).euro } ?? "—"
    }
    var body: some View {
        let presentation = NativeConnectedSalaryPresentation(summary: summary, month: month)
        let groups = presentation.groups(mode: NativeSalaryMap.Mode(rawValue: mode) ?? .area)
        VStack(alignment: .leading, spacing: NativeDesign.Space.medium) {
            HStack(alignment: .firstTextBaseline) {
                Text("Dove va lo stipendio").font(LOReadingStyle.section.bold()).accessibilityAddTraits(.isHeader)
                Spacer(minLength: NativeDesign.Space.small)
                Text(money(presentation.totals.salary)).font(.subheadline).monospacedDigit().foregroundStyle(NativeDesign.secondary)
                    .accessibilityIdentifier("finance-salary-canonical-income")
            }
            if let groups, !groups.isEmpty, let salary = presentation.totals.salary {
                LOSegmented(options: [("Per area", NativeSalaryMap.Mode.area.rawValue), ("Per natura", NativeSalaryMap.Mode.natura.rawValue)],
                            selection: Binding(get: { mode == NativeSalaryMap.Mode.natura.rawValue ? "Per natura" : "Per area" },
                                               set: { mode = $0 == "Per natura" ? NativeSalaryMap.Mode.natura.rawValue : NativeSalaryMap.Mode.area.rawValue }),
                            identifierPrefix: "salary-mode-")
                VStack(alignment: .leading, spacing: NativeDesign.Space.medium) {
                    NativeSalaryTreemap(entries: groups.map { .init(id: $0.id, title: $0.label, value: Double($0.cents) / 100, group: $0.color) },
                                        salary: Double(salary) / 100, hidden: hidden, height: mapHeight) { entry in
                        selected = Selection(id: entry.id)
                    }
                    Text("Tocca un gruppo per vedere le sue voci.").font(.footnote).foregroundStyle(NativeDesign.secondary)
                }
                .padding(.horizontal, NativeDesign.Layout.compactCardInset).padding(.vertical, NativeDesign.Layout.cardInsetVertical)
                .loCardSurface()
            } else {
                VStack(alignment: .leading, spacing: NativeDesign.Space.small) {
                    totalRow("Impegnato", cents: presentation.totals.committed)
                    totalRow("Speso netto", cents: presentation.totals.spent)
                    totalRow("Residuo", cents: presentation.totals.remaining)
                    ForEach(presentation.signedAdjustments) { entry in
                        totalRow(entry.label, cents: entry.cents)
                    }
                    Text("Ripartizione non disponibile.").font(.footnote).foregroundStyle(NativeDesign.secondary)
                        .accessibilityIdentifier("finance-salary-allocation-unavailable")
                }
                .padding(.horizontal, NativeDesign.Layout.compactCardInset).padding(.vertical, NativeDesign.Layout.cardInsetVertical)
                .loCardSurface()
            }
        }
        .accessibilityIdentifier("finance-salary-map")
        .sheet(item: $selected) { selection in
            if let group = groups?.first(where: { $0.id == selection.id }), let salary = presentation.totals.salary {
                NativeSalaryGroupSheet(group: group.color, items: group.entries.map {
                    NativeSalaryItem(name: $0.label, group: group.color, value: Double($0.cents) / 100, canonicalID: $0.id)
                }, salary: Double(salary) / 100, hidden: hidden, heading: group.label)
            }
        }
        .onChange(of: month) { _, _ in selected = nil }
        .onChange(of: groups?.map(\.id) ?? []) { _, active in
            if let selected, !active.contains(selected.id) { self.selected = nil }
        }
    }
    private func totalRow(_ label: String, cents: Int?) -> some View {
        HStack {
            Text(label).font(.subheadline)
            Spacer(minLength: NativeDesign.Space.small)
            Text(money(cents)).font(.subheadline).monospacedDigit()
        }
    }
}
