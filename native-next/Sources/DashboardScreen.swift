import SwiftUI

struct DashboardScreen: View {
    @EnvironmentObject var store: NativeStore
    @EnvironmentObject var router: NativeRouter
    @AppStorage("native-hide-money") private var hiddenMoney = false
    @State private var routineBusy: Int?
    @State private var routineFeedback = false
    @State private var showingTimes = false
    @State private var showingFood = false
    @State private var foodNotice: String?
    @EnvironmentObject private var health: NativeHealthStore
    @Environment(\.dynamicTypeSize) private var typeSize
    @Environment(\.nativeReduceMotion) private var reduceMotion
    @Environment(\.scenePhase) private var scenePhase
    @ObservedObject private var layout = NativeAppLayout.shared

    var body: some View {
        TimelineView(.periodic(from: .now, by: 60)) { context in
            let now = context.date, today = CivilDate.day(now)
            ScrollView {
                VStack(alignment: .leading, spacing: NativeDesign.Space.section) {
                    // DASHBOARD-93-2026-11-26: week, things to do, nutrition, finance; no appointments, no Statistiche.
                    // WRAPPED-109: «Il tuo anno» dal 1 dicembre al 31 gennaio.
                    if NativeWrapped.bannerSeason(today: today) { NativeWrappedBanner(kind: .year, seasonal: true) }
                    rollingCalendar(today, now: now)
                    checklist(today: today)
                    // DASHBOARD-APP-107 (Nas 7/12): Nutrizione and Finanza on one row, equal height.
                    let pair = typeSize.isAccessibilitySize
                        ? AnyLayout(VStackLayout(spacing: NativeDesign.Space.section))
                        : AnyLayout(HStackLayout(spacing: NativeDesign.Space.medium))
                    pair {
                        ZStack(alignment: .topTrailing) {
                            NativeNutritionQuickEntry()
                            DashboardAdd110(label: "Aggiungi alimento", id: "quick-nutrition-open", tint: NativeDesign.nutritionTitle) {
                                foodNotice = nil; showingFood = true
                            }
                        }
                        .frame(maxWidth: .infinity)
                        ZStack(alignment: .topTrailing) {
                            financeOverview
                            DashboardAdd110(label: "Nuova spesa", id: "quick-expense-open", tint: NativeDesign.financeTitle) {
                                router.sheet = .movement([:])
                            }
                        }
                        .frame(maxWidth: .infinity)
                    }
                    .fixedSize(horizontal: false, vertical: !typeSize.isAccessibilitySize)
                    weightEntry110
                    if !layout.inBar(.bloom) { bloomCard }
                    NativeConnectionBadge()
                    if let notice = store.notice { Text(notice).font(.footnote).foregroundStyle(NativeDesign.secondary) }
                    if let foodNotice { Text(foodNotice).font(.footnote).foregroundStyle(NativeDesign.secondary).accessibilityIdentifier("quick-nutrition-notice") }
                }.padding(.horizontal, NativeDesign.Layout.screenInset).padding(.top, NativeDesign.Space.small).padding(.bottom, NativeDesign.Layout.scrollClearance)
            }
            .background(NativeDesign.canvas).scrollBounceBehavior(.basedOnSize).accessibilityIdentifier("dashboard-scroll")
            .toolbar {
                ToolbarItem(placement: .principal) {
                    topCapsule(today: today, now: now)
                }
            }
            .refreshable { await store.sync(); await health.refresh() }
            .modifier(DailyBriefPresenter(now: now, blocked: showingFood || showingTimes))
            .sheet(isPresented: $showingFood) {
                NativeFoodQuickAddSheet { foodNotice = "Registrazione salvata." }.loSheet()
                    .modifier(NativeVisualTestSize()).modifier(NativeVisualTestMotion())
            }
        }.sensoryFeedback(.success, trigger: routineFeedback)
        .task {
            await health.start(demo: NativeHealthLaunchPolicy.simulated)
            await NativeHub95.shared.refresh(store: store, health: health)
        }
        .onChange(of: store.life.records("health"), initial: true) { _, rows in
            health.setLegacyRecords(store.isDemo ? [] : rows)
        }
        .onReceive(NotificationCenter.default.publisher(for: .lifeOSWeightSaved)) { _ in Task { await health.refresh() } }
        .onChange(of: scenePhase) { _, phase in if phase == .active { Task { await health.refresh(); await NativeHub95.shared.refresh(store: store, health: health) } } }
    }

