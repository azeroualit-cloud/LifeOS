import SwiftUI

// STATS-100 (Nas, 5/12): la nuova Statistiche, come sul sito. Stile «Grafite»: fondo nero, bordi a filo, numeri pieni, un solo accento.
// Tessere per tipo di evento → dettaglio con una scheda per campo → «Metti a confronto». I tipi privati e i nomi restano dietro Face ID.

struct NativeLifeStatsScreen: View {
    @Environment(\.dismiss) private var dismiss
    @EnvironmentObject private var store: NativeStore
    @AppStorage("lifeos-stats-preset") private var preset = "3m"
    @AppStorage("lifeos-stats-from") private var customFrom = ""
    @AppStorage("lifeos-stats-to") private var customTo = ""
    @AppStorage("lifeos-stats-agg") private var aggStore = ""
    @AppStorage("native-hide-money") private var hideMoney = false
    @State private var doc = NativeEventTypesDoc([:])
    @State private var entries: [Record] = []
    @EnvironmentObject private var health110: NativeHealthStore
    @State private var covered110: Set<String> = []
    @State private var weights110: [String: Double] = [:]
    @State private var data = NativeStats100.DayData()
    @StateObject private var canonicalNutrition = NativeNutritionPeriodReader()
    @ObservedObject private var nutrition = NativeNutritionUIFixture.current
    private var nutritionRequest: NativeNutritionPeriodReader.Request {
        .init(store: store, start: CivilDate.date(period.from), end: CivilDate.date(period.to), entries: nutrition.entries)
    }
    private var currentNutritionData: NativeStats100.DayData {
        let request = nutritionRequest
        return NativeStats100.withNutrition(data, canonical: canonicalNutrition.snapshot(for: request), useCanonical: request.enabled, period: period)
    }
    @State private var loading = false
    @State private var unlocked = false
    @State private var selected: String?
    @State private var who = ""
    @State private var metricChoice: [String: String] = [:]
    @State private var groupChoice: [String: String] = [:]

    private var today: String { CivilDate.day() }
    private var period: NativeStats100.Period {
        NativeStats100.period(preset: preset, from: customFrom, to: customTo, today: today, firstDay: entries.map { $0.text("day") }.filter { !$0.isEmpty }.min())
    }
    private var allTypes: [NativeEventType] { NativeStats100.types(doc: doc, entries: entries) }
    private var visibleTypes: [NativeEventType] {
        allTypes.filter { t in (!t.archived || entries.contains { NativeStats100.typeID($0) == t.id }) && (unlocked || !t.isPrivate) }
    }
    private var hiddenCount: Int { allTypes.filter { $0.isPrivate }.count }

    static let stepsID = "__steps", trainID = "__train"
    private var steps: NativeStats100.StepStats? { NativeStats100.stepStats(period: period, data: data, today: today) }
    private var training: NativeStats100.TrainStats? { NativeStats100.trainStats(period: period, data: data, today: today) }

    // MARK: Colori (Grafite)
    private let line = Color.primary.opacity(0.14)
    private var accent: Color { NativeDesign.accent }

    var body: some View {
        let request = nutritionRequest
        VStack(spacing: NativeDesign.Space.none) {
            header
            ScrollView {
                VStack(alignment: .leading, spacing: NativeDesign.Space.medium) {
                    periodBar
                    if selected == Self.stepsID { stepsDetail() }
                    else if selected == Self.trainID { trainDetail() }
                    else if let type = visibleTypes.first(where: { $0.id == selected }) { detail(type) } else {
                        // WRAPPED-109: la settimana e l'anno a storie.
                        ViewThatFits(in: .horizontal) {
                            HStack(spacing: NativeDesign.Space.small) { NativeWrappedBanner(kind: .week); NativeWrappedBanner(kind: .year) }
                            VStack(spacing: NativeDesign.Space.small) { NativeWrappedBanner(kind: .week); NativeWrappedBanner(kind: .year) }
                        }
                        overview()
                    }
                    Text("Le statistiche mettono vicini dati degli stessi giorni: mostrano cosa va insieme, non il perché.")
                        .font(.footnote).foregroundStyle(NativeDesign.secondary)
                }
                .padding(.horizontal, NativeDesign.Layout.screenInset).padding(.vertical, NativeDesign.Space.medium)
            }
        }
        .background(Color(uiColor: .systemBackground))
        .task(id: period.from + period.to + (store.isDemo ? "|demo" : "|real") + (store.server?.absoluteString ?? "")) { await load() }
        .task(id: request) { await canonicalNutrition.load(request, store: store) }
        .accessibilityIdentifier("stats-screen")
    }

