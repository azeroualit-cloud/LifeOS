import SwiftUI

/// Build 93 Analisi data (BUILD93-PREVIEW-FINAL-2026-11-21). Everything comes from the
/// finance snapshot the server already sends: `yearly`, `forecastHistory`, `planning`,
/// `lifetime.salaryHistory` and the month's movements. Nothing is invented.
struct NativeMonthFlow: Equatable {
    let month: String
    let income: Double
    let spent: Double
    var saved: Double { income - spent }
}

enum NativeFinanceAnalysis93 {
    static func isExpense(_ row: Record) -> Bool {
        row.text("type") == "Spesa" && row.amount("amount") < 0
    }

    /// Complete months with data before `month` (the norm starts from the first month with
    /// records, July for the current data set).
    static func cashFlows(_ finance: Record, through month: String) -> [NativeMonthFlow] {
        finance.records("yearly").compactMap { row -> NativeMonthFlow? in
            let key = row.text("month")
            let income = row.amount("income") + row.amount("reconciledIncome")
            let spent = row.amount("spent")
            guard !key.isEmpty, key <= month, row.flag("hasRecords") || income > 0 || spent > 0 else { return nil }
            return NativeMonthFlow(month: key, income: income, spent: spent)
        }.sorted { $0.month < $1.month }
    }
    static func flows(_ finance: Record, before month: String) -> [NativeMonthFlow] {
        finance.records("yearly")
            .filter { $0.text("month") < month && ($0.flag("hasRecords") || $0.amount("spent") > 0 || $0.amount("income") > 0) }
            .sorted { $0.text("month") < $1.text("month") }
            .map { NativeMonthFlow(month: $0.text("month"), income: $0.amount("income"), spent: $0.amount("spent")) }
    }
    /// The usual monthly spending: mean of the complete months.
    static func norm(_ flows: [NativeMonthFlow]) -> Double? {
        guard !flows.isEmpty else { return nil }
        return flows.reduce(0) { $0 + $1.spent } / Double(flows.count)
    }
    /// Relative difference from the norm over the last `months` complete months.
    static func pace(_ flows: [NativeMonthFlow], months: Int) -> Double? {
        guard let norm = norm(flows), norm > 0, flows.count >= months, months > 0 else { return nil }
        let recent = flows.suffix(months).reduce(0) { $0 + $1.spent } / Double(months)
        return recent / norm - 1
    }
    static func percent(_ value: Double) -> String {
        let p = Int((value * 100).rounded())
        return (p > 0 ? "+" : p < 0 ? "−" : "") + String(abs(p)) + "%"
    }
    /// Average monthly surplus of the observed months (positive = the fund grows with the salary).
    static func surplus(_ finance: Record) -> Double? {
        let rows = finance.records("forecastHistory").filter { $0.flag("observed") }
        guard !rows.isEmpty else { return nil }
        return rows.reduce(0) { $0 + $1.amount("ordinaryNet") } / Double(rows.count)
    }
    static func fund(_ finance: Record) -> Double? {
        let planning = finance.record("planning")
        guard case .number(let value)? = planning["now"], value.isFinite else { return nil }
        return value
    }
    /// Months the fund lasts without salary at `monthly` € a month.
    static func runway(fund: Double, monthly: Double) -> Double? {
        guard monthly > 0, fund > 0 else { return nil }
        return fund / monthly
    }
    /// Months from `start` to `end` included ("2026-07" … "2026-11").
    static func months(from start: String, to end: String) -> [String] {
        guard start <= end else { return [end] }
        var result: [String] = [], month = start
        while month <= end && result.count < 60 {
            result.append(month)
            month = String(CivilDate.adding(1, to: month + "-01", component: .month).prefix(7))
        }
        return result
    }
    /// Typical spending on each day of the month (1–31) over several months: for each day,
    /// the total spent on that day divided by the months that have that day.
    static func typicalDaily(_ perMonth: [String: [Int: Double]]) -> [Int: Double] {
        var totals: [Int: Double] = [:], counts: [Int: Int] = [:]
        for (month, days) in perMonth {
            let length = CivilDate.calendar.range(of: .day, in: .month, for: CivilDate.date(month + "-01"))?.count ?? 31
            for day in 1...length { totals[day, default: 0] += days[day] ?? 0; counts[day, default: 0] += 1 }
        }
        return totals.reduce(into: [:]) { result, entry in result[entry.key] = entry.value / Double(max(1, counts[entry.key] ?? 1)) }
    }
    /// Spending per day of the selected month from its movements (outflows only).
    static func daily(_ transactions: [Record], month: String) -> [Int: Double] {
        var result: [Int: Double] = [:]
        for row in transactions where row.text("date").hasPrefix(month) && isExpense(row) {
            if let day = Int(row.text("date").dropFirst(8).prefix(2)) { result[day, default: 0] += -row.amount("amount") }
        }
        return result
    }
    /// Short Italian month label ("lug").
    static func shortMonth(_ month: String) -> String {
        let names = ["gen", "feb", "mar", "apr", "mag", "giu", "lug", "ago", "set", "ott", "nov", "dic"]
        guard let index = Int(month.suffix(2)), (1...12).contains(index) else { return month }
        return names[index - 1]
    }
}