    /// «Sabato 28 novembre»: only the first letter upper case.
    static func topDate(_ day: String) -> String {
        // In the calendar's time zone: formatting in the device zone showed the day before (28 instead of 29).
        var style = Date.FormatStyle.dateTime.weekday(.abbreviated).day().month(.abbreviated).locale(Locale(identifier: "it_IT"))
        style.timeZone = CivilDate.calendar.timeZone
        let text = CivilDate.date(day).formatted(style)
        return text.prefix(1).uppercased() + text.dropFirst()
    }
    /// TITLES-MIXED-97 / SHIFT-IN-CAPSULE-97: «Sab 28 nov ☾ 06:05» in the top bar; during a shift the same capsule shows
    /// the four-part shift progress under the text (same bar and animations as before), so no row is left empty.
    @ViewBuilder private func topCapsule(today: String, now: Date) -> some View {
        let focusNow = focusDate(now)
        let model = NativeDashboardFocus(now: focusNow, todayShift: store.shift(today), previousShift: store.shift(CivilDate.adding(-1, to: today)))
        let active = model.phase == "Adesso" || model.justEnded
        LOTopCapsule(fill: active ? AnyView(NativeShiftProgressBar(model: model, now: focusNow, activation: router.activationDate)) : nil) {
            HStack(spacing: NativeDesign.Space.small) {
                Text(Self.topDate(today))
                    .accessibilityLabel(CivilDate.label(today)).accessibilityAddTraits(.isHeader).accessibilityIdentifier("home-today")
                    .overlay {
                        // During a shift the date opens the calendar, as the shift bar did before.
                        if active {
                            Button { openCalendar(today) } label: {
                                Color.clear.frame(minWidth: NativeDesign.Layout.touchTarget, minHeight: NativeDesign.Layout.touchTarget).contentShape(Rectangle())
                            }
                            .buttonStyle(NativePressStyle())
                            .accessibilityIdentifier("home-focus")
                            .accessibilityLabel(model.title + (model.justEnded ? ", turno appena terminato" : ", " + model.remainingText + " alla fine"))
                            .accessibilityHint("Apre il calendario completo")
                        }
                    }
                nextTime(now, onFill: active)
            }
        }
        .accessibilityElement(children: .contain)
        .accessibilityIdentifier("home-top-capsule")
    }
    /// NAV-E-SLOT-2026-11-25: when Finanza is the fifth tab, Bloom opens from here.
    private var bloomCard: some View {
        NativeCard(density: .compact) {
            Button { router.open(.bloom) } label: {
                VStack(alignment: .leading, spacing: NativeDesign.Space.small) { // SPACING-SYSTEM-98: 8 + 5 = 13 under the header
                    LOCardHeader(title: "Bloom", systemImage: "books.vertical", section: .bloom, showsChevron: true)
                    Text("Note, letture e raccolte.").font(.footnote).foregroundStyle(NativeDesign.secondary)
                }.contentShape(Rectangle())
            }.buttonStyle(NativePressStyle()).accessibilityIdentifier("home-bloom")
        }
    }