    private var header: some View {
        HStack(spacing: NativeDesign.Space.small) {
            NativeToolbarButton(symbol: "chevron.left", label: "Indietro") { if selected != nil { selected = nil; who = "" } else { dismiss() } }.accessibilityIdentifier("stats-back")
            Text(selected == Self.stepsID ? "Passi" : selected == Self.trainID ? "Allenamenti" : visibleTypes.first(where: { $0.id == selected })?.name ?? "Statistiche").font(.title.bold()).lineLimit(1).accessibilityAddTraits(.isHeader)
            Spacer(minLength: NativeDesign.Space.small)
            if loading { ProgressView() }
        }
        .padding(.horizontal, NativeDesign.Layout.screenInset).padding(.vertical, NativeDesign.Space.small)
    }

    private var periodBar: some View {
        VStack(alignment: .leading, spacing: NativeDesign.Space.small) {
            ScrollView(.horizontal, showsIndicators: false) {
                HStack(spacing: NativeDesign.Space.small) {
                    ForEach(NativeStats100.presets, id: \.id) { item in
                        Button {
                            if item.id == "custom", customFrom.isEmpty { customFrom = period.from; customTo = period.to }
                            preset = item.id
                        } label: {
                            Text(item.title).font(.footnote.weight(.semibold)).padding(.horizontal, NativeDesign.Space.medium)
                                .frame(minHeight: NativeDesign.Layout.compactControl)
                                .foregroundStyle(preset == item.id ? Color(uiColor: .systemBackground) : Color.primary)
                                .loPeriodSelection(preset == item.id)
                                .overlay(Capsule().strokeBorder(line, lineWidth: NativeDesign.Space.hairline))
                        }
                        .buttonStyle(NativePressStyle()).accessibilityAddTraits(preset == item.id ? .isSelected : [])
                        .accessibilityIdentifier("stats-range-" + item.id)
                    }
                }
            }
            if preset == "custom" {
                HStack(spacing: NativeDesign.Space.medium) {
                    DatePicker("Dal", selection: Binding(get: { CivilDate.date(period.from) }, set: { customFrom = CivilDate.day($0); if customTo < customFrom { customTo = customFrom } }),
                               in: ...Date(), displayedComponents: .date).accessibilityIdentifier("stats-from")
                    DatePicker("Al", selection: Binding(get: { CivilDate.date(period.to) }, set: { customTo = CivilDate.day($0); if customTo < customFrom { customFrom = customTo } }),
                               in: ...Date(), displayedComponents: .date).accessibilityIdentifier("stats-to")
                }.font(.footnote)
            }
            Text(NativeStats100.shortDate(period.from) + " – " + NativeStats100.shortDate(period.to) + " · " + NativeLifeStats.count(period.count, "giorno", "giorni"))
                .font(.footnote).foregroundStyle(NativeDesign.secondary)
        }
    }

    // MARK: Cards

    private func card<Content: View>(_ title: String, kind: String = "", info: String = "", id: String, @ViewBuilder content: () -> Content) -> some View {
        VStack(alignment: .leading, spacing: NativeDesign.Space.medium) {
            HStack(alignment: .firstTextBaseline, spacing: NativeDesign.Space.small) {
                Text(title).font(.headline).accessibilityAddTraits(.isHeader)
                if !kind.isEmpty { Text(kind).font(LOReadingStyle.detail).foregroundStyle(NativeDesign.secondary) }
                Spacer(minLength: NativeDesign.Space.none)
                if !info.isEmpty { InfoButton(text: info) }
            }
            content()
        }
        .padding(NativeDesign.Layout.cardInset)
        .frame(maxWidth: .infinity, alignment: .leading)
        .overlay(RoundedRectangle(cornerRadius: NativeDesign.cardRadius, style: .continuous).strokeBorder(line, lineWidth: NativeDesign.Space.hairline))
        .accessibilityIdentifier(id)
    }

    private struct InfoButton: View {
        let text: String
        @State private var open = false
        var body: some View {
            Button { open = true } label: { Image(systemName: "info.circle").font(.subheadline.weight(.light)).foregroundStyle(NativeDesign.secondary) }
                .frame(minWidth: NativeDesign.Layout.touchTarget, minHeight: NativeDesign.Layout.touchTarget).contentShape(Rectangle())
                .padding(.vertical, -NativeDesign.Space.medium).padding(.trailing, -NativeDesign.Space.small)
                .accessibilityLabel("Maggiori informazioni")
                .popover(isPresented: $open) { Text(text).font(.footnote).padding().frame(maxWidth: 280).presentationCompactAdaptation(.popover) }
        }
    }

    private func big(_ value: String, _ unit: String = "") -> some View {
        HStack(alignment: .firstTextBaseline, spacing: NativeDesign.Space.xs) {
            Text(value).font(LOReadingStyle.total.bold()).monospacedDigit()
            if !unit.isEmpty { Text(unit).font(.subheadline).foregroundStyle(NativeDesign.secondary) }
        }
    }