/// Tappable vertical bars (one or two series) used by Entrate e uscite and Stipendi.
struct LOBarPicker: View {
    struct Bar: Identifiable { let id: String; let label: String; let values: [Double]; let accessibility: String }
    let bars: [Bar]
    let colors: [Color]
    @Binding var selected: String?
    var identifierPrefix: String
    @ScaledMetric(relativeTo: .body) private var height: CGFloat = 144

    var body: some View {
        let top = max(bars.flatMap(\.values).max() ?? 1, 0.01)
        HStack(alignment: .bottom, spacing: NativeDesign.Space.small) {
            ForEach(bars) { bar in
                let on = selected == bar.id || (selected == nil && bar.id == bars.last?.id)
                Button { selected = bar.id } label: {
                    VStack(spacing: NativeDesign.Space.xs) {
                        HStack(alignment: .bottom, spacing: NativeDesign.Space.xxs) {
                            ForEach(Array(bar.values.enumerated()), id: \.offset) { index, value in
                                RoundedRectangle(cornerRadius: NativeDesign.Space.xs, style: .continuous)
                                    .fill(colors[min(index, colors.count - 1)].opacity(on ? 1 : 0.55))
                                    .frame(height: max(NativeDesign.Space.xxs, height * CGFloat(max(0, value) / top)))
                            }
                        }
                        .frame(height: height, alignment: .bottom)
                        Text(bar.label).font(.caption2).foregroundStyle(on ? Color.primary : NativeDesign.secondary).lineLimit(1)
                    }
                    .frame(maxWidth: .infinity)
                    .contentShape(Rectangle())
                }
                .buttonStyle(NativePressStyle())
                .accessibilityLabel(bar.accessibility)
                .accessibilityAddTraits(on ? .isSelected : [])
                .accessibilityIdentifier(identifierPrefix + bar.id)
            }
        }
    }
}

/// Section card with a title and a short right label (preview "Ritmo · da luglio").
struct LOAnalysisCard<Content: View>: View {
    let title: String
    var trailing = ""
    var identifier: String
    /// REVIEW-95C: a header control on the right (the text of `trailing` then goes under the title).
    var accessory: AnyView? = nil
    @ViewBuilder var content: Content
    var body: some View {
        VStack(alignment: .leading, spacing: NativeDesign.Space.medium) {
            if let accessory {
                HStack(alignment: .center, spacing: NativeDesign.Space.small) {
                    VStack(alignment: .leading, spacing: NativeDesign.Space.xxs) {
                        Text(title).font(.headline).foregroundStyle(NativeDesign.financeTitle).accessibilityAddTraits(.isHeader)
                        if !trailing.isEmpty { Text(trailing).font(.footnote).foregroundStyle(NativeDesign.secondary) }
                    }
                    Spacer(minLength: NativeDesign.Space.small)
                    accessory
                }
            } else {
                HStack(alignment: .firstTextBaseline) {
                    Text(title).font(.headline).foregroundStyle(NativeDesign.financeTitle).accessibilityAddTraits(.isHeader)
                    Spacer(minLength: NativeDesign.Space.small)
                    if !trailing.isEmpty { Text(trailing).font(.footnote).foregroundStyle(NativeDesign.secondary) }
                }
            }
            content
        }
        .frame(maxWidth: .infinity, alignment: .leading)
        .padding(.horizontal, NativeDesign.Layout.compactCardInset).padding(.vertical, NativeDesign.Layout.cardInsetVertical)
        .loCardSurface()
        .accessibilityElement(children: .contain)
        .accessibilityIdentifier(identifier)
    }
}

