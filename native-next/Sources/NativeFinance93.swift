import SwiftUI

/// Build 93 Finanza – Panoramica (BUILD93-PREVIEW-FINAL-2026-11-21, FINANCE-PALETTE-2026-11-21).
/// Pure data first (tested), then the views.
struct NativeSalaryItem: Equatable, Identifiable {
    let name: String
    let group: Int
    let value: Double
    var rows: [NativeSalaryRow] = []
    /// IPA-102: the plan's category (or the spending category) and the plan kind, to place the item in its area.
    var category = ""
    var kind = ""
    var canonicalID: String? = nil
    var id: String { canonicalID ?? (String(group) + "|" + name) }
}
struct NativeSalaryRow: Equatable { let label: String; let value: Double }

enum NativeSalaryMap {
    /// Indices 0-3 keep their old meaning (shared with the colours and the expense forms); 4 and 5 are the
    /// groups added for FINANCE-100 (as on the site): Utenze and Spese rateizzate.
    static let groupTitles = ["Impegni del mese", "Messo da parte", "Speso", "Libero", "Utenze", "Spese rateizzate",
                              // IPA-102 «Per area» (6-15) and «Per natura» (16-18), same as the site (SALARY-AREAS / SALARY-MODE 2026-12-07).
                              "Casa", "Cibo", "Spostamenti", "Shopping", "Abbonamenti", "Salute e cura", "Tempo libero", "Risparmio", "Anticipi", "Altro",
                              "Fisse", "Spese di vita", "Messo da parte"]
    enum Mode: String { case area, natura }
    static let areaIndex: [String: Int] = ["Casa": 6, "Cibo": 7, "Spostamenti": 8, "Shopping": 9, "Abbonamenti": 10, "Salute e cura": 11,
                                           "Tempo libero": 12, "Risparmio": 13, "Anticipi": 14, "Altro": 15]
    /// Area of one item: name rules first (as the site), then the category, then the name.
    static func area(of item: NativeSalaryItem) -> Int {
        let name = item.name.lowercased()
        if item.group == 1 || name.contains("risparm") { return 13 }
        if item.kind == "advance" || name.hasPrefix("anticipo") { return 14 }
        if name.range(of: "protein|integrator|citrullin|devitaliz|otturaz|dentist|palestra|greentheory", options: .regularExpression) != nil { return 11 }
        for candidate in [item.category, item.name] where !candidate.isEmpty {
            let area = NativeCategoryTree.area(candidate)
            if area != "Altro" || NativeCategoryTree.label(candidate) == "Altro" || candidate == item.name { return areaIndex[area] ?? 15 }
        }
        return 15
    }
    /// The same items regrouped: by life area, or by nature (fixed, everyday spending, set aside). «Libero» stays group 3.
    static func regroup(_ items: [NativeSalaryItem], mode: Mode) -> [NativeSalaryItem] {
        items.map { item in
            guard item.group != 3 else { return item }
            let group: Int
            switch mode {
            case .area: group = area(of: item)
            case .natura: group = item.group == 1 ? 18 : item.group == 2 ? 17 : 16
            }
            return NativeSalaryItem(name: item.name, group: group, value: item.value, rows: item.rows, category: item.category, kind: item.kind)
        }
    }
    /// Order shown in the group list (site order): Utenze, Spese rateizzate, Impegni, Messo da parte, Speso, Libero.
    static let groupOrder = [4, 5, 0, 1, 2, 3]
    private static let utilityWords = ["utenz", "elettric", "acqua", "abbonam", "bolletta", "internet", "telefon", "luce", "gas"]

    static func isUtility(_ text: String) -> Bool {
        let lower = text.lowercased()
        return utilityWords.contains { word in
            word.count > 3 ? lower.contains(word) : lower.split(whereSeparator: { !$0.isLetter }).contains { $0 == Substring(word) }
        }
    }
    private static let savingWords = ["accanton", "risparm", "fondo", "messo da parte"]