    private func rollingCalendar(_ today: String, now: Date) -> some View {
        let days = NativeHomeSummary.rollingDays(today)
        let marked = Set(store.events.map { $0.text("day") } + store.tasks.map { $0.text("scheduled_date") })
        return NativeCard(density: .compact) {
            Button { openCalendar(today) } label: {
                LOCardHeader(title: "Settimana", systemImage: "calendar", section: .calendar, showsChevron: true)
                    .contentShape(Rectangle())
            }.buttonStyle(NativePressStyle()).accessibilityIdentifier("home-calendar")
            HStack(spacing: NativeDesign.Space.xs) {
                ForEach(days, id: \.self) { day in
                    let current = day == today, shift = store.shift(day)
                    let weekday = CivilDate.calendar.component(.weekday, from: CivilDate.date(day))
                    let item = CalendarDayPresentation(day: day, label: CivilDate.label(day), shift: shift,
                        eventCount: marked.contains(day) ? 1 : 0, isToday: current,
                        isWeekend: weekday == 1 || weekday == 7,
                        isCurrentMonth: day.hasPrefix(String(today.prefix(7))))
                    Button { openCalendar(day, opensDay: true) } label: {
                        VStack(spacing: NativeDesign.Space.xs) {
                            Text(["D", "L", "M", "M", "G", "V", "S"][weekday - 1]).font(.footnote).foregroundStyle(day < today ? NativeDesign.pastCalendarSecondary : NativeDesign.secondary)
                            CalendarDayCell(item: item, active: current, appearance: .week).equatable()
                        }.frame(maxWidth: .infinity).contentShape(Rectangle())
                    }.buttonStyle(NativePressStyle()).opacity(day < today ? NativeDesign.Layout.pastDayOpacity : 1).accessibilityIdentifier("dashboard-day-" + day)
                        .accessibilityLabel(CivilDate.label(day) + ", " + (shift?.title ?? "Turno non disponibile"))
                        .accessibilityAddTraits(current ? .isSelected : [])
                }
            }.dynamicTypeSize(...DynamicTypeSize.xxxLarge)
            if let next = NativeDashboard93.nextShift(now: now, shift: { store.shift($0) }) {
                HStack(spacing: NativeDesign.Space.small) {
                    Text("Prossimo turno").foregroundStyle(NativeDesign.secondary)
                    Circle().fill(next.kind.color).frame(width: NativeDesign.Space.small, height: NativeDesign.Space.small)
                        .accessibilityHidden(true)
                    Text(next.kind.title + ", " + NativeDashboard93.label(next, today: today)).lineLimit(1).minimumScaleFactor(0.8)
                }
                .font(.subheadline)
                .accessibilityElement(children: .combine)
                .accessibilityIdentifier("home-next-shift")
            }
        }
    }
    private func openCalendar(_ day: String, opensDay: Bool = false) {
        store.calendarMonth = String(day.prefix(7)); router.showCalendar(day: day, opensDay: opensDay)
        Task { await store.sync(scope: .life) }
    }
    private func focusDate(_ now: Date) -> Date {
        #if DEBUG
        if ProcessInfo.processInfo.arguments.contains("--active-shift") { return CivilDate.calendar.date(bySettingHour: 13, minute: 40, second: 0, of: now)! }
        if ProcessInfo.processInfo.arguments.contains("--inactive-shift") { return CivilDate.calendar.date(bySettingHour: 16, minute: 0, second: 0, of: now)! }
        #endif
        return now
    }
    @ViewBuilder private func activeShift(now: Date, today: String) -> some View {
        let focusNow = focusDate(now)
        let model = NativeDashboardFocus(now: focusNow, todayShift: store.shift(today), previousShift: store.shift(CivilDate.adding(-1, to: today)))
        ZStack(alignment: .trailing) {
        if model.phase == "Adesso" || model.justEnded {
            Button { openCalendar(today) } label: {
                // SHIFT-BAR-97: same height as before, longer, so the four parts are readable.
                Text(model.title).font(.subheadline.weight(.semibold))
                    .frame(minWidth: NativeDesign.Layout.touchTarget * 4)
                    .padding(.horizontal, NativeDesign.Space.medium)
                    .padding(.vertical, NativeDesign.Space.xs)
                    .background {
                        NativeShiftProgressBar(model: model, now: focusNow, activation: router.activationDate)
                    }
                    .clipShape(Capsule())
                    .frame(minHeight: NativeDesign.Layout.touchTarget).contentShape(Rectangle())
            }.buttonStyle(NativePressStyle()).accessibilityIdentifier("home-focus")
                .accessibilityLabel(model.title + (model.justEnded ? ", turno appena terminato" : ", " + model.remainingText + " alla fine"))
                .accessibilityHint("Apre il calendario completo")
                .transition(reduceMotion ? .identity : .opacity.combined(with: .scale(scale: NativeDesign.Motion.pressedScale)))
        }
        }.animation(reduceMotion ? nil : NativeDesign.Motion.layout, value: model.phase)
    }
    /// DASHBOARD-TODO-BUTTONS-97 (corrected by the user on 28/11, option 1 of the mockup): «Cose da fare» is a card like
    /// Settimana and Nutrizione; title and icon inside it, Attività and Abitudini as two small capsules on the same line.
    private func checklist(today: String) -> some View {
        let items = NativeHomeChecklist.rows(events: store.dashboardEvents, routines: store.todayRoutines, today: today)
        return NativeCard(density: .compact) {
            HStack(spacing: NativeDesign.Space.small) {
                LOCardHeader(title: "Cose da fare", systemImage: "checklist", section: .tasks, contentGap: false)
                    .accessibilityIdentifier("home-checklist-heading")
                smallButton("Attività", identifier: "home-tasks") { router.tab = .tasks }
                smallButton("Abitudini", identifier: "home-routines") { router.sheet = .routines }
            }
            .padding(.bottom, NativeDesign.Space.xs) // SPACING-SYSTEM-98: 13 pt under the header row
            if items.isEmpty {
                Text("Nessun impegno da mostrare").font(.subheadline).foregroundStyle(NativeDesign.secondary)
            } else {
                VStack(spacing: NativeDesign.Space.none) {
                    ForEach(items) { item in
                        checklistRow(item)
                            .padding(.vertical, NativeDesign.Space.small)
                            .frame(minHeight: NativeDesign.Layout.rowHeight)
                            .loRowSeparator(hidden: item.id == items.last?.id, leadingInset: NativeDesign.Layout.touchTarget)
                    }
                }
            }
        }
        .accessibilityElement(children: .contain)
        .accessibilityIdentifier("home-checklist")
    }
    /// Small glass capsule; the touch area stays 44 pt.
    private func smallButton(_ title: String, identifier: String, action: @escaping () -> Void) -> some View {
        Button(action: action) {
            Text(title).font(.footnote.weight(.semibold)).foregroundStyle(NativeDesign.tasksTitle).lineLimit(1)
                .padding(.horizontal, NativeDesign.Space.medium)
                .frame(minHeight: NativeDesign.Layout.segmentHeight)
                .modifier(NativeGlass())
                .frame(minHeight: NativeDesign.Layout.touchTarget)
                .contentShape(Rectangle())
        }
        .buttonStyle(NativePressStyle())
        .accessibilityIdentifier(identifier)
    }
    @ViewBuilder private func checklistRow(_ item: NativeHomeChecklistItem) -> some View {
        let record = item.record
        switch item.kind {
        case .event: HomeAgendaRow(event: record)
        case .routine:
            NativeChecklistRow(title: record.text("title"), subtitle: "Abitudine", checked: record.flag("checked"), completionLabel: "Completa abitudine " + record.text("title"), onComplete: { checkRoutine(record) }, onOpen: { router.routineFocus = record.integer("id"); router.sheet = .routines })
                .disabled(store.busy || routineBusy != nil)

        }
    }
    @ObservedObject private var position = NativeTimesLocation.shared
    @ViewBuilder private func nextTime(_ now: Date, onFill: Bool = false) -> some View {
        if let next = NativeTimesGrid.next(now: now, lat: position.lat, lon: position.lon) {
            Button { showingTimes = true } label: {
                // HStack, not Label: in a toolbar a Label shows only its icon.
                HStack(spacing: NativeDesign.Space.xs) { Image(systemName: "moon"); Text(next.time) }
                    .font(.subheadline.weight(.medium)).monospacedDigit()
                    // On the shift bar grey was unreadable (user 29/11): primary, slightly softer than the date.
                    .foregroundStyle(onFill ? Color.primary.opacity(0.85) : NativeDesign.secondary)
                    .frame(minWidth: NativeDesign.Layout.touchTarget, minHeight: NativeDesign.Layout.touchTarget)
                    .contentShape(Rectangle())
            }.buttonStyle(NativePressStyle())
                .task { position.refresh() }
                .accessibilityLabel("Prossimo orario, " + next.label + (next.day == CivilDate.day(now) ? "" : ", domani"))
                .accessibilityValue(next.time)
                .accessibilityIdentifier("home-next-time")
                .sheet(isPresented: $showingTimes) {
                    NavigationStack {
                        List {
                            // TIMES-MONTH-CALENDAR-2026-11-24: every day of the month, not only today.
                            Section {
                                NavigationLink { NativeTimesMonthScreen() } label: { Label("Calendario degli orari", systemImage: "calendar") }
                                    .accessibilityIdentifier("times-month-open")
                            }.listRowBackground(NativeDesign.surface)
                            ForEach(Array(Set([CivilDate.day(now), next.day])).sorted(), id: \.self) { day in
                                Section(CivilDate.label(day)) {
                                    ForEach(Array(zip(NativeTimesGrid.labels, NativeTimesGrid.times(day: day, lat: position.lat, lon: position.lon))), id: \.0) { time in
                                        LabeledContent(time.0, value: time.1).monospacedDigit()
                                    }
                                }.listRowBackground(NativeDesign.surface)
                            }
                            Section { Text(position.usesDevicePosition ? "Calcolati sulla tua posizione · orari indicativi" : "Calcolati su Empoli · orari indicativi").font(.footnote).foregroundStyle(NativeDesign.secondary) }.listRowBackground(NativeDesign.surface)
                        }.modifier(NativeListAppearance()).navigationTitle("Orari").navigationBarTitleDisplayMode(.inline).toolbar { DoneButton() }
                    }.presentationDetents([.medium, .large]).loSheet()
                }
        }
    }
    /// Finance card (DASHBOARD-93-2026-11-21): what is left this month, per day, spent/left bar.
    /// Adding an expense lives in Finanza's bottom glass action.
    private var weightEntry110: some View {
        let latest = health.days.last { ($0.weight ?? 0) > 0 }?.weight
        let value = latest.map { $0.formatted(.number.precision(.fractionLength(1...2))) + " kg" }
        return Button { router.sheet = .weight(nil) } label: {
            let row = typeSize.isAccessibilitySize
                ? AnyLayout(VStackLayout(alignment: .leading, spacing: NativeDesign.Space.xs))
                : AnyLayout(HStackLayout(spacing: NativeDesign.Space.small))
            row {
                Text("Registra peso").foregroundStyle(NativeDesign.accent)
                if !typeSize.isAccessibilitySize { Spacer(minLength: NativeDesign.Space.none) }
                if let value { Text(value).monospacedDigit().foregroundStyle(.primary) }
                Image(systemName: "plus").foregroundStyle(NativeDesign.accent).accessibilityHidden(true)
            }
            .font(.subheadline.weight(.semibold))
            .padding(.horizontal, NativeDesign.Layout.cardInset)
            .padding(.vertical, NativeDesign.Space.xs)
            .frame(maxWidth: .infinity, minHeight: NativeDesign.Layout.touchTarget, alignment: .leading)
            .modifier(NativeSurface()).contentShape(Rectangle())
        }
        .buttonStyle(NativePressStyle())
        .accessibilityLabel("Aggiungi peso")
        .accessibilityValue(value.map { "Ultimo peso " + $0 } ?? "")
        .accessibilityIdentifier("quick-weight-open")
    }