    private func columns(_ values: [Double], _ labels: [String], tint: Color? = nil, format: @escaping (Double) -> String) -> some View {
        let top = max(values.max() ?? 0, 0.0001), every = Int((Double(values.count) / 12).rounded(.up))
        return HStack(alignment: .bottom, spacing: NativeDesign.Space.xs) {
            ForEach(Array(values.enumerated()), id: \.offset) { index, v in
                VStack(spacing: NativeDesign.Space.xs) {
                    Text(values.count <= 12 && v > 0 ? format(v) : "").font(.caption2).foregroundStyle(NativeDesign.secondary).lineLimit(1).minimumScaleFactor(0.6)
                    Capsule().fill(v > 0 ? (tint ?? accent) : Color.clear).frame(height: v > 0 ? max(3, v / top * 64) : 0).frame(maxHeight: 64, alignment: .bottom)
                    Text(index % max(every, 1) == 0 ? labels[index] : "").font(.caption2).foregroundStyle(NativeDesign.secondary).lineLimit(1).minimumScaleFactor(0.6)
                }.frame(maxWidth: .infinity)
            }
        }
        .frame(height: 100, alignment: .bottom).accessibilityElement(children: .ignore).accessibilityLabel("Grafico a barre")
    }

    private func hbars(_ rows: [(label: String, value: Double, text: String, dim: Bool)], tint: Color? = nil) -> some View {
        let top = max(rows.map(\.value).max() ?? 0, 0.0001)
        return VStack(spacing: NativeDesign.Space.small) {
            ForEach(Array(rows.enumerated()), id: \.offset) { _, r in
                HStack(spacing: NativeDesign.Space.small) {
                    Text(r.label).font(.footnote).lineLimit(1).frame(width: 84, alignment: .leading)
                    GeometryReader { g in
                        ZStack(alignment: .leading) {
                            Capsule().fill(Color.primary.opacity(0.07))
                            Capsule().fill(r.dim ? (tint ?? accent).opacity(0.35) : (tint ?? accent)).frame(width: max(r.value > 0 ? 4 : 0, g.size.width * r.value / top))
                        }
                    }.frame(height: 8)
                    Text(r.text).font(.footnote.weight(.semibold)).monospacedDigit().frame(width: 62, alignment: .trailing)
                }.opacity(r.dim ? 0.65 : 1)
            }
        }
    }

    // MARK: Panoramica

    @ViewBuilder private func overview() -> some View {
        summary()
        if !loading {
            NativeCross110(days: period.days.filter { $0 <= today }, data: data, weights: weights110, covered: covered110, hidden: hideMoney)
        }
        let tiles = visibleTypes
        LazyVGrid(columns: [GridItem(.flexible(), spacing: NativeDesign.Space.medium), GridItem(.flexible(), spacing: NativeDesign.Space.medium)], spacing: NativeDesign.Space.medium) {
            ForEach(tiles) { t in tile(t) }
        }
        HStack(alignment: .top, spacing: NativeDesign.Space.medium) { healthTiles() }
        if !unlocked, hiddenCount > 0 {
            Button { unlock() } label: {
                Label("Mostra i tipi privati (Face ID)", systemImage: "lock").font(.subheadline.weight(.semibold)).frame(maxWidth: .infinity, minHeight: NativeDesign.Layout.touchTarget)
                    .overlay(RoundedRectangle(cornerRadius: NativeDesign.cardRadius, style: .continuous).strokeBorder(line, lineWidth: NativeDesign.Space.hairline))
            }.buttonStyle(NativePressStyle()).accessibilityIdentifier("stats-private-unlock")
        }
        dayCard()
    }

    private func tile(_ t: NativeEventType) -> some View {
        let list = NativeStats100.entries(entries, type: t.id, period: period)
        let before = NativeStats100.entries(entries, type: t.id, period: period.previous).count
        let firstDay = entries.map { $0.text("day") }.min() ?? today
        let delta = period.previous.from < firstDay ? "" : (list.count == before ? "come prima" : (list.count > before ? "+" : "−") + String(abs(list.count - before)) + " rispetto a prima")
        let b = NativeStats100.buckets(period)
        return Button { selected = t.id; who = "" } label: {
            VStack(alignment: .leading, spacing: NativeDesign.Space.small) {
                HStack(spacing: NativeDesign.Space.small) {
                    NativeEventTypeIcon(icon: t.icon, color: t.color)
                    Text(t.name).font(.subheadline.weight(.semibold)).lineLimit(1)
                }
                Text(String(list.count)).font(LOReadingStyle.total.bold()).monospacedDigit()
                Text(delta.isEmpty ? " " : delta).font(LOReadingStyle.detail).foregroundStyle(NativeDesign.secondary).lineLimit(1)
                spark(NativeStats100.eventSeries(list, b), color: NativeDesign.eventColor(t.color))
            }
            .padding(NativeDesign.Space.medium).frame(maxWidth: .infinity, alignment: .leading).contentShape(Rectangle())
            .overlay(RoundedRectangle(cornerRadius: NativeDesign.cardRadius, style: .continuous).strokeBorder(line, lineWidth: NativeDesign.Space.hairline))
        }
        .buttonStyle(NativePressStyle()).accessibilityIdentifier("stats-tile-" + t.id)
    }