    static func isSaving(_ name: String) -> Bool {
        let lower = name.lowercased()
        return savingWords.contains { lower.contains($0) }
    }

    /// PLAN-PURPOSE-100: one rule. A plan that pays someone (fixed cost at any interval, estimated bill, advance, instalments)
    /// is a commitment; only money that stays yours (fund, goal) is set aside.
    static func isMonthlyCommitment(_ plan: Record) -> Bool {
        !["fund", "goal"].contains(plan.text("kind"))
    }

    /// Utenze, Spese rateizzate, Impegni, Messo da parte: plan quotas first, then breakdown rows without a plan.
    /// The part of the budget no plan explains is returned apart: it is a note, never a tile (FINANCE-100).
    static func commitmentItems(summary: Record, plans: [Record]) -> (items: [NativeSalaryItem], unassigned: Double) {
        var result: [NativeSalaryItem] = []
        for plan in plans {
            let value = Double(plan.integer("contributionCents")) / 100, name = plan.text("name")
            guard value > 0, !name.isEmpty else { continue }
            let kind = plan.text("kind")
            let group: Int
            if !isMonthlyCommitment(plan) { group = 1 }
            else if kind == "recovery" { group = 5 }
            else if kind == "estimated" || isUtility(plan.text("category")) || isUtility(name) { group = 4 }
            else { group = 0 }
            let shown = kind == "recovery" ? name.replacingOccurrences(of: "^Recupero\\s*·\\s*", with: "", options: [.regularExpression, .caseInsensitive]) : name
            result.append(NativeSalaryItem(name: shown, group: group, value: value, category: plan.text("category"), kind: kind))
        }
        for row in summary.records("monthlyBudgetBreakdown") {
            let value = row.amount("amount"), name = row.text("name")
            guard value > 0, !name.isEmpty else { continue }
            // With the plans known, a row tied to a plan is already counted above.
            if !plans.isEmpty, !row.text("planId").isEmpty || row.integer("planId") != 0 { continue }
            result.append(NativeSalaryItem(name: name, group: isSaving(name) ? 1 : isUtility(name) ? 4 : 0, value: value))
        }
        var unassigned = 0.0
        if !plans.isEmpty {
            let salary = summary.amount("monthlySalary"), spentNow = max(0, summary.amount("monthlySpent"))
            let committedTotal = max(0, salary - spentNow - summary.amount("monthlyRemaining"))
            let difference = committedTotal - result.reduce(0) { $0 + $1.value }
            if salary > 0, difference > 0.5 { unassigned = difference }
        }
        return (result, unassigned)
    }

    /// Budget committed but not explained by a plan: shown as a note under the map.
    static func unassigned(summary: Record, plans: [Record]) -> Double { commitmentItems(summary: summary, plans: plans).unassigned }


    /// Commitments and savings come from the plans' quotas of the month and the breakdown rows without a plan,
    /// spending from the month's categories (largest four, the rest as "Altro"), the free part from the remaining budget.
    static func items(summary: Record, categories: [Record], plans: [Record] = []) -> [NativeSalaryItem] {
        var result = commitmentItems(summary: summary, plans: plans).items
        // A commitment (rent, bills) paid this month also appears among the categories:
        // count it once, as a commitment (build 95, «Affitto» was shown twice).
        let committed = Set(result.map { $0.name.lowercased() })
        var spent: [String: Double] = [:]
        for row in categories {
            let value = row.amount("amount"), name = row.text("name", fallback: "Altro")
            if value > 0, !committed.contains(name.lowercased()) { spent[name, default: 0] += value }
        }
        // Spending never exceeds what the budget recorded as spent this month.
        let spentTotal = spent.values.reduce(0, +), recorded = summary.amount("monthlySpent")
        if recorded > 0, spentTotal > recorded { for key in spent.keys { spent[key] = (spent[key] ?? 0) / spentTotal * recorded } }
        let sorted = spent.sorted { $0.value == $1.value ? $0.key < $1.key : $0.value > $1.value }
        // IPA-102: in the area map every category must reach its own area, so all of them are kept (small ones still merge below).
        for entry in sorted { result.append(NativeSalaryItem(name: NativeCategoryTree.label(entry.key), group: 2, value: entry.value, category: entry.key)) }
        let free = summary.amount("monthlyRemaining")
        if free > 0 { result.append(NativeSalaryItem(name: "Libero", group: 3, value: free, rows: [NativeSalaryRow(label: "Ancora da spendere", value: free)])) }
        return mergeSmall(result)
    }