    private var financeOverview: some View {
        let overview = NativeFinanceOverview(summary: store.summary, month: store.financeMonth)
        let spent = store.summary.amount("monthlySpent")
        let fraction = NativeDashboard93.spentFraction(spent: spent, remaining: overview.remaining)
        let amount = hiddenMoney ? "•••• €" : overview.remaining.map(\.euro) ?? "—"
        let daily = hiddenMoney ? "•••• €" : overview.daily.euro
        // Explicit path write, like the Calendar entry: a value link did not push
        // after a programmatic Calendar visit (gate 91 run 43999971306).
        return Button { router.open(.finance) } label: {
            VStack(alignment: .leading, spacing: NativeDesign.Space.small) {
                DashboardTitle110(title: "Finanza", tint: NativeDesign.financeTitle)
                VStack(alignment: .leading, spacing: NativeDesign.Space.xs) {
                    financeAmount(amount)
                    financeDaily(daily, overview: overview)
                }
                Spacer(minLength: NativeDesign.Space.none)
                if fraction != nil, !hiddenMoney {
                    // BUDGET-BAR-100: same bar as Finanza (spent, days gone by, rest).
                    NativeBudgetBar(spent: spent, total: spent + max(overview.remaining ?? 0, 0), month: store.financeMonth, hidden: hiddenMoney)
                    financeLegend(spent: spent, remaining: overview.remaining, days: overview.days)
                }
            }
            .padding(.horizontal, NativeDesign.Layout.cardInset).padding(.vertical, NativeDesign.Layout.cardInsetVertical)
            .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .topLeading)
            .modifier(NativeSurface())
            .contentShape(Rectangle())
        }
        .buttonStyle(NativePressStyle())
        .accessibilityAddTraits(.isButton)
        .accessibilityLabel(financeLabel(overview))
        .accessibilityIdentifier("home-finance")
    }
    /// Spent and month budget under the bar, with the days left.
    private func financeLegend(spent: Double, remaining: Double?, days: Int) -> some View {
        HStack(spacing: NativeDesign.Space.xs) {
            Text("speso " + spent.euro + (remaining.map { " di " + (spent + $0).euro } ?? "")).monospacedDigit()
        }
        .font(.footnote).foregroundStyle(NativeDesign.secondary).lineLimit(1).minimumScaleFactor(0.8)
        .accessibilityElement(children: .combine)
    }
    /// The two latest expenses of the month, so the card says where the money went.
    @ViewBuilder private var financeRecent: some View {
        let recent = Array(store.transactions.filter { $0.amount("amount") < 0 }.prefix(2))
        if !recent.isEmpty {
            Divider().padding(.vertical, NativeDesign.Space.xxs)
            ForEach(Array(recent.enumerated()), id: \.offset) { _, row in
                HStack(alignment: .firstTextBaseline, spacing: NativeDesign.Space.small) {
                    VStack(alignment: .leading, spacing: NativeDesign.Space.none) {
                        Text(row.text("name", fallback: "Spesa")).font(.subheadline).foregroundStyle(.primary).lineLimit(1)
                        Text([row.text("category").isEmpty ? "" : NativeCategoryTree.label(row.text("category")), CivilDate.label(row.text("date"))].filter { !$0.isEmpty }.joined(separator: " · "))
                            .font(.footnote).foregroundStyle(NativeDesign.secondary).lineLimit(1)
                    }
                    Spacer(minLength: NativeDesign.Space.small)
                    Text(hiddenMoney ? "•••• €" : abs(row.amount("amount")).euro).font(.subheadline.weight(.semibold)).monospacedDigit().foregroundStyle(.primary)
                }
            }
        }
    }
    private func financeLabel(_ overview: NativeFinanceOverview) -> String {
        if hiddenMoney { return "Finanza, importo nascosto disponibili" }
        guard let remaining = overview.remaining else { return "Finanza, nessun dato disponibili" }
        let perDay: String = overview.daily.euro
        return "Finanza, " + remaining.euro + " disponibili, " + perDay + " al giorno"
    }
    private func financeAmount(_ amount: String) -> some View {
        Text(amount).font(.title.bold()).monospacedDigit().foregroundStyle(.primary)
            .lineLimit(1).minimumScaleFactor(0.7)
            .accessibilityIdentifier("home-budget-value")
    }
    @ViewBuilder private func financeDaily(_ daily: String, overview: NativeFinanceOverview) -> some View {
        if overview.remaining != nil && overview.days > 0 {
            HStack(alignment: .firstTextBaseline, spacing: NativeDesign.Space.xs) {
                Text(daily).font(.subheadline.weight(.semibold)).monospacedDigit()
                Text("al giorno").font(.subheadline).foregroundStyle(NativeDesign.secondary)
            }
            .accessibilityElement(children: .combine)
            .accessibilityIdentifier("home-budget-label")
        }
    }
    private func checkRoutine(_ record: Record) {
        guard routineBusy == nil else { return }
        routineBusy = record.integer("id")
        Task {
            defer { routineBusy = nil }
            do {
                try await store.perform("setRoutineCheck", ["id": .int(record.integer("id")), "day": .string(record.text("habitDay")), "checked": .bool(!record.flag("checked"))])
                routineFeedback.toggle()
            } catch { store.error = NativeFailure.message(error) }
        }
    }

}