    private func spark(_ values: [Double], color: Color) -> some View {
        let v = Array(values.suffix(12)), top = max(v.max() ?? 0, 0.0001)
        return HStack(alignment: .bottom, spacing: NativeDesign.Space.xxs) {
            ForEach(Array(v.enumerated()), id: \.offset) { _, x in Capsule().fill(color).frame(height: x > 0 ? max(4, x / top * 22) : 2) }
        }.frame(height: 22, alignment: .bottom).accessibilityHidden(true)
    }

    private func summary() -> some View {
        let lines = NativeStats100.insights(types: visibleTypes, entries: entries, period: period, data: data) + NativeStats100.healthInsights(period: period, data: data, today: today)
        return card("In breve", info: "Le differenze più nette tra tipi di giornata. Servono almeno 4 giorni per gruppo e una differenza di almeno il 30%.", id: "stats-summary") {
            if lines.isEmpty { Text(loading ? "Sto leggendo i dati…" : "Ancora pochi dati per vedere differenze.").font(.subheadline).foregroundStyle(NativeDesign.secondary) }
            ForEach(lines, id: \.self) { line in
                HStack(alignment: .firstTextBaseline, spacing: NativeDesign.Space.small) {
                    Circle().fill(accent).frame(width: 6, height: 6)
                    Text(line).font(.subheadline).fixedSize(horizontal: false, vertical: true)
                }
            }
        }
    }

    private func dayCard() -> some View {
        let days = period.days.filter { $0 <= today }
        let worked = days.filter { ["morning", "afternoon", "night"].contains(data.shifts[$0] ?? "") }.count
        let spend = days.isEmpty ? 0 : days.reduce(0) { $0 + (data.spend[$1] ?? 0) } / Double(days.count)
        let kcal = NativeStats100.averageCalories(days, data: currentNutritionData)
        return card("Dalla tua giornata", info: "Turni, spese, calorie, passi e allenamenti degli stessi giorni: servono per «Metti a confronto» dentro ogni tipo.", id: "stats-day") {
            HStack(alignment: .top) {
                dayFigure("Turni", String(worked))
                dayFigure("Spesa al giorno", hideMoney ? "••••" : spend.euro)
                dayFigure("Calorie", kcal.map { String(format: "%.0f", $0.rounded()) } ?? "—")
            }
            if canonicalNutrition.unavailable(nutritionRequest) {
                Text("Dati del diario non disponibili.").font(.footnote).foregroundStyle(NativeDesign.secondary)
            }
            if steps != nil || training != nil {
                HStack(alignment: .top) {
                    dayFigure("Passi al giorno", steps.map { NativeStats100.number($0.average, 0) } ?? "—")
                    dayFigure("Giorni allenati", training.map { String($0.days) } ?? "0")
                    dayFigure("Tempo allenato", training.map { NativeStats100.duration(minutes: $0.minutes) } ?? "—")
                }
            }
        }
    }
    private func dayFigure(_ title: String, _ value: String) -> some View {
        VStack(alignment: .leading, spacing: NativeDesign.Space.xxs) {
            Text(value).font(LOReadingStyle.section.weight(.bold)).monospacedDigit().minimumScaleFactor(0.7).lineLimit(1)
            Text(title).font(LOReadingStyle.detail).foregroundStyle(NativeDesign.secondary)
        }.frame(maxWidth: .infinity, alignment: .leading)
    }

    // MARK: Passi e allenamenti (da Salute)

    @ViewBuilder private func healthTiles() -> some View {
        let b = NativeStats100.buckets(period)
        if let s = steps {
            healthTile(Self.stepsID, "Passi", "figure.walk", NativeDesign.statsSteps, NativeStats100.number(s.average, 0), "al giorno",
                       NativeStats100.healthSeries(data.steps, period: period, buckets: b, today: today, average: true))
        }
        if let t = training {
            healthTile(Self.trainID, "Allenamenti", "figure.strengthtraining.traditional", NativeDesign.statsTraining, String(t.days), "giorni · " + NativeStats100.duration(minutes: t.minutes),
                       NativeStats100.trainDaySeries(period: period, data: data, buckets: b, today: today))
        }
    }

    private func healthTile(_ id: String, _ title: String, _ symbol: String, _ color: Color, _ value: String, _ unit: String, _ series: [Double]) -> some View {
        Button { selected = id; who = "" } label: {
            VStack(alignment: .leading, spacing: NativeDesign.Space.small) {
                HStack(spacing: NativeDesign.Space.small) {
                    Image(systemName: symbol).font(.subheadline.weight(.semibold)).foregroundStyle(color)
                    Text(title).font(.subheadline.weight(.semibold)).foregroundStyle(color).lineLimit(1)
                }
                big(value, unit)
                spark(series, color: color)
            }
            .padding(NativeDesign.Space.medium).frame(maxWidth: .infinity, alignment: .leading).contentShape(Rectangle())
            .overlay(RoundedRectangle(cornerRadius: NativeDesign.cardRadius, style: .continuous).strokeBorder(line, lineWidth: NativeDesign.Space.hairline))
        }
        .buttonStyle(NativePressStyle()).accessibilityIdentifier("stats-tile-" + id)
    }