    /// Entries under 2 % of the total join one «Altre voci» tile per group, listed in its detail,
    /// so the map has no tiny unnamed squares.
    static func mergeSmall(_ items: [NativeSalaryItem]) -> [NativeSalaryItem] {
        let total = items.reduce(0) { $0 + $1.value }
        guard total > 0 else { return items }
        var kept: [NativeSalaryItem] = []
        var small: [Int: [NativeSalaryItem]] = [:]
        for item in items {
            if item.value / total < 0.02 && item.name != "Libero" { small[item.group, default: []].append(item) } else { kept.append(item) }
        }
        for (group, list) in small.sorted(by: { $0.key < $1.key }) {
            if list.count == 1 { kept.append(list[0]); continue }
            let rows = list.flatMap { $0.rows.isEmpty ? [NativeSalaryRow(label: $0.name, value: $0.value)] : $0.rows }
            kept.append(NativeSalaryItem(name: "Altre voci", group: group, value: list.reduce(0) { $0 + $1.value }, rows: rows))
        }
        return kept
    }

    static func salary(summary: Record, items: [NativeSalaryItem]) -> Double {
        let declared = summary.amount("monthlySalary")
        return declared > 0 ? declared : items.reduce(0) { $0 + $1.value }
    }

    static func percent(_ value: Double, of salary: Double) -> String {
        guard salary > 0 else { return "" }
        let p = value / salary * 100
        return (p >= 10 ? String(Int(p.rounded())) : p.formatted(.number.precision(.fractionLength(1)))) + "%"
    }

    /// Squarified treemap: areas proportional to values, as close to squares as possible.
    static func squarify(_ values: [Double], in rect: CGRect) -> [CGRect] {
        let total = values.reduce(0, +)
        guard total > 0, rect.width > 0, rect.height > 0 else { return values.map { _ in .zero } }
        let scale = Double(rect.width * rect.height) / total
        let areas = values.map { $0 * scale }
        var rects = [CGRect](repeating: .zero, count: values.count)
        var free = rect
        var row: [Int] = []
        func worst(_ indexes: [Int], side: Double) -> Double {
            let sum = indexes.reduce(0) { $0 + areas[$1] }
            guard sum > 0, side > 0 else { return .infinity }
            let largest = indexes.map { areas[$0] }.max() ?? 0
            let smallest = indexes.map { areas[$0] }.min() ?? 0
            guard smallest > 0 else { return .infinity }
            return max(side * side * largest / (sum * sum), sum * sum / (side * side * smallest))
        }
        func layout() {
            let sum = row.reduce(0) { $0 + areas[$1] }
            guard sum > 0 else { row = []; return }
            if free.width >= free.height {
                let width = CGFloat(sum) / free.height
                var y = free.minY
                for index in row {
                    let height = CGFloat(areas[index]) / width
                    rects[index] = CGRect(x: free.minX, y: y, width: width, height: height); y += height
                }
                free = CGRect(x: free.minX + width, y: free.minY, width: max(0, free.width - width), height: free.height)
            } else {
                let height = CGFloat(sum) / free.width
                var x = free.minX
                for index in row {
                    let width = CGFloat(areas[index]) / height
                    rects[index] = CGRect(x: x, y: free.minY, width: width, height: height); x += width
                }
                free = CGRect(x: free.minX, y: free.minY + height, width: free.width, height: max(0, free.height - height))
            }
            row = []
        }
        for index in areas.indices where areas[index] > 0 {
            let side = Double(min(free.width, free.height))
            if row.isEmpty || worst(row + [index], side: side) <= worst(row, side: side) { row.append(index) }
            else { layout(); row.append(index) }
        }
        if !row.isEmpty { layout() }
        return rects
    }