/// Ritmo: the usual monthly spending and the last month / last three months against it.
struct NativeRhythmCard: View {
    let flows: [NativeMonthFlow]
    let hidden: Bool
    /// ANALYSIS-START-PICKER-2026-11-24: the first month of the norm, chosen freely (also the fund and Giorno per giorno).
    var start: Binding<String>? = nil
    var body: some View {
        LOAnalysisCard(title: "Ritmo", trailing: "", identifier: "finance-rhythm") {
            if let norm = NativeFinanceAnalysis93.norm(flows) {
                HStack(alignment: .firstTextBaseline, spacing: NativeDesign.Space.small) {
                    Text(hidden ? "•••• €" : norm.euro).font(.title.bold()).monospacedDigit()
                    Text("la tua norma al mese").font(.subheadline).foregroundStyle(NativeDesign.secondary)
                }
                paceRow("1 mese", NativeFinanceAnalysis93.pace(flows, months: 1))
                paceRow("3 mesi", NativeFinanceAnalysis93.pace(flows, months: 3))
            } else {
                Text("Nessun mese completo").font(.subheadline).foregroundStyle(NativeDesign.secondary)
            }
            if let start {
                Divider()
                NativeMonthPicker(title: "Calcolata da", selection: Binding(get: { start.wrappedValue }, set: { value in
                    start.wrappedValue = min(value, CivilDate.month()) // never a month still to come
                }), pastOnly: true)
                .font(.subheadline).foregroundStyle(NativeDesign.secondary)
                .accessibilityIdentifier("finance-analysis-start")
            }
        }
    }
    private func monthName(_ month: String) -> String {
        ["gennaio", "febbraio", "marzo", "aprile", "maggio", "giugno", "luglio", "agosto", "settembre", "ottobre", "novembre", "dicembre"][max(0, min(11, (Int(month.suffix(2)) ?? 1) - 1))]
    }
    @ViewBuilder private func paceRow(_ title: String, _ value: Double?) -> some View {
        if let value {
            HStack(spacing: NativeDesign.Space.medium) {
                Text(title).font(.subheadline).foregroundStyle(NativeDesign.secondary).frame(maxWidth: .infinity, alignment: .leading)
                GeometryReader { proxy in
                    let half = proxy.size.width / 2
                    let width = min(half, half * CGFloat(min(1, abs(value) / 0.3)))
                    ZStack(alignment: .leading) {
                        Capsule().fill(NativeDesign.barTrack)
                        Capsule().fill(value > 0 ? NativeDesign.overGoal : NativeDesign.financialGreen)
                            .frame(width: max(NativeDesign.Space.xs, width))
                            .offset(x: value > 0 ? half : half - width)
                        Rectangle().fill(NativeDesign.secondary).frame(width: 1).offset(x: half)
                    }
                }
                .frame(width: NativeDesign.Layout.categoryWidth, height: NativeDesign.Space.small)
                Text(NativeFinanceAnalysis93.percent(value)).font(.subheadline.weight(.semibold)).monospacedDigit()
                    .frame(minWidth: NativeDesign.Layout.touchTarget, alignment: .trailing)
            }
            .accessibilityElement(children: .ignore)
            .accessibilityLabel(title + ", " + NativeFinanceAnalysis93.percent(value) + " rispetto alla norma")
        }
    }
}

/// Quanto dura il fondo: with salary (average surplus) and without (months at a chosen spending).
struct NativeFundRunwayCard: View {
    let fund: Double?
    let surplus: Double?
    let norm: Double?
    let hidden: Bool
    @AppStorage("native-fund-monthly-93") private var monthly: Double = 0
    private var spending: Double { monthly > 0 ? monthly : max(50, ((norm ?? 1000) / 50).rounded() * 50) }