    private func figureGrid(_ items: [(title: String, value: String, unit: String)]) -> some View {
        LazyVGrid(columns: [GridItem(.flexible(), spacing: NativeDesign.Space.medium), GridItem(.flexible(), spacing: NativeDesign.Space.medium)], spacing: NativeDesign.Space.medium) {
            ForEach(Array(items.enumerated()), id: \.offset) { _, item in
                VStack(alignment: .leading, spacing: NativeDesign.Space.xxs) {
                    Text(item.title).font(.caption2).foregroundStyle(NativeDesign.secondary).lineLimit(1)
                    HStack(alignment: .firstTextBaseline, spacing: NativeDesign.Space.xs) {
                        Text(item.value).font(.title.bold()).monospacedDigit().minimumScaleFactor(0.7).lineLimit(1)
                        if !item.unit.isEmpty { Text(item.unit).font(.footnote).foregroundStyle(NativeDesign.secondary) }
                    }
                }
                .padding(NativeDesign.Space.medium).frame(maxWidth: .infinity, alignment: .leading)
                .overlay(RoundedRectangle(cornerRadius: NativeDesign.cardRadius, style: .continuous).strokeBorder(line, lineWidth: NativeDesign.Space.hairline))
            }
        }
    }

    @ViewBuilder private func stepsDetail() -> some View {
        let b = NativeStats100.buckets(period), color = NativeDesign.statsSteps
        if let s = steps {
            figureGrid([("Media al giorno", NativeStats100.number(s.average, 0), ""), ("Giorni sopra 10.000", String(s.over10k), ""),
                        ("Giorno migliore", NativeStats100.number(s.best, 0), ""), ("Totale", s.total >= 100_000 ? NativeStats100.number(s.total / 1000, 0) : NativeStats100.number(s.total, 0), s.total >= 100_000 ? "mila" : "")])
            card("Media per " + (b.weekly ? "settimana" : "mese"), info: "Media dei passi dei giorni con dati, come il totale di Salute (iPhone e Watch non contati due volte).", id: "stats-steps-series") {
                columns(NativeStats100.healthSeries(data.steps, period: period, buckets: b, today: today, average: true), b.keys.map(b.label), tint: color, format: { NativeStats100.number($0, 0) })
            }
            let rows = NativeStats100.healthByShift(.steps, period: period, data: data, today: today)
            if rows.count >= 2 {
                card("Per turno", info: "Passi medi al giorno nei giorni di ogni turno. Le barre spente hanno meno di 4 giorni.", id: "stats-steps-shift") {
                    hbars(rows.map { ($0.label, $0.value, $0.text, $0.dim) }, tint: color)
                }
            }
        } else {
            Text("Pochi passi in questo periodo (servono almeno 3 giorni con dati di Salute).").font(.subheadline).foregroundStyle(NativeDesign.secondary)
        }
    }

    @ViewBuilder private func trainDetail() -> some View {
        let b = NativeStats100.buckets(period), color = NativeDesign.statsTraining
        if let t = training {
            figureGrid([("Giorni allenati", String(t.days), ""), ("A settimana", NativeStats100.number(t.perWeek), "giorni"),
                        ("Tempo totale", NativeStats100.duration(minutes: t.minutes), ""), ("Per allenamento", NativeStats100.number(t.perSession, 0), "min")])
            card("Minuti per " + (b.weekly ? "settimana" : "mese"), info: "Quanto tempo ti sei allenato, secondo gli allenamenti registrati in Salute.", id: "stats-train-series") {
                columns(NativeStats100.healthSeries(data.trainMin, period: period, buckets: b, today: today, average: false), b.keys.map(b.label), tint: color, format: { NativeStats100.number($0, 0) })
            }
            let rows = NativeStats100.healthByShift(.training, period: period, data: data, today: today)
            if rows.count >= 2 {
                card("Giorni con allenamento, per turno", info: "Su 100 giorni di ogni turno, in quanti ti sei allenato. Le barre spente hanno meno di 4 giorni.", id: "stats-train-shift") {
                    hbars(rows.map { ($0.label, $0.value, $0.text, $0.dim) }, tint: color)
                }
            }
        } else {
            Text("Nessun allenamento in questo periodo.").font(.subheadline).foregroundStyle(NativeDesign.secondary)
        }
    }

    // MARK: Dettaglio