    /// Group totals, largest first (main map of «Dove va lo stipendio»).
    static func groups(_ items: [NativeSalaryItem]) -> [(group: Int, total: Double)] {
        Dictionary(grouping: items, by: \.group).map { (group: $0.key, total: $0.value.reduce(0) { $0 + $1.value }) }
            .filter { $0.total > 0 }.sorted { $0.total == $1.total ? $0.group < $1.group : $0.total > $1.total }
    }
    /// Layout values with a floor, so a tiny share still gets a tile wide enough for its name.
    static func floored(_ values: [Double], minShare: Double) -> [Double] {
        let total = values.reduce(0, +)
        guard total > 0 else { return values }
        return values.map { $0 > 0 ? max($0, total * minShare) : 0 }
    }
    /// Groups laid out first (largest first), then each group's items inside its rectangle.
    static func tiles(_ items: [NativeSalaryItem], in rect: CGRect) -> [(item: NativeSalaryItem, rect: CGRect)] {
        let groups = Dictionary(grouping: items, by: \.group)
            .map { (group: $0.key, items: $0.value.sorted { $0.value > $1.value }, total: $0.value.reduce(0) { $0 + $1.value }) }
            .sorted { $0.total > $1.total }
        let groupRects = squarify(groups.map(\.total), in: rect)
        var result: [(item: NativeSalaryItem, rect: CGRect)] = []
        for (index, group) in groups.enumerated() {
            let inner = squarify(group.items.map(\.value), in: groupRects[index])
            for (offset, item) in group.items.enumerated() { result.append((item, inner[offset])) }
        }
        return result
    }
}

/// BUDGET-BAR-100: one bar for the month budget, shared by Finanza and the Dashboard card:
/// the spent part solid, the days gone by as a soft band, the rest on the track.
struct NativeBudgetBar: View {
    let spent: Double
    let total: Double
    let month: String
    let hidden: Bool

    static func dayShare(month: String) -> Double? {
        let today = CivilDate.day()
        guard String(today.prefix(7)) == month else { return nil }
        let count = CivilDate.calendar.range(of: .day, in: .month, for: CivilDate.date(month + "-01"))?.count ?? 30
        return Double(Int(today.suffix(2)) ?? 1) / Double(count)
    }
    static func dayLabel(month: String) -> String {
        let today = CivilDate.day()
        guard String(today.prefix(7)) == month else { return CivilDate.monthTitle(month) }
        let count = CivilDate.calendar.range(of: .day, in: .month, for: CivilDate.date(month + "-01"))?.count ?? 30
        return "giorno " + String(Int(today.suffix(2)) ?? 1) + " di " + String(count)
    }

    /// IPA-102 (site parity, FINAN-101): what you should have spent by today, and how far over or under it you are.
    static func pace(spent: Double, total: Double, month: String) -> (amount: Double, over: Double)? {
        guard let share = dayShare(month: month), total > 0 else { return nil }
        let amount = total * min(max(share, 0), 1)
        return (amount, spent - amount)
    }
    static func paceText(spent: Double, total: Double, month: String) -> String? {
        guard let pace = pace(spent: spent, total: total, month: month) else { return nil }
        return "oggi: " + pace.amount.euro + " · " + (pace.over > 0.5 ? pace.over.euro + " oltre il ritmo" : max(0, -pace.over).euro + " sotto il ritmo")
    }