private extension Dictionary where Key == String, Value == JSONValue {
    var integerID: Int { integer("id") }
    var agendaIdentity: String { String(integer("id")) + "-" + text("day") }
}

private struct HomeAgendaDayHeading: View {
    let day: String
    let today: String
    private var title: String {
        day == today ? "Oggi" : day == CivilDate.adding(1, to: today) ? "Domani" : CivilDate.label(day)
    }
    var body: some View {
        Text(title).font(NativeDesign.metadata).foregroundStyle(NativeDesign.secondary)
            .accessibilityAddTraits(.isHeader).accessibilityIdentifier("home-day-" + day)
    }
}

private struct HomeAgendaRow: View {
    @EnvironmentObject private var store: NativeStore
    @EnvironmentObject private var router: NativeRouter
    @State private var completing = false
    let event: Record
    var body: some View {
        NativeChecklistRow(title: event.text("title", fallback: "Appuntamento"),
            subtitle: "Evento · " + CivilDate.label(event.text("day")) + (event.text("start_time").isEmpty ? "" : " · " + event.text("start_time")), checked: event.text("occurrence_status") == "done",
            showsDisclosure: false,
            completionIdentifier: "home-event-check-" + event.agendaIdentity,
            openIdentifier: "home-agenda-" + event.agendaIdentity,
            completionLabel: "Completa evento " + event.text("title"),
            onComplete: complete, onOpen: { router.sheet = .event(event) })
            .disabled(completing || store.busy)
    }
    private func complete() {
        guard !completing else { return }
        completing = true
        Task {
            defer { completing = false }
            await store.run("setEventOccurrence", ["id": .int(event.integer("id")), "day": .string(event.text("day")), "status": .string("done")])
        }
    }
}