    var body: some View {
        LOAnalysisCard(title: "Quanto dura il fondo", trailing: fund.map { "fondo " + (hidden ? "••••" : $0.euro) } ?? "", identifier: "finance-fund") {
            if let fund {
                HStack(alignment: .top, spacing: NativeDesign.Space.medium) {
                    tile("Con stipendio", value: (surplus ?? 0) >= 0 ? "Stabile" : "In calo",
                         detail: surplus.map { (hidden ? "••••" : abs($0).euro) + ($0 >= 0 ? " di eccedenza al mese" : " in meno al mese") } ?? "")
                    tile("Senza stipendio", value: NativeFinanceAnalysis93.runway(fund: fund, monthly: spending).map { $0.formatted(.number.precision(.fractionLength(1))) + " mesi" } ?? "—",
                         detail: "a " + spending.formatted(.number.precision(.fractionLength(0))) + " € al mese")
                }
                LOStepperRow(title: "Spesa al mese senza stipendio",
                             value: spending.formatted(.number.precision(.fractionLength(0))) + " €",
                             decrement: spending > 50 ? { monthly = max(50, spending - 50) } : nil,
                             increment: spending < 5000 ? { monthly = min(5000, spending + 50) } : nil,
                             identifier: "finance-fund-monthly")
            } else {
                Text("Fondo non disponibile").font(.subheadline).foregroundStyle(NativeDesign.secondary)
            }
        }
    }
    private func tile(_ title: String, value: String, detail: String) -> some View {
        VStack(alignment: .leading, spacing: NativeDesign.Space.xs) {
            Text(title).font(.footnote).foregroundStyle(NativeDesign.secondary)
            Text(value).font(.headline.bold()).monospacedDigit()
            if !detail.isEmpty { Text(detail).font(.footnote).foregroundStyle(NativeDesign.secondary).fixedSize(horizontal: false, vertical: true) }
        }
        .frame(maxWidth: .infinity, alignment: .leading)
        .padding(NativeDesign.Space.medium)
        .loTileSurface()
        .accessibilityElement(children: .combine)
    }
}

/// Spese per categoria: bars per category as monthly average, tap for the total of the period.
struct NativeCategoryBars93: View {
    let rows: [Record]
    let months: Int
    let hidden: Bool
    @State private var selected: String?
    var body: some View {
        let divisor = Double(max(months,1))
        let mean:(Record)->Double = {row in row["averageAmount"] != nil ? row.amount("averageAmount") : row.amount("amount")/divisor}
        let sorted=rows.filter{mean($0)>0}.sorted{mean($0)>mean($1)}
        // CATEGORY-MONTHLY-100: the bars show the monthly average over the chosen months; the total goes to the detail line.
        let top=max(sorted.first.map(mean) ?? 1,0.01)
        let current=sorted.first{$0.text("id",fallback:$0.text("name"))==selected} ?? sorted.first
        VStack(alignment: .leading, spacing: NativeDesign.Space.small) {
            ForEach(Array(sorted.prefix(8).enumerated()), id: \.offset) { index, row in
                let name=row.text("name"),id=row.text("id",fallback:name),value=mean(row),on=current?.text("id",fallback:current?.text("name") ?? "")==id
                Button { selected = id } label: {
                    HStack(spacing: NativeDesign.Space.small) {
                        HStack(spacing: NativeDesign.Space.xs) {
                            Circle().fill(NativeDesign.financeBudget[min(index, 3)]).frame(width: NativeDesign.Space.small, height: NativeDesign.Space.small)
                            Text(name).font(.subheadline).lineLimit(1)
                        }
                        .frame(width: NativeDesign.Layout.categoryWidth * 1.2, alignment: .leading)
                        LOProgressBar(value: value, total: top, color: NativeDesign.financeBudget[min(index, 3)].opacity(on ? 1 : 0.6))
                        Text(hidden ? "••••" : value.euro).font(.subheadline.weight(on ? .semibold : .regular)).monospacedDigit()
                    }
                    .frame(minHeight: NativeDesign.Layout.touchTarget)
                    .contentShape(Rectangle())
                }
                .buttonStyle(NativePressStyle())
                .accessibilityLabel(name + (hidden ? "" : ", " + value.euro))
                .accessibilityAddTraits(on ? .isSelected : [])
                .accessibilityIdentifier("finance-category-" + name)
            }
            if let current, months > 0 {
                let observed=current.integer("observations") > 0 ? current.integer("observations") : months
                HStack {
                    Text(current.text("name") + " · totale " + (observed == 1 ? "del mese osservato" : "su " + String(observed) + " mesi osservati")).font(.subheadline).foregroundStyle(NativeDesign.secondary)
                    Spacer()
                    Text(hidden ? "••••" : current.amount("amount").euro).font(.subheadline.weight(.semibold)).monospacedDigit()
                }
                .accessibilityElement(children: .combine)
                .accessibilityIdentifier("finance-category-average")
            }
        }
    }
}