    var body: some View {
        let scale = max(total, 0.01)
        let marker = Self.dayShare(month: month).map { min(max($0, 0), 1) }
        let colour = NativeDesign.financeBudget[0]
        return GeometryReader { proxy in
            let width = proxy.size.width
            let spentShare = CGFloat(min(spent, scale) / scale)
            // IPA-102 (Nas 7/12): the spent part up to today's mark is solid; past the mark it is the same colour,
            // darker and striped, so you see by how much you are over. The month already gone is a soft band under it (no line).
            let solid = marker.map { min(spentShare, CGFloat($0)) } ?? spentShare
            let beyond = max(0, spentShare - solid)
            ZStack(alignment: .leading) {
                Capsule().fill(NativeDesign.barTrack)
                // DASHBOARD-APP-107 (Nas 8/12): no drawn line for today. The part of the month already gone is a soft band
                // under the spent amount (site logic): spent up to the band is solid, past it the same colour darker and striped.
                if let marker {
                    Rectangle().fill(colour.opacity(0.3)).frame(width: width * CGFloat(marker))
                        .frame(width: width, alignment: .leading).clipShape(Capsule())
                }
                if spent > 0 {
                    HStack(spacing: NativeDesign.Space.none) {
                        Rectangle().fill(colour).frame(width: max(0, width * solid))
                        if beyond > 0 {
                            ZStack {
                                Rectangle().fill(Color.black)
                                Rectangle().fill(colour.opacity(0.52))
                                NativeStripes().stroke(colour.opacity(0.78), lineWidth: 4)
                            }
                            .frame(width: width * beyond).clipped()
                        }
                    }
                    .frame(width: width, alignment: .leading)
                    .clipShape(Capsule())
                }
            }
        }
        .frame(height: NativeDesign.Space.medium)
        .accessibilityElement()
        .accessibilityLabel(hidden ? "Budget del mese" : "Budget del mese " + total.euro + ": speso " + spent.euro + (Self.paceText(spent: spent, total: total, month: month).map { ", " + $0 } ?? ""))
    }
}

/// Diagonal stripes (135°) for the part of the budget spent beyond today's pace.
struct NativeStripes: Shape {
    var gap: CGFloat = 8
    func path(in rect: CGRect) -> Path {
        var path = Path()
        var x = rect.minX - rect.height
        while x < rect.maxX + rect.height {
            path.move(to: CGPoint(x: x, y: rect.maxY)); path.addLine(to: CGPoint(x: x + rect.height, y: rect.minY))
            x += gap
        }
        return path
    }
}

/// Budget hero: remaining, per day, spent split by category, month progress.
struct NativeBudgetHero93: View {
    let summary: Record
    let categories: [Record]
    let month: String
    let hidden: Bool
    let connected: Bool
    private let canonical: NativeConnectedSalaryPresentation?
    @ScaledMetric(relativeTo: .largeTitle) private var amountSize = NativeDesign.Layout.budgetAmount

    private var overview: NativeFinanceOverview { NativeFinanceOverview(summary: summary, month: month) }
    private var spent: Double { max(0, summary.amount("monthlySpent")) }
    private var total: Double { spent + max(0, summary.amount("monthlyRemaining")) }
    init(summary: Record, categories: [Record], month: String, hidden: Bool, connected: Bool = false) {
        self.summary = summary
        self.categories = categories
        self.month = month
        self.hidden = hidden
        self.connected = connected
        canonical = connected ? NativeConnectedSalaryPresentation(summary: summary, month: month) : nil
    }
    private func euros(_ cents: Int?) -> Double? { cents.map { Double($0) / 100 } }
    private var shownRemaining: Double? { connected ? euros(canonical?.totals.remaining) : overview.remaining }
    private var shownSpent: Double? { connected ? euros(canonical?.totals.spent) : spent }
    private var shownTotal: Double? { connected ? euros(canonical?.budgetTotalCents) : total }
    private var usableBar: Bool { !connected || canonical?.canShowBudgetBar == true }
    private var days: Int { connected ? NativeValidation.dailyBudget(summary, month: month).days : overview.days }
    private var spendingLabel: String {
        if hidden { return "speso ••••" }
        guard let shownSpent else { return "Spesa non disponibile" }
        return "speso " + shownSpent.euro + (shownTotal.map { " di " + $0.euro } ?? "")
    }
    private var dayLabel: String { NativeBudgetBar.dayLabel(month: month) }