private struct HomeAgendaScreen: View {
    @EnvironmentObject var store: NativeStore
    private var events: [Record] { NativeHomeSummary(now: Date(), todayShift: nil, tomorrowShift: nil, events: store.dashboardEvents, weather: nil, weatherDate: nil).events }
    var body: some View {
        List {
            if events.isEmpty { ContentUnavailableView("Nessun appuntamento", systemImage: "calendar") }
            let groups = Dictionary(grouping: events, by: { $0.text("day") })
            ForEach(groups.keys.sorted(), id: \.self) { day in
                Section {
                    ForEach(groups[day] ?? [], id: \.agendaIdentity) { event in
                        HomeAgendaRow(event: event)
                    }
                } header: { HomeAgendaDayHeading(day: day, today: CivilDate.day()) }
            }
        }.modifier(NativeListAppearance()).navigationTitle("Prossimi appuntamenti").navigationBarTitleDisplayMode(.inline)
    }
}

struct DashboardTitle110: View {
    let title: String
    let tint: Color
    var body: some View {
        Text(title).font(.subheadline.bold()).foregroundStyle(tint)
            .lineLimit(1).minimumScaleFactor(0.75)
            .padding(.trailing, NativeDesign.Layout.compactControl)
            .frame(maxWidth: .infinity, minHeight: NativeDesign.Space.large, alignment: .leading)
    }
}

private struct DashboardAdd110: View {
    let label: String
    let id: String
    let tint: Color
    let action: () -> Void
    var body: some View {
        Button(action: action) {
            Image(systemName: "plus").font(.subheadline.bold()).foregroundStyle(tint)
                .frame(width: NativeDesign.Layout.compactControl, height: NativeDesign.Layout.compactControl)
                .background(tint.opacity(0.1), in: Circle())
                .frame(width: NativeDesign.Layout.touchTarget, height: NativeDesign.Layout.touchTarget)
                .padding([.top, .trailing], NativeDesign.Space.xs)
                .contentShape(Rectangle())
        }
        .buttonStyle(NativePressStyle()).accessibilityLabel(label).accessibilityIdentifier(id)
    }
}