    @ViewBuilder private func detail(_ t: NativeEventType) -> some View {
        let list = NativeStats100.entries(entries, type: t.id, period: period, who: who)
        let all = NativeStats100.entries(entries, type: t.id, period: period)
        let b = NativeStats100.buckets(period)
        let color = NativeDesign.eventColor(t.color)
        HStack(alignment: .firstTextBaseline) {
            Text(NativeLifeStats.count(list.count, "evento", "eventi")).font(.subheadline.weight(.semibold))
            if !who.isEmpty { Button("con " + who + "  ✕") { who = "" }.font(.footnote).accessibilityIdentifier("stats-who-clear") }
            Spacer()
        }
        if list.isEmpty {
            Text("Nessun evento in questo periodo.").font(.subheadline).foregroundStyle(NativeDesign.secondary)
        } else {
            card("Eventi", id: "stats-events") {
                columns(NativeStats100.eventSeries(list, b), b.keys.map(b.label), format: { NativeStats100.number($0, 0) })
            }
        }
        ForEach(t.fields.filter { $0.kind != "text" }) { f in fieldCard(t, f, list, b, color) }
        peopleCard(t, all)
        weekdayCard(list)
        compareCard(t, list)
        recentCard(t, list)
    }

    @ViewBuilder private func fieldCard(_ t: NativeEventType, _ f: NativeEventField, _ list: [Record], _ b: NativeStats100.Buckets, _ color: Color) -> some View {
        let id = "stats-field-" + f.id
        if NativeStats100.isNumeric(f) {
            let nums = NativeStats100.numbers(f, list), unit = f.kind == "duration" ? "min" : ""
            if nums.count >= 3 {
                let key = t.id + ":" + f.id
                let avg = aggFor(key, f) == "avg"
                card(f.name, kind: f.kind == "duration" ? "Durata" : "Numero", info: (avg ? "Media" : "Somma") + " per " + (b.weekly ? "settimana" : "mese") + ". Con Somma/Media scegli come leggere il campo.", id: id) {
                    Picker("Somma o media", selection: Binding(get: { avg ? "avg" : "sum" }, set: { setAgg(key, $0) })) { Text("Somma").tag("sum"); Text("Media").tag("avg") }
                        .pickerStyle(.segmented).accessibilityIdentifier(id + "-agg")
                    big(NativeStats100.number(avg ? NativeStats100.mean(nums) : NativeStats100.sum(nums)), unit)
                    Text(numericSummary(nums, avg: avg, unit: unit)).font(.footnote).foregroundStyle(NativeDesign.secondary)
                        .font(.footnote).foregroundStyle(NativeDesign.secondary)
                    columns(NativeStats100.series(f, list, b, average: avg), b.keys.map(b.label), format: { NativeStats100.number($0, $0 >= 100 ? 0 : 1) })
                }
            }
        } else if f.kind == "rating" {
            let nums = NativeStats100.numbers(f, list)
            if nums.count >= 3 {
                let avg = NativeStats100.mean(nums)
                card(f.name, kind: "Valutazione", info: "Media delle valutazioni nel periodo e quante per ogni voto.", id: id) {
                    big(NativeStats100.number(avg), "/5")
                    Text(String(repeating: "★", count: Int(avg.rounded())) + String(repeating: "☆", count: 5 - Int(avg.rounded())) + "  " + String(nums.count) + " valutazioni").font(.footnote).foregroundStyle(NativeDesign.secondary)
                    hbars([5, 4, 3, 2, 1].map { n in let c = nums.filter { $0 == Double(n) }.count; return (String(repeating: "★", count: n), Double(c), String(c), false) })
                }
            }
        } else if f.kind == "bool" {
            let vs = NativeStats100.bools(f, list)
            if vs.count >= 3 {
                let yes = vs.filter { $0 }.count, last = Array(list.filter { NativeStats100.value(f, $0) != nil }.prefix(12).reversed())
                card(f.name, kind: "Sì / No", id: id) {
                    big(String(Int((Double(yes) / Double(vs.count) * 100).rounded())) + "%", "sì")
                    Text(String(yes) + " sì · " + String(vs.count - yes) + " no. Ultimi " + String(last.count) + ":").font(.footnote).foregroundStyle(NativeDesign.secondary)
                    HStack(spacing: NativeDesign.Space.xs) {
                        ForEach(Array(last.enumerated()), id: \.offset) { _, e in
                            Circle().fill((NativeStats100.value(f, e)?.bool ?? false) ? accent : Color.primary.opacity(0.15)).frame(width: 10, height: 10)
                        }
                    }.accessibilityHidden(true)
                }
            }
        } else if f.kind == "choice" {
            let rows = NativeStats100.counts(f, list)
            if rows.reduce(0, { $0 + $1.count }) >= 3 {
                let top = rows.prefix(6), rest = rows.dropFirst(6).reduce(0) { $0 + $1.count }
                card(f.name, kind: "Scelta", info: "Quante volte hai scelto ogni opzione.", id: id) {
                    hbars(top.map { ($0.label, Double($0.count), String($0.count), false) } + (rest > 0 ? [("Altro", Double(rest), String(rest), false)] : []))
                }
            }
        } else if f.kind == "multi" {
            let rows = NativeStats100.counts(f, list)
            if !rows.isEmpty {
                card(f.name, kind: "Scelta multipla", info: "Quante volte compare ogni opzione.", id: id) {
                    LOFlowLayout {
                        ForEach(rows, id: \.label) { r in
                            HStack(spacing: NativeDesign.Space.xs) { Text(r.label); Text(String(r.count)).fontWeight(.bold) }.font(.footnote)
                                .padding(.horizontal, NativeDesign.Space.medium).frame(minHeight: NativeDesign.Layout.compactControl)
                                .overlay(Capsule().strokeBorder(line, lineWidth: NativeDesign.Space.hairline))
                        }
                    }
                }
            }
        }
    }