    var body: some View {
        VStack(alignment: .leading, spacing: NativeDesign.Space.small) {
            Text("Budget rimanente").font(.subheadline.weight(.semibold)).foregroundStyle(NativeDesign.financeTitle)
            ViewThatFits(in: .horizontal) {
                HStack(alignment: .firstTextBaseline, spacing: NativeDesign.Space.medium) { amount; Spacer(minLength: 0); daily }
                VStack(alignment: .leading, spacing: NativeDesign.Space.xs) { amount; daily }
            }
            if usableBar, let shownSpent, let shownTotal {
                NativeBudgetBar(spent: shownSpent, total: shownTotal, month: month, hidden: hidden)
            } else {
                Capsule().fill(NativeDesign.barTrack).frame(height: NativeDesign.Space.medium)
                    .accessibilityLabel("Metrica di avanzamento non disponibile")
            }
            HStack {
                Text(spendingLabel)
                Spacer(minLength: NativeDesign.Space.small)
                if !hidden, usableBar, let shownSpent, let shownTotal, let pace = NativeBudgetBar.paceText(spent: shownSpent, total: shownTotal, month: month) { Text(pace) } else { Text(dayLabel) }
            }
            .font(.footnote).monospacedDigit().foregroundStyle(NativeDesign.secondary)
        }
        .frame(maxWidth: .infinity, alignment: .leading)
        .padding(.horizontal, NativeDesign.Layout.compactCardInset).padding(.vertical, NativeDesign.Layout.cardInsetVertical)
        .loCardSurface()
        .accessibilityElement(children: .contain)
        .accessibilityIdentifier("budget-hero")
    }
    private var amount: some View {
        Group {
            if hidden { Text("•••• €") }
            else if let remaining = shownRemaining { Text(remaining.euro).modifier(NativeNumericFeedback(value: remaining)) }
            else { Text("Da aggiornare") }
        }
        .font(NativeDesign.budgetValue(size: amountSize)).monospacedDigit()
        .minimumScaleFactor(0.7).lineLimit(1)
        .accessibilityIdentifier("finance-budget-value")
    }
    @ViewBuilder private var daily: some View {
        if !hidden, let remaining = shownRemaining, days > 0 {
            let daily = connected ? remaining / Double(days) : overview.daily
            Text(daily.euro + " al giorno").font(.subheadline.weight(.semibold)).monospacedDigit()
        }
    }
}

/// "Dove va lo stipendio": treemap by group, tap for detail and other items of the same group.
struct NativeSalaryMapCard: View {
    let summary: Record
    let categories: [Record]
    var plans: [Record] = []
    let hidden: Bool
    @State private var openGroup: Int?
    @ScaledMetric(relativeTo: .body) private var mapHeight: CGFloat = 200
    /// IPA-102 (SALARY-MODE-2026-12-07): «Per area» / «Per natura», remembered like on the site.
    @AppStorage("lifeos-sc-mode") private var mode = NativeSalaryMap.Mode.area.rawValue