/// Giorno per giorno (FINANCE-ANALYSIS-RANGE-2026-11-23): the days 1–31 with what is usually
/// spent on that day over all the chosen months, not a single month.
struct NativeDailySpendCard: View {
    let typical: [Int: Double]
    let monthCount: Int
    let loading: Bool
    let hidden: Bool
    @State private var selected: Int?
    private let columns = Array(repeating: GridItem(.flexible(), spacing: NativeDesign.Space.xs), count: 7)
    var body: some View {
        let top = max(typical.values.max() ?? 1, 0.01)
        let day = selected ?? (Int(CivilDate.day().suffix(2)) ?? 1)
        let typicalMonth = typical.values.reduce(0, +)
        LOAnalysisCard(title: "Giorno per giorno", trailing: monthCount > 0 ? (monthCount == 1 ? "1 mese" : String(monthCount) + " mesi") : "", identifier: "finance-daily") {
            if loading && typical.isEmpty {
                NativeLoadingGrid(label: "Caricamento spese giornaliere", columns: 7, count: 31)
            } else {
                LazyVGrid(columns: columns, spacing: NativeDesign.Space.xs) {
                    ForEach(1...31, id: \.self) { number in
                        let value = typical[number] ?? 0
                        Button { selected = number } label: {
                            Text(String(number)).font(.footnote.weight(number == day ? .bold : .regular)).monospacedDigit()
                                .frame(maxWidth: .infinity, minHeight: NativeDesign.Layout.touchTarget)
                                .background(RoundedRectangle(cornerRadius: NativeDesign.Space.small, style: .continuous)
                                    .fill(value > 0 ? NativeDesign.financeBudget[0].opacity(0.18 + 0.62 * value / top) : NativeDesign.barTrack.opacity(0.5)))
                                .overlay(RoundedRectangle(cornerRadius: NativeDesign.Space.small, style: .continuous)
                                    .strokeBorder(number == day ? Color.primary : .clear, lineWidth: NativeDesign.Layout.selectionLine))
                        }
                        .buttonStyle(NativePressStyle())
                        .accessibilityLabel("Giorno " + String(number) + (hidden ? "" : ", di solito " + value.euro))
                        .accessibilityAddTraits(number == day ? .isSelected : [])
                    }
                }
                HStack {
                    Text("Il " + String(day) + " del mese").font(.subheadline)
                    Spacer()
                    Text(hidden ? "••••" : (typical[day] ?? 0).euro).font(.subheadline.weight(.semibold))
                        .modifier(NativeNumericFeedback(value: hidden ? 0 : (typical[day] ?? 0), enabled: !hidden))
                }
                .accessibilityElement(children: .combine)
                .accessibilityIdentifier("finance-daily-selected")
                if !hidden, monthCount > 0 {
                    Text("di solito, sulla media dei mesi scelti · in un mese tipo " + typicalMonth.euro).font(.footnote).foregroundStyle(NativeDesign.secondary)
                }
            }
        }
    }
}

/// Categories compared in «Spese per categoria» (REVIEW-95): empty means all of them.
enum NativeCategoryChoice {
    static func decode(_ text: String) -> Set<String> { Set(text.split(separator: "\u{1F}").map(String.init).filter { !$0.isEmpty }) }
    static func encode(_ set: Set<String>) -> String { set.sorted().joined(separator: "\u{1F}") }
    static func toggle(_ name: String, in set: Set<String>) -> Set<String> {
        var next = set
        if next.contains(name) { next.remove(name) } else { next.insert(name) }
        return next
    }
    static func filter(_ rows: [Record], chosen: Set<String>) -> [Record] {
        chosen.isEmpty ? rows : rows.filter { chosen.contains($0.text("name")) }
    }
    /// Short label for the header control: «Tutte», the one category, or «3 categorie».
    static func shortLabel(_ chosen: Set<String>) -> String { chosen.isEmpty ? "Tutte" : label(chosen) }
    static func label(_ chosen: Set<String>) -> String {
        switch chosen.count {
        case 0: return "Tutte le categorie"
        case 1: return chosen.first ?? ""
        default: return String(chosen.count) + " categorie"
        }
    }
}