    private func numericSummary(_ nums: [Double], avg: Bool, unit: String) -> String {
        let suffix = unit.isEmpty ? "" : " " + unit
        let total = NativeStats100.number(NativeStats100.sum(nums)), mean = NativeStats100.number(NativeStats100.mean(nums))
        let low = NativeStats100.number(nums.min() ?? 0), high = NativeStats100.number(nums.max() ?? 0)
        return avg ? "media · tot " + total + suffix : "media " + mean + " · da " + low + " a " + high + suffix
    }

    private func peopleCard(_ t: NativeEventType, _ all: [Record]) -> some View {
        var count: [String: Int] = [:]
        for e in all { for name in NativeStats100.people(e) { count[name, default: 0] += 1 } }
        let ratingField = t.fields.first { $0.kind == "rating" }
        let rows = count.sorted { $0.value != $1.value ? $0.value > $1.value : $0.key < $1.key }
        return Group {
            if !rows.isEmpty {
                card("Persone", info: "Con chi hai fatto più eventi. Tocca un nome per vedere solo i suoi.", id: "stats-people") {
                    ForEach(rows.prefix(8), id: \.key) { name, n in
                        let votes = ratingField.map { f in NativeStats100.numbers(f, all.filter { NativeStats100.people($0).contains(name) }) } ?? []
                        Button { who = who == name ? "" : name } label: {
                            HStack {
                                Text(name).font(.subheadline)
                                Spacer()
                                if votes.count >= 2 { Text("★ " + NativeStats100.number(NativeStats100.mean(votes))).font(.footnote).foregroundStyle(NativeDesign.secondary) }
                                Text(String(n)).font(.subheadline.weight(.bold)).monospacedDigit()
                            }.frame(minHeight: NativeDesign.Layout.compactControl).contentShape(Rectangle())
                        }.buttonStyle(NativePressStyle())
                    }
                }
            }
        }
    }

    private func weekdayCard(_ list: [Record]) -> some View {
        var n = [Double](repeating: 0, count: 7)
        for e in list { n[NativeStats100.weekdayIndex(e.text("day"))] += 1 }
        return Group {
            if list.count >= 3 {
                card("Giorno della settimana", info: "Quanti eventi cadono in ogni giorno.", id: "stats-weekday") {
                    columns(n, NativeStats100.weekdayNames, format: { NativeStats100.number($0, 0) })
                }
            }
        }
    }

    private func compareCard(_ t: NativeEventType, _ list: [Record]) -> some View {
        let ms = NativeStats100.metrics(t)
        let m = ms.first { $0.id == metricChoice[t.id] } ?? ms.first { $0.kind != .count } ?? ms[0]
        let people = Set(list.flatMap { NativeStats100.people($0) })
        let personOK = !people.isEmpty && ![.spend, .kcal, .count].contains(m.kind)
        let groups = NativeStats100.groupings.filter { $0.id != "pers" || personOK }
        let g = groups.contains { $0.id == groupChoice[t.id] } ? groupChoice[t.id]! : "turno"
        let rows = NativeStats100.compare(metric: m, group: g, period: period, data: m.kind == .kcal ? currentNutritionData : data, list: list, hideMoney: hideMoney)
        return card("Metti a confronto", info: "Una metrica accanto a un raggruppamento: mostra cosa va insieme sugli stessi giorni, non il perché. Con meno di 3-4 giorni o eventi per gruppo il dato è debole.", id: "stats-compare") {
            HStack(spacing: NativeDesign.Space.small) {
                Picker("Metrica", selection: Binding(get: { m.id }, set: { metricChoice[t.id] = $0 })) { ForEach(ms) { Text($0.name).tag($0.id) } }
                    .pickerStyle(.menu).accessibilityIdentifier("stats-compare-metric")
                Text("per").font(.footnote).foregroundStyle(NativeDesign.secondary)
                Picker("Raggruppa per", selection: Binding(get: { g }, set: { groupChoice[t.id] = $0 })) { ForEach(groups, id: \.id) { Text($0.title).tag($0.id) } }
                    .pickerStyle(.menu).accessibilityIdentifier("stats-compare-group")
            }.tint(.primary)
            if rows.isEmpty {
                Text(m.kind == .kcal && canonicalNutrition.unavailable(nutritionRequest) ? "Dati del diario non disponibili." : "Nessun dato per questo confronto nel periodo.")
                    .font(.footnote).foregroundStyle(NativeDesign.secondary)
            }
            else {
                hbars(rows.map { ($0.label, $0.value, $0.text, $0.dim) })
                Text("Giorni o eventi per gruppo: " + rows.map { String($0.n) }.joined(separator: ", ") + ". Le barre spente hanno pochi dati.").font(LOReadingStyle.detail).foregroundStyle(NativeDesign.secondary)
            }
        }
    }