    private var items: [NativeSalaryItem] {
        NativeSalaryMap.regroup(NativeSalaryMap.items(summary: summary, categories: categories, plans: plans), mode: NativeSalaryMap.Mode(rawValue: mode) ?? .area)
    }
    var body: some View {
        let items = items
        let salary = NativeSalaryMap.salary(summary: summary, items: items)
        let groups = NativeSalaryMap.groups(items)
        VStack(alignment: .leading, spacing: NativeDesign.Space.medium) {
            HStack(alignment: .firstTextBaseline) {
                Text("Dove va lo stipendio").font(LOReadingStyle.section.bold()).accessibilityAddTraits(.isHeader)
                Spacer(minLength: NativeDesign.Space.small)
                Text(hidden ? "••••" : salary.euro).font(.subheadline).monospacedDigit().foregroundStyle(NativeDesign.secondary)
            }
            LOSegmented(options: [("Per area", NativeSalaryMap.Mode.area.rawValue), ("Per natura", NativeSalaryMap.Mode.natura.rawValue)],
                        selection: Binding(get: { mode == NativeSalaryMap.Mode.natura.rawValue ? "Per natura" : "Per area" },
                                           set: { mode = $0 == "Per natura" ? NativeSalaryMap.Mode.natura.rawValue : NativeSalaryMap.Mode.area.rawValue }),
                        identifierPrefix: "salary-mode-")
            if items.isEmpty {
                Text("Nessun dato del mese").font(.subheadline).foregroundStyle(NativeDesign.secondary)
            } else {
                VStack(alignment: .leading, spacing: NativeDesign.Space.medium) {
                    // SALARY-MAP-COLORS-2026-11-23: one coloured tile per group; a tap opens the group's own map.
                    NativeSalaryTreemap(entries: groups.map { group in
                        NativeSalaryTreemap.Entry(id: "group-" + String(group.group), title: NativeSalaryMap.groupTitles[group.group], value: group.total, group: group.group)
                    }, salary: salary, hidden: hidden, height: mapHeight) { entry in openGroup = entry.group }
                    let loose = NativeSalaryMap.unassigned(summary: summary, plans: plans)
                    if loose > 0.5, !hidden {
                        Text("Non attribuito a un piano " + loose.euro).font(.footnote).foregroundStyle(NativeDesign.secondary)
                            .accessibilityIdentifier("finance-salary-unassigned")
                    }
                    Text("Tocca un gruppo per vedere le sue voci.").font(.footnote).foregroundStyle(NativeDesign.secondary)
                }
                .padding(.horizontal, NativeDesign.Layout.compactCardInset).padding(.vertical, NativeDesign.Layout.cardInsetVertical)
                .loCardSurface()
            }
        }
        .accessibilityIdentifier("finance-salary-map")
        .sheet(item: Binding(get: { openGroup.map(NativeSalaryGroupID.init) }, set: { openGroup = $0?.group })) { id in
            NativeSalaryGroupSheet(group: id.group, items: items.filter { $0.group == id.group }, salary: salary, hidden: hidden)
        }
    }
}
struct NativeSalaryGroupID: Identifiable { let group: Int; var id: Int { group } }

/// Treemap with readable labels: values below a minimum share are drawn larger so every tile shows
/// its name (SITE-PARITY-2026-11-22); the real percentage is always the one written.
struct NativeSalaryTreemap: View {
    struct Entry: Identifiable, Equatable { let id: String; let title: String; let value: Double; let group: Int }
    let entries: [Entry]
    let salary: Double
    let hidden: Bool
    let height: CGFloat
    var selected: String? = nil
    let open: (Entry) -> Void
    var body: some View {
        GeometryReader { proxy in
            let rects = NativeSalaryMap.squarify(NativeSalaryMap.floored(entries.map(\.value), minShare: 0.08), in: CGRect(origin: .zero, size: proxy.size))
            ZStack(alignment: .topLeading) {
                ForEach(Array(entries.enumerated()), id: \.element.id) { index, entry in
                    tile(entry, rect: rects[index])
                }
            }
        }
        .frame(height: height)
    }
    private func tile(_ entry: Entry, rect: CGRect) -> some View {
        let big = rect.height > 52 && rect.width > 70
        let on = selected == entry.id
        let shape = RoundedRectangle(cornerRadius: NativeDesign.badgeRadius, style: .continuous)
        return Button { open(entry) } label: {
            VStack(alignment: .leading, spacing: NativeDesign.Space.xxs) {
                Text(entry.title).font(.footnote.weight(.semibold)).lineLimit(2).minimumScaleFactor(0.75)
                if !hidden {
                    Text(NativeSalaryMap.percent(entry.value, of: salary)).font(.caption2.weight(.semibold)).monospacedDigit()
                    if big { Text(entry.value.euro).font(.caption2).monospacedDigit() }
                }
            }
            .foregroundStyle(NativeDesign.salaryGroupText[entry.group])
            .padding(NativeDesign.Space.small)
            .frame(width: max(0, rect.width - 2), height: max(0, rect.height - 2), alignment: .topLeading)
            .background(NativeDesign.salaryGroups[entry.group], in: shape)
            .overlay { if on { shape.strokeBorder(Color.primary, lineWidth: NativeDesign.Layout.selectionLine) } }
            .contentShape(Rectangle())
        }
        .buttonStyle(NativePressStyle())
        .offset(x: rect.minX + 1, y: rect.minY + 1)
        .accessibilityLabel(entry.title + (hidden ? "" : ": " + entry.value.euro + ", " + NativeSalaryMap.percent(entry.value, of: salary) + " dello stipendio"))
        .accessibilityAddTraits(on ? .isSelected : [])
        .accessibilityIdentifier("finance-salary-tile-" + entry.title)
    }
}

/// The map of one group (site parity): its entries as tiles, the selected entry's composition and the full list.
struct NativeSalaryGroupSheet: View {
    let group: Int
    let items: [NativeSalaryItem]
    let salary: Double
    let hidden: Bool
    var heading: String? = nil
    @Environment(\.dismiss) private var dismiss
    @State private var selected: String?
    var body: some View {
        let sorted = items.sorted { $0.value > $1.value }
        let total = sorted.reduce(0) { $0 + $1.value }
        NavigationStack {
            ScrollView {
                VStack(alignment: .leading, spacing: NativeDesign.Space.large) {
                    HStack(alignment: .firstTextBaseline, spacing: NativeDesign.Space.small) {
                        Circle().fill(NativeDesign.salaryGroups[group]).frame(width: NativeDesign.Space.small, height: NativeDesign.Space.small)
                        Text(hidden ? "••••" : total.euro).font(.title.bold()).monospacedDigit()
                        Spacer(minLength: NativeDesign.Space.small)
                        if !hidden { Text(NativeSalaryMap.percent(total, of: salary) + " dello stipendio").font(.subheadline).foregroundStyle(NativeDesign.secondary) }
                    }
                    NativeSalaryTreemap(entries: sorted.map { .init(id: $0.id, title: $0.name, value: $0.value, group: group) },
                                        salary: salary, hidden: hidden, height: 220, selected: selected) { entry in
                        selected = selected == entry.id ? nil : entry.id
                    }
                    LOListCard {
                        ForEach(Array(sorted.enumerated()), id: \.element.id) { index, item in
                            row(item, isLast: index == sorted.count - 1)
                        }
                    }
                    .accessibilityIdentifier("finance-salary-detail")
                }
                .padding(.horizontal, NativeDesign.Layout.screenInset).padding(.vertical, NativeDesign.Space.large)
            }
            .background(NativeDesign.canvas)
            .navigationTitle(heading ?? NativeSalaryMap.groupTitles[group]).navigationBarTitleDisplayMode(.inline)
            .toolbar { ToolbarItem(placement: .confirmationAction) { Button("Fine") { dismiss() } } }
        }
        .presentationDetents([.medium, .large])
        .loSheet()
    }
    private func row(_ item: NativeSalaryItem, isLast: Bool) -> some View {
        let open = selected == item.id
        return Button { selected = open ? nil : item.id } label: {
            LOListRow(isLast: isLast) {
                VStack(alignment: .leading, spacing: NativeDesign.Space.xs) {
                    HStack {
                        Text(item.name).font(.subheadline.weight(open ? .semibold : .regular)).foregroundStyle(.primary)
                        Spacer(minLength: NativeDesign.Space.small)
                        Text(hidden ? "••••" : item.value.euro).font(.subheadline).monospacedDigit().foregroundStyle(.primary)
                    }
                    if open {
                        ForEach(Array(item.rows.enumerated()), id: \.offset) { _, line in
                            HStack {
                                Text(line.label)
                                Spacer()
                                Text(hidden ? "••••" : line.value.euro).monospacedDigit()
                            }.font(.footnote).foregroundStyle(NativeDesign.secondary)
                        }
                    }
                }
            }
            .contentShape(Rectangle())
        }
        .buttonStyle(NativePressStyle())
        .accessibilityAddTraits(open ? .isSelected : [])
    }
}