    private func recentCard(_ t: NativeEventType, _ list: [Record]) -> some View {
        Group {
            if !list.isEmpty {
                card("Ultime", id: "stats-recent") {
                    ForEach(Array(list.prefix(8).enumerated()), id: \.offset) { _, e in
                        let people = NativeStats100.people(e)
                        let details = t.fields.compactMap { f -> String? in let s = NativeEventTypes.valueText(f, NativeStats100.value(f, e)); return s.isEmpty || f.kind == "text" ? nil : s }
                        VStack(alignment: .leading, spacing: NativeDesign.Space.xxs) {
                            HStack {
                                Text(CivilDate.label(e.text("day"))).font(.subheadline.weight(.semibold))
                                Text(people.joined(separator: ", ")).font(.subheadline).foregroundStyle(NativeDesign.secondary).lineLimit(1)
                            }
                            if !details.isEmpty { Text(details.joined(separator: " · ")).font(.footnote).foregroundStyle(NativeDesign.secondary).lineLimit(2) }
                        }.frame(maxWidth: .infinity, alignment: .leading)
                    }
                }
            }
        }
    }

    // MARK: Somma / media (ricordata)

    private func aggMap() -> [String: String] {
        (try? JSONDecoder().decode([String: String].self, from: Data(aggStore.utf8))) ?? [:]
    }
    private func aggFor(_ key: String, _ f: NativeEventField) -> String { aggMap()[key] ?? (NativeStats100.defaultsToAverage(f) ? "avg" : "sum") }
    private func setAgg(_ key: String, _ value: String) {
        var m = aggMap(); m[key] = value
        aggStore = (try? JSONEncoder().encode(m)).flatMap { String(data: $0, encoding: .utf8) } ?? ""
    }

    // MARK: Dati

    private func load() async {
        loading = true
        defer { loading = false }
        let p = period, origin = store.server
        let useCanonical = nutritionRequest.enabled
        if store.isDemo {
            doc = NativeEventTypesDoc(NativeStats100.demoTypes)
            entries = NativeStats100.demoEntries(today: today)
            weights110 = [:]; covered110 = Set(p.days.map { String($0.prefix(7)) })
            data = NativeStats100.demoData(days: NativeStats100.Period(from: CivilDate.adding(-365, to: today), to: today).days)
            return
        }
        async let types = try? NativeEventTypes.read(store)
        async let log = NativePrivateLog.load(store)
        if let t = await types { doc = t.doc }
        entries = await log
        let earliest = max(p.from, CivilDate.adding(-24, to: String(today.prefix(7)) + "-01", component: .month))
        let months = NativeFinanceAnalysis93.months(from: String(earliest.prefix(7)), to: String(p.to.prefix(7)))
        let spending = await store.spending110(months: months)
        var next = NativeStats100.DayData(), covered = Set<String>(), weights: [String: Double] = [:]
        let shifts = (try? await store.reportShifts(months: months, fresh: false)) ?? []
        for row in shifts { next.shifts[row.text("day")] = row.text("kind") }
        for month in months {
            if let rows = spending[month] {
                covered.insert(month)
                for (day, value) in NativeFinanceAnalysis93.daily(rows, month: month) {
                    next.spend[month + "-" + (day < 10 ? "0" : "") + String(day)] = value
                }
            }
            if Task.isCancelled { return }
        }
        if !useCanonical {
            for entry in nutrition.entries where entry.confirmed && entry.deletionPending != true {
                next.kcal[CivilDate.day(entry.date), default: 0] += NSDecimalNumber(decimal: entry.calories).doubleValue
            }
        }
        // STATS-HEALTH-108: passi e allenamenti da Salute (sul telefono, ultimi 400 giorni).
        let hp = NativeStats100.healthPeriod(p, today: today)
        next.steps = await NativeHealthSteps.daily(from: hp.from, to: hp.to)
        await NativeHealthWorkouts.shared.load()
        for (day, list) in NativeHealthWorkouts.shared.byDay where day >= hp.from && day <= hp.to {
            next.trainCount[day] = list.count
            next.trainMin[day] = list.reduce(0.0) { $0 + Double($1.minutes) }
        }
        guard !Task.isCancelled, store.server == origin, period == p else { return }
        for item in health110.days {
            let day = CivilDate.day(item.date)
            if let weight = item.weight, weight > 0 { weights[day] = weight }
            if !useCanonical, let energy = item.calories, energy > 0 { next.kcal[day] = energy }
        }
        weights110 = weights; covered110 = covered
        data = next
    }

    private func unlock() {
        NativePersonalLock.unlock(isDemo: store.isDemo) { ok in unlocked = ok }
    }
}
