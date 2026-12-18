import SwiftUI

struct CalendarScreen: View {
    @EnvironmentObject var store: NativeStore
    @EnvironmentObject var router: NativeRouter
    @Environment(\.dismiss) private var dismiss
    @Environment(\.nativeReduceMotion) private var reduceMotion
    @Environment(\.dynamicTypeSize) private var typeSize
    @Environment(\.scenePhase) private var scenePhase
    /// The Calendar reserves the floating tab bar inside its own content. Any
    /// safe-area modifier around this screen (safeAreaInset or safeAreaPadding)
    /// makes SwiftUI measure every lazy week on each animation frame and the
    /// main thread never idles (spindumps of runs 43708179109 and 43722940589).
    /// Build 92: the month ignores the system tab bar's bottom safe area for
    /// the same reason and keeps a fixed clearance instead.
    @State private var privateDay: NativePrivateDay?
    @State private var showingStats = false
    @State private var privateDays: Set<String> = []
    /// EVENT-TYPES-CUSTOM-97: day → icons of its personal events; the brush paints the chosen type.
    @State private var personalIcons: [String: [String]] = [:]
    @State private var eventDoc = NativeEventTypesDoc([:])
    @State private var meetingType = "incontro"
    @State private var showingDay = false
    @State private var monthReturnDay: String?
    private var selected: String {
        get { router.calendarDay }
        nonmutating set { router.calendarDay = newValue }
    }
    private var brush: String {
        get { router.calendarBrush }
        nonmutating set { router.calendarBrush = newValue }
    }
    @State private var lastShift: (String, String)?
    /// INCONTRI-EASY-ADD-97: the paint panel also paints meetings («Incontri» tab), one person as the brush.
    @State private var paintMeetings = false
    @State private var meetings: [Record] = []
    @State private var meetingsModified: Double = 0
    /// PERSONAL-DYNAMIC-105 (Nas 13/12): Personali shows the types first. A type with people or fields opens a popup with
    /// exactly those (people mandatory when the type says so); its answers are then used for every day tapped. A type with
    /// nothing to fill in (e.g. a service shift) adds the event at the tap, no popup. All of it read from «event-types».
    @State private var meetingTypeChosen = false
    @State private var brushPeople: [String] = []
    @State private var brushValues: [String: JSONValue] = [:]
    @State private var brushReady = false
    @State private var showingBrushForm = false
    @State private var lastMeetingID: String?
    /// EVENTI-PERSONALI-100: entries of the log by day, for the masked rows of the agenda.
    @State private var personalByDay: [String: [Record]] = [:]
    /// HEALTH-SYNC-106: workouts from Apple Health in the agenda (Nas 13/12).
    @ObservedObject private var workouts = NativeHealthWorkouts.shared
    @State private var meetingsBusy = false
    @State private var months: [String] = []
    @State private var visibleMonth: String?
    @State private var jumpMonth: String?
    @State private var restoringWindow = false
    @State private var monthPositionReady = false
    @State private var positionRequest = UUID()
    @State private var requestedWeek: String?
    @State private var scrollWeek: String?
    @State private var anchoredWeek: String?
    @State private var anchoredMonth: String?
    @State private var viewportHeight: CGFloat = 0
    @State private var monthDays: [String: [CalendarDayPresentation]] = [:]
    @State private var calendarWeeks: [CalendarWeek] = []
    @State private var monthData: [String: Record] = [:]
    /// OFFLINE-109: months drawn from the phone's copy, still to be read from the server.
    @State private var copiedMonths: Set<String> = []
    @State private var eventsByDay: [String: [Record]] = [:]
    @State private var tasksByDay: [String: [Record]] = [:]
    @State private var loading = false
    @State private var loadError: String?
    @State private var reload = 0
    private var focusMonth: String { visibleMonth ?? store.calendarMonth }
    private var loadTarget: String { showingDay ? String(selected.prefix(7)) : focusMonth }
    var body: some View {
        ZStack {
            // Keep the month mounted so the scroll position survives a visit to a day.
            monthOverview
                .opacity(showingDay ? 0 : 1)
                .allowsHitTesting(!showingDay)
                .accessibilityHidden(showingDay)
            if showingDay {
                dayAgenda
                    .background(NativeDesign.calendarCanvas)
                    .zIndex(1)
                    .transition(reduceMotion ? .identity : .move(edge: .trailing).combined(with: .opacity))
            }
        }
        .background(NativeDesign.calendarCanvas)
        .overlay(alignment: .bottomTrailing) {
            if !showingDay {
                LOFloatingActions(items: [
                    LOFloatingAction(id: "paint", symbol: painting ? "checkmark" : "paintbrush.pointed", label: painting ? "Fine" : "Dipingi turni", identifier: "toggle-shift-paint", color: NativeDesign.calendarTitle) {
                        withAnimation(reduceMotion || typeSize.isAccessibilitySize ? nil : NativeDesign.Motion.layout) { painting.toggle(); brush = painting ? "morning" : "consult" }
                    },
                    LOFloatingAction(id: "add", symbol: "plus", label: "Aggiungi evento", prominent: true, identifier: "primary-add") { router.sheet = .event(["day": .string(selected)]) }
                ])
            }
        }
        // PERSONAL-DYNAMIC-105: the personal sheets belong to the whole screen. They sat on the day agenda only, so in the
        // month (Dipingi > Personali) neither the brush popup nor «already there, open it» could appear.
        .sheet(item: $privateDay) { item in NativePrivateDaySheet(day: item.day, addType: item.addType, editID: item.editID, manageTypes: item.manageTypes).loSheet() }
        .sheet(isPresented: $showingBrushForm, onDismiss: { if !brushReady { meetingTypeChosen = false } }) {
            let type = eventDoc.type(meetingType)
            NativeBrushPresetSheet(type: type, peopleMode: NativeEventTypes.peopleMode(type, entries: meetings),
                                   known: NativeEventTypes.knownPeople(entries: meetings, doc: eventDoc), people: brushPeople, values: brushValues) { people, values in
                brushPeople = people; brushValues = values; brushReady = true
            }.loSheet()
        }
        .toolbar(.hidden, for: .navigationBar).tint(NativeDesign.accent)
        .animation(reduceMotion ? nil : .smooth(duration: NativeDesign.Motion.navigationResponse), value: showingDay)
        .sensoryFeedback(.selection, trigger: selected)
        .onAppear {
            if months.isEmpty {
                let month = String(router.calendarDay.prefix(7))
                store.calendarMonth = month
                months = NativeCalendarWindow.months(around: month)
                selected = preferredDay(in: month)
                seedSnapshot(); rebuildMonth(); visibleMonth = month; jumpMonth = month
                monthReturnDay = router.calendarOpensDay ? selected : nil
                showingDay = router.calendarOpensDay
            }
        }
        .onChange(of: router.calendarFocusRequest) { _, _ in
            let month = String(selected.prefix(7))
            ensureWindow(around: month)
            position(month: month, day: selected)
            monthReturnDay = router.calendarOpensDay ? selected : nil
            showingDay = router.calendarOpensDay
        }
        .onChange(of: visibleMonth) { _, month in if let month { ensureWindow(around: month) } }
        // CALENDAR-TAP-SELECT-97: leaving the tab or coming back to the app returns to today.
        .onDisappear { if !months.isEmpty { showingDay = false; monthReturnDay = nil; goToToday() } }
        .onChange(of: scenePhase) { old, phase in
            if phase == .active && old == .background && !months.isEmpty { showingDay = false; monthReturnDay = nil; goToToday() }
        }
        .onChange(of: NativeCalendarSource(life: store.life, demo: store.isDemo, origin: store.server?.absoluteString)) { old, new in
            if let changes = new.shiftChanges(from: old) { patchShifts(changes) }
            else { monthData = [:]; seedSnapshot(); rebuildMonth(); reload += 1 }
        }
        .task { await workouts.load() }
        .task(id: privateDay == nil) {
            guard privateDay == nil else { return }
            let entries = await NativePrivateLog.load(store)
            if let doc = try? await NativeEventTypes.read(store).doc { eventDoc = doc }
            privateDays = Set(entries.map { $0.text("day") }); personalIcons = NativeEventTypes.dayIcons(entries: entries, doc: eventDoc)
            personalByDay = Dictionary(grouping: entries, by: { $0.text("day") })
        }
        .task(id: loadTarget + "-" + String(reload)) {
            let target = loadTarget
            ensureWindow(around: target)
            if showingDay {
                let previous = String(CivilDate.adding(-1, to: selected).prefix(7))
                if previous != target { await loadMonth(previous) }
            }
            guard !Task.isCancelled else { return }
            await loadMonth(target)
            // The agenda looks 30 days ahead: load the following month too.
            if showingDay, selected >= CivilDate.day() {
                let ahead = String(CivilDate.adding(NativeCalendarAgendaRange.days, to: selected).prefix(7))
                if ahead != target, !Task.isCancelled { await loadMonth(ahead) }
            }
        }
    }
    private var weekdayLabels: some View {
        HStack(spacing: CalendarMetrics92.xs) {
            ForEach(Array(["L", "M", "M", "G", "V", "S", "D"].enumerated()), id: \.offset) { _, name in
                Text(name).font(.footnote.weight(.medium)).foregroundStyle(NativeDesign.secondary).frame(maxWidth: .infinity)
            }
        }.padding(.vertical, NativeDesign.Space.small).accessibilityHidden(true)
    }
    private var monthOverview: some View {
        VStack(spacing: NativeDesign.Space.none) {
            HStack {
                // TITLES-MIXED-97: «indietro» only when the calendar is opened from the Dashboard, not as a tab.
                if router.tab != .calendar { Button { dismiss() } label: { Image(systemName: "chevron.left").frame(minWidth: NativeDesign.Layout.touchTarget, minHeight: NativeDesign.Layout.touchTarget) }.accessibilityLabel("Torna alla Dashboard").accessibilityIdentifier("other-back") }
                Text(CivilDate.monthTitle(focusMonth)).font(.title.bold()).lineLimit(1).minimumScaleFactor(0.7)
                    .accessibilityAddTraits(.isHeader).accessibilityIdentifier("calendar-month-heading-" + focusMonth)
                // ICONS-100: the month arrows are gone; this menu lists the months around the visible one.
                Menu {
                    Button("Mese precedente") { jumpMonth = NativeCalendarWindow.offset(focusMonth, by: -1) }.disabled(store.busy)
                    Button("Mese successivo") { jumpMonth = NativeCalendarWindow.offset(focusMonth, by: 1) }.disabled(store.busy)
                    Divider()
                    ForEach(-6...12, id: \.self) { offset in
                        let month = NativeCalendarWindow.offset(focusMonth, by: offset)
                        Button(CivilDate.monthTitle(month)) { jumpMonth = month }.disabled(store.busy)
                    }
                } label: {
                    Image(systemName: "chevron.down").font(.subheadline.weight(.light)).foregroundStyle(NativeDesign.secondary)
                        .frame(width: NativeDesign.Layout.touchTarget, height: NativeDesign.Layout.touchTarget).contentShape(Rectangle())
                }
                .accessibilityLabel("Scegli il mese").accessibilityIdentifier("calendar-month-menu")
                Spacer(minLength: NativeDesign.Space.small)
            }.padding(.horizontal, CalendarMetrics92.inset)
            brushPanel.padding(.horizontal, CalendarMetrics92.inset)
            if let loadError { HStack { NativeInlineMessage(text: loadError); Button("Riprova") { reload += 1 } }.padding(.horizontal) }
            weekdayLabels.padding(.horizontal, CalendarMetrics92.inset)
            Divider()
            ScrollViewReader { proxy in
                ScrollView {
                    LazyVStack(alignment: .leading, spacing: NativeDesign.Space.none) {
                        ForEach(calendarWeeks) { week in
                            weekGrid(week.month, week: week.index).id(week.id)
                                .background {
                                    // Frames are only needed while a requested week is being reached:
                                    // reporting them on every scroll frame made scrolling stutter.
                                    if requestedWeek != nil {
                                        GeometryReader { geometry in
                                            Color.clear.preference(key: NativeCalendarMonthFrames.self, value: [week.id: geometry.frame(in: .named("calendar-viewport"))])
                                        }
                                    }
                                }
                        }
                    }.scrollTargetLayout().padding(.horizontal, CalendarMetrics92.inset)
                        .padding(.vertical, NativeDesign.Space.large).padding(.bottom, NativeDesign.Layout.scrollClearance + NativeDesign.Layout.tabBarClearance)
                }.scrollPosition(id: $scrollWeek, anchor: .top)
                .ignoresSafeArea(.container, edges: .bottom)
                .onChange(of: scrollWeek) { _, week in
                    guard monthPositionReady, !restoringWindow, !showingDay, let week else { return }
                    updateVisibleMonth(for: week)
                }
                .accessibilityIdentifier("calendar-scroll")
                .modifier(NativeUITestValue(value: scrollDiagnostics))
                .coordinateSpace(name: "calendar-viewport")
                .onPreferenceChange(NativeCalendarMonthFrames.self) { frames in
                    if let target = requestedWeek {
                        guard let frame = frames[target], frame.maxY > 0,
                              frame.minY < viewportHeight - NativeDesign.Layout.tabBarClearance else { return }
                        requestedWeek = nil; restoringWindow = false; monthPositionReady = true
                        if let anchoredMonth { visibleMonth = anchoredMonth }
                    }
                }
                .task { position(month: String(selected.prefix(7)), day: selected) }
                .task(id: positionRequest) {
                    guard let target = requestedWeek else { return }
                    var transaction = Transaction(animation: nil)
                    transaction.disablesAnimations = true
                    withTransaction(transaction) {
                        proxy.scrollTo(target, anchor: .top)
                    }
                }
                .background {
                    GeometryReader { geometry in
                        Color.clear.preference(key: NativeCalendarViewportHeight.self, value: geometry.size.height)
                    }
                }
                .onPreferenceChange(NativeCalendarViewportHeight.self) { viewportHeight = $0 }
                .onChange(of: jumpMonth) { _, month in
                    guard let month else { return }
                    ensureWindow(around: month)
                    position(month: month, day: selected.hasPrefix(month) ? selected : nil)
                    jumpMonth = nil
                }
            }
        }
    }
    private var scrollDiagnostics: String {
        #if DEBUG
        if ProcessInfo.processInfo.arguments.contains("--visual-test") {
            return "target=\(scrollWeek ?? "nil") requested=\(requestedWeek ?? "nil") height=\(viewportHeight) ready=\(monthPositionReady)"
        }
        #endif
        return ""
    }
    private func position(month: String, day: String?) {
        let target = weekID(for: day ?? month + "-01")
        guard calendarWeeks.contains(where: { $0.id == target }) else { return }
        requestedWeek = target; monthPositionReady = false; restoringWindow = true
        anchoredWeek = target; anchoredMonth = month; visibleMonth = month
        // Keep the native retention anchor and the explicit reader request in
        // agreement. Never clear this binding before assigning the target.
        scrollWeek = target
        positionRequest = UUID()
    }
    private func updateVisibleMonth(for week: String) {
        guard calendarWeeks.contains(where: { $0.id == week }) else { return }
        if week == anchoredWeek, let anchoredMonth { visibleMonth = anchoredMonth; return }
        anchoredWeek = nil; anchoredMonth = nil
        visibleMonth = NativeCalendarWindow.focusMonth(weekStarting: String(week.dropFirst("week-".count)))
    }
    private var dayAgenda: some View {
        VStack(alignment: .leading, spacing: NativeDesign.Space.none) {
            VStack(alignment: .leading, spacing: NativeDesign.Space.small) {
                HStack(spacing: NativeDesign.Space.small) {
                    Button(action: returnToMonth) {
                        Label("Mese", systemImage: "chevron.left")
                    }
                    .buttonStyle(NativeGlassButtonStyle())
                    .accessibilityLabel("Torna al mese")
                    .accessibilityIdentifier("calendar-back-month")
                    Spacer(minLength: NativeDesign.Space.none)
                    NativeIconButton(symbol: "chevron.left", label: "Giorno precedente") { moveDay(by: -1) }
                        .accessibilityIdentifier("calendar-previous-day")
                    NativeIconButton(symbol: "chevron.right", label: "Giorno successivo") { moveDay(by: 1) }
                        .accessibilityIdentifier("calendar-next-day")
                }
                if !typeSize.isAccessibilitySize { viewSwitch }
                Text(CivilDate.agendaTitle(selected))
                    .font(.title.weight(.bold))
                    .fixedSize(horizontal: false, vertical: true)
                    .accessibilityAddTraits(.isHeader)
                    .accessibilityIdentifier("calendar-day-heading")
                // The shift, the Ramadan/Eid tags and a discreet «Privato» share one row (user, 25/11/2026: no empty gap).
                HStack(spacing: NativeDesign.Space.small) {
                    if let shift = selectedShift {
                        Label(shift.time.isEmpty ? shift.title : shift.title + " · " + shift.time, systemImage: shift.symbol)
                            .font(.subheadline.weight(.semibold))
                            .foregroundStyle(shift.color)
                            .padding(.horizontal, NativeDesign.Space.medium)
                            .padding(.vertical, NativeDesign.Space.xs)
                            .background(shift.color.opacity(0.12), in: Capsule())
                    }
                    ForEach(NativeIslamicDays.events(on: selected), id: \.self) { NativeIslamicTag(title: $0) }
                    Spacer(minLength: NativeDesign.Space.none)
                }
            }
            .padding(.horizontal, NativeDesign.Layout.screenInset)
            .padding(.vertical, NativeDesign.Space.small)
            agendaContent
        }
        .loBottomActions {
            // EVENTI-PERSONALI-100 (v2, user 6/12): «Aggiungi» offers only two choices. Tasks are added from Attività.
            Menu {
                Button { router.sheet = .event(["day": .string(selected)]) } label: { Label("Evento", systemImage: "calendar") }
                    .accessibilityIdentifier("calendar-add-event-item")
                Button {
                    // PERSONAL-DYNAMIC-105: the day sheet opens on the types (first the type, then only what it asks).
                    if eventDoc.active.isEmpty { privateDay = NativePrivateDay(day: selected, manageTypes: true) }
                    else { privateDay = NativePrivateDay(day: selected) }
                } label: { Label("Evento personale", systemImage: "lock") }
                    .accessibilityIdentifier("calendar-add-personal")
                Divider()
                Button { showingStats = true } label: { Label("Statistiche", systemImage: "chart.bar") }.accessibilityIdentifier("calendar-stats")
            } label: {
                LOActionLabel(title: "Aggiungi", systemImage: "plus", section: .calendar)
            }
            .buttonStyle(LOGlassButtonStyle(fillsWidth: true))
            .accessibilityIdentifier("calendar-add-event")
        }
        .fullScreenCover(isPresented: $showingStats) { NativeLifeStatsScreen() }
    }

    private var agendaContent: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: NativeDesign.Space.medium) {
                if let loadError {
                    HStack { NativeInlineMessage(text: loadError); Button("Riprova") { reload += 1 } }
                }
                // The selected day uses the same rows as the following days (user, 23/11/2026).
                selectedDayList
                // Accessibility sizes keep the single-day agenda proven in build 92.
                if !typeSize.isAccessibilitySize {
                    ForEach(followingDays, id: \.self) { day in followingDay(day) }
                }
            }
            .padding(.horizontal, NativeDesign.Layout.screenInset)
            .padding(.vertical, NativeDesign.Space.medium)
        }
        .scrollBounceBehavior(.basedOnSize)
        .accessibilityIdentifier("calendar-day-pane")
        .id(selected)
    }

    /// The next 30 days after the selected one that have at least one event or task
    /// (user request 22/11/2026: the agenda lists only days with commitments). Only loaded months count.
    private var followingDays: [String] {
        // Past day picked (e.g. from search): show only that day, not the whole list after it.
        guard selected >= CivilDate.day() else { return [] }
        return (1...NativeCalendarAgendaRange.days).map { CivilDate.adding($0, to: selected) }.filter { day in
            guard monthData[String(day.prefix(7))] != nil else { return false }
            let events = (eventsByDay[day] ?? []).filter { $0.text("occurrence_status") != "skipped" }
            return !events.isEmpty || !(tasksByDay[day] ?? []).isEmpty || !NativeIslamicDays.events(on: day).isEmpty || !(personalByDay[day] ?? []).isEmpty
                || !(workouts.byDay[day] ?? []).isEmpty
        }
    }
    private func followingDay(_ day: String) -> some View {
        let events = (eventsByDay[day] ?? []).filter { $0.text("occurrence_status") != "skipped" }
            .sorted { ($0.text("start_time").isEmpty ? "00:00" : $0.text("start_time"), $0.integer("id")) < ($1.text("start_time").isEmpty ? "00:00" : $1.text("start_time"), $1.integer("id")) }
        let tasks = tasksByDay[day] ?? []
        let dayShift = self.shift(on: day)
        return VStack(alignment: .leading, spacing: NativeDesign.Space.small) {
            HStack(alignment: .firstTextBaseline, spacing: NativeDesign.Space.small) {
                Text(CivilDate.agendaTitle(day)).font(.headline)
                if let dayShift {
                    Text(dayShift.title).font(.subheadline.weight(.semibold)).foregroundStyle(dayShift.color)
                }
                ForEach(NativeIslamicDays.events(on: day), id: \.self) { NativeIslamicTag(title: $0) }
            }
            .accessibilityElement(children: .combine)
            .accessibilityAddTraits(.isHeader)
            .accessibilityIdentifier("calendar-next-day-" + day)
            followingRows(day)
        }
    }
    /// The rows of one day: time | shift-coloured bar | title with end time or place.
    private func followingRows(_ day: String) -> some View {
        let events = (eventsByDay[day] ?? []).filter { $0.text("occurrence_status") != "skipped" }
            .sorted { ($0.text("start_time").isEmpty ? "00:00" : $0.text("start_time"), $0.integer("id")) < ($1.text("start_time").isEmpty ? "00:00" : $1.text("start_time"), $1.integer("id")) }
        let tasks = tasksByDay[day] ?? []
        let personal = personalByDay[day] ?? []
        let trained = workouts.byDay[day] ?? []
        let dayShift = self.shift(on: day)
        // AGENDA-TIMELINE-2026-11-24: one circle per entry, joined by a line through the timed entries of the day.
        let timed = events.map { !$0.text("start_time").isEmpty } + tasks.map { !$0.text("scheduled_time").isEmpty }
        let line = dayShift?.color ?? NativeDesign.calendarTitle
        let links: (Int) -> (up: Bool, down: Bool) = { i in
            (timed[i] && i > 0 && timed[i - 1], timed[i] && i + 1 < timed.count && timed[i + 1])
        }
        return LOListCard {
            ForEach(Array(events.enumerated()), id: \.offset) { index, event in
                agendaRow(time: event.text("start_time").isEmpty ? "Giornata" : event.text("start_time"),
                          title: event.text("title", fallback: "Evento"), detail: eventDetail(event),
                          color: line, isLast: index == events.count - 1 && tasks.isEmpty && personal.isEmpty && trained.isEmpty,
                          link: links(index), done: event.text("occurrence_status") == "done") {
                    router.sheet = .event(event)
                }
                .accessibilityIdentifier("calendar-timeline-event:" + String(event.integer("id")))
            }
            ForEach(Array(tasks.enumerated()), id: \.offset) { index, task in
                agendaRow(time: task.text("scheduled_time").isEmpty ? "Attività" : task.text("scheduled_time"),
                          title: task.text("title"), detail: "", color: NativeDesign.secondary, isLast: index == tasks.count - 1 && personal.isEmpty && trained.isEmpty,
                          link: links(events.count + index), done: task.text("status") == "done") {
                    router.sheet = .task(task)
                }
                .accessibilityIdentifier("calendar-timeline-task:" + String(task.integer("id")))
            }
            // EVENTI-PERSONALI-100: personal events sit after events and tasks. The type name and colour
            // show in the agenda (Nas 10/12: before it was always the generic "Evento personale"); people
            // and details stay hidden until Face ID in the sheet.
            ForEach(Array(personal.enumerated()), id: \.offset) { index, entry in
                let ptype = eventDoc.type(entry.text("type"))
                agendaRow(time: "Personale", title: ptype.name, detail: "", color: NativeDesign.eventColor(ptype.color), isLast: index == personal.count - 1 && trained.isEmpty) {
                    privateDay = NativePrivateDay(day: day)
                }
                .accessibilityIdentifier("calendar-timeline-personal:" + entry.text("id"))
            }
            // HEALTH-SYNC-106: workouts recorded in Apple Health (time, activity, minutes and km), read only.
            ForEach(Array(trained.enumerated()), id: \.element.id) { index, workout in
                agendaRow(time: workout.start.formatted(date: .omitted, time: .shortened), title: workout.name, detail: workout.detail,
                          color: NativeDesign.healthAccent, isLast: index == trained.count - 1) {}
                .accessibilityIdentifier("calendar-timeline-workout:" + workout.id.uuidString)
            }
        }
    }
    @ViewBuilder private var selectedDayList: some View {
        let events = (eventsByDay[selected] ?? []).filter { $0.text("occurrence_status") != "skipped" }
        if events.isEmpty && (tasksByDay[selected] ?? []).isEmpty && (personalByDay[selected] ?? []).isEmpty && (workouts.byDay[selected] ?? []).isEmpty {
            LOListCard {
                LOListRow(isLast: true) { Text("Nessun impegno").font(.subheadline).foregroundStyle(NativeDesign.secondary) }
            }
        } else {
            followingRows(selected)
        }
    }
    private func eventDetail(_ event: Record) -> String {
        var parts: [String] = []
        if !event.text("end_time").isEmpty && !event.text("start_time").isEmpty { parts.append("fino alle " + event.text("end_time")) }
        if !event.text("location").isEmpty { parts.append(event.text("location")) }
        return parts.joined(separator: " · ")
    }
    private func agendaRow(time: String, title: String, detail: String, color: Color, isLast: Bool,
                           link: (up: Bool, down: Bool) = (false, false), done: Bool = false, open: @escaping () -> Void) -> some View {
        Button(action: open) {
            // The separator starts after the time and the timeline, so it never crosses the line.
            LOListRow(isLast: isLast, leadingInset: NativeDesign.Space.large + NativeDesign.Layout.categoryWidth * 0.7 + NativeDesign.Space.medium * 2 + NativeDesign.Space.medium) {
                Text(time).font(.subheadline).monospacedDigit().foregroundStyle(NativeDesign.secondary)
                    .frame(width: NativeDesign.Layout.categoryWidth * 0.7, alignment: .leading)
                NativeTimelineMark(color: color, up: link.up, down: link.down, done: done)
                VStack(alignment: .leading, spacing: NativeDesign.Space.xxs) {
                    Text(title).font(.subheadline).foregroundStyle(.primary).lineLimit(2)
                    if !detail.isEmpty { Text(detail).font(.footnote).foregroundStyle(NativeDesign.secondary) }
                }
                Spacer(minLength: NativeDesign.Space.small)
            }
            .contentShape(Rectangle())
        }
        .buttonStyle(NativePressStyle())
        .accessibilityLabel(time + ", " + title + (detail.isEmpty ? "" : ", " + detail))
    }
    private func returnToMonth() {
        if let origin = monthReturnDay {
            selected = origin
            let month = String(origin.prefix(7))
            store.calendarMonth = month
            // Always bring the origin week back to the top: the month scroll runs
            // under the floating tab bar, so a week that is merely inside the
            // window can still sit behind the bar and not be tappable.
            ensureWindow(around: month)
            position(month: month, day: origin)
        }
        showingDay = false
    }

    private func moveDay(by offset: Int) {
        selected = CivilDate.adding(offset, to: selected)
        store.calendarMonth = String(selected.prefix(7))
    }
    private var agenda: [NativeCalendarAgendaNode] {
        let previous = CivilDate.adding(-1, to: selected)
        return NativeCalendarTimeline.agenda(events: eventsByDay[selected] ?? [], tasks: tasksByDay[selected] ?? [], shift: nil, previousShift: nil, previousEvents: eventsByDay[previous] ?? [])
    }
    private func openAgendaEntry(_ item: NativeCalendarAgendaEntry) {
        router.sheet = item.source == "event" ? .event(item.record) : .task(item.record)
    }
    private func shift(on day: String) -> ShiftKind? {
        monthDays[String(day.prefix(7))]?.first { $0.day == day }?.shift
    }
    private var selectedShift: ShiftKind? { shift(on: selected) }
    private var allDayEntries: [NativeCalendarAgendaEntry] {
        (eventsByDay[selected] ?? []).filter { $0.text("start_time").isEmpty }.map {
            NativeCalendarAgendaEntry(id: "event:" + String($0.integer("id")), record: $0, source: "event", start: 0, end: nil)
        } + (tasksByDay[selected] ?? []).filter { $0.text("scheduled_time").isEmpty }.map {
            NativeCalendarAgendaEntry(id: "task:" + String($0.integer("id")), record: $0, source: "task", start: 0, end: nil)
        }
    }
    private func allDayStrip(_ entries: [NativeCalendarAgendaEntry]) -> some View {
        VStack(alignment: .leading, spacing: NativeDesign.Space.xs) {
            Text("Tutto il giorno").font(.footnote).foregroundStyle(NativeDesign.secondary)
            ScrollView(.horizontal, showsIndicators: false) {
                HStack(spacing: NativeDesign.Space.small) {
                    ForEach(entries) { item in
                        Button { openAgendaEntry(item) } label: {
                            NativeCalendarAgendaTitle(entry: item, color: NativeCalendarEventStyle.color(for: item))
                                .lineLimit(1)
                                .frame(maxWidth: NativeDesign.Layout.allDayChipWidth, minHeight: NativeDesign.Layout.touchTarget,
                                       alignment: .leading)
                                .padding(.trailing, NativeDesign.Space.small)
                                .contentShape(Rectangle())
                        }.buttonStyle(NativePressStyle()).accessibilityLabel(item.record.text("title"))
                    }
                }
            }.accessibilityIdentifier("calendar-all-day-strip")
        }
    }
    private func patchShifts(_ changes: [String: String]) {
        for (day, raw) in changes {
            let month = String(day.prefix(7))
            for cachedMonth in NativeCalendarWindow.coveredMonths(around: month, within: Array(monthDays.keys)) {
                guard let grid = monthDays[cachedMonth] else { continue }
                monthDays[cachedMonth] = grid.map { item in
                    guard item.day == day else { return item }
                    return CalendarDayPresentation(day: item.day, label: item.label, shift: raw == "erase" ? nil : ShiftKind(rawValue: raw), eventCount: item.eventCount, isToday: item.isToday, isWeekend: item.isWeekend, isCurrentMonth: item.isCurrentMonth)
                }
            }
            if var data = monthData[month] {
                var rows = data.records("shifts").filter { $0.text("day") != day }
                if raw != "erase" { rows.append(["day": .string(day), "kind": .string(raw)]) }
                data["shifts"] = .array(rows.map(JSONValue.object)); monthData[month] = data
            }
        }
    }
    private func preferredDay(in month: String) -> String {
        if router.calendarDay.hasPrefix(month) { return router.calendarDay }
        return CivilDate.day().hasPrefix(month) ? CivilDate.day() : month + "-01"
    }
    private func ensureWindow(around month: String) {
        if let index = months.firstIndex(of: month), index >= 2 && index < months.count - 2 { return }
        let next = NativeCalendarWindow.extended(months, around: month)
        guard next != months else { return }
        let added = Set(next).subtracting(months)
        months = next
        let retained = Set(next)
        monthData = monthData.filter { retained.contains($0.key) }
        rebuildMonth(changed: added)
    }
    private func seedSnapshot() {
        let month = store.life.text("month", fallback: store.calendarMonth)
        for key in NativeCalendarWindow.coveredMonths(around: month, within: months) { monthData[key] = store.life }
    }
    private func loadMonth(_ month: String) async {
        guard !months.isEmpty else { return }
        loading = false; loadError = nil
        guard !store.isDemo, monthData[month] == nil || copiedMonths.contains(month) else { return }
        guard store.server != nil else { loadError = "Mese non disponibile offline. Collega Life OS per caricarlo."; return }
        func show(_ result: JSONValue, copy: Bool) throws {
            var data = result.object
            // A read started before a paint tap must not overwrite the local outbox.
            for pending in store.state.pending where pending.method == "paintShift" {
                try LocalLifeMutation.apply(pending.method, pending.payload, to: &data)
            }
            guard case .array? = data["events"], case .array? = data["shifts"] else { throw Message(text: "Risposta calendario non valida.") }
            let covered = Set(NativeCalendarWindow.coveredMonths(around: month, within: months))
            for key in covered { monthData[key] = data }
            if copy { copiedMonths.formUnion(covered) } else { copiedMonths.subtract(covered) }
            rebuildMonth(changed: covered)
        }
        // PERF-109 / OFFLINE-109: the month seen last time is drawn at once, then replaced by the server copy.
        if monthData[month] == nil, let copy = store.cachedRead("getLifeData", args: [.string(month)]) { try? show(copy, copy: true) }
        do {
            try await Task.sleep(nanoseconds: NativeDesign.Motion.calendarDebounce)
            loading = true
            let result = try await store.readDetailed("getLifeData", args: [.string(month)])
            try Task.checkCancellation()
            try show(result.value, copy: result.cached); loading = false
        } catch is CancellationError { }
        catch {
            guard !Task.isCancelled else { return }
            loading = false; loadError = NativeFailure.message(error)
        }
    }
    private func rebuildMonth(changed: Set<String>? = nil) {
        tasksByDay = Dictionary(grouping: store.tasks, by: { $0.text("scheduled_date") })
        var allEvents: [String: Record] = [:]
        var allShifts: [String: String] = [:]
        for month in months {
            let data = monthData[month] ?? [:]
            let source: [Record]
            if store.isDemo {
                source = store.expandedEvents(low: month + "-01", high: NativeCalendarWindow.offset(month, by: 1) + "-01", source: store.life.records("events"))
            } else { source = data.records("events").filter { $0.text("day").hasPrefix(month) } }
            for event in source { allEvents[String(event.integer("id")) + ":" + event.text("day")] = event }
            for shift in (store.isDemo ? store.life : data).records("shifts") where shift.text("day").hasPrefix(month) { allShifts[shift.text("day")] = shift.text("kind") }
        }
        // Mutations already invalidate and reseed monthData in onChange(store.life).
        // Keep a newer monthly read authoritative over the older global snapshot.
        eventsByDay = Dictionary(grouping: Array(allEvents.values).sorted { ($0.text("start_time"), $0.integer("id")) < ($1.text("start_time"), $1.integer("id")) }, by: { $0.text("day") })
        let today = CivilDate.day()
        var grids = monthDays.filter { months.contains($0.key) }
        for month in months where grids[month] == nil || changed?.contains(month) != false {
            grids[month] = CivilDate.gridDates(month).map { date in
                let day = CivilDate.day(date)
                let weekday = CivilDate.calendar.component(.weekday, from: date)
                return CalendarDayPresentation(day: day, label: CivilDate.label(date), shift: allShifts[day].flatMap(ShiftKind.init(rawValue:)), eventCount: eventsByDay[day]?.count ?? 0, isToday: day == today, isWeekend: weekday == 1 || weekday == 7, isCurrentMonth: day.hasPrefix(month))
            }
        }
        monthDays = grids
        calendarWeeks = weeks(in: grids)
    }
    private func goToToday() {
        selected = CivilDate.day()
        jumpMonth = String(selected.prefix(7))
    }
    private struct CalendarWeek: Identifiable {
        let id: String
        let month: String
        let index: Int
    }
    private func weeks(in grids: [String: [CalendarDayPresentation]]) -> [CalendarWeek] {
        months.flatMap { month in
            let days = grids[month] ?? []
            return (days.isEmpty ? [] : NativeCalendarWindow.weekIndexes(month, includeLeading: month == months.first)).map { index in
                CalendarWeek(id: "week-" + days[index * 7].day, month: month, index: index)
            }
        }
    }
    private func weekID(for day: String) -> String {
        let weekday = CivilDate.calendar.component(.weekday, from: CivilDate.date(day))
        return "week-" + CivilDate.adding(-((weekday + 5) % 7), to: day)
    }
    /// Week rows have exact heights so lazy estimates match realized rows and the
    /// anchored scroll offset is never corrected in a loop.
    private var monthLabelLine: CGFloat {
        let size = min(typeSize, .xxxLarge)
        let traits = UITraitCollection(preferredContentSizeCategory: UIContentSizeCategory(size))
        return UIFont.preferredFont(forTextStyle: .title3, compatibleWith: traits).lineHeight.rounded(.up)
    }
    private func weekGrid(_ month: String, week: Int) -> some View {
        let days = monthDays[month] ?? []
        return VStack(spacing: NativeDesign.Space.none) {
                if (0..<7).contains(where: { days[week * 7 + $0].day.hasSuffix("-01") }) {
                    HStack(spacing: CalendarMetrics92.xs) {
                        ForEach(0..<7, id: \.self) { index in
                            let day = days[week * 7 + index].day
                            Text(day.hasSuffix("-01") ? NativeCalendarWindow.monthLabel(String(day.prefix(7))) : "")
                                .font(.headline.weight(.semibold))
                                .foregroundStyle(day.hasPrefix(CivilDate.month()) ? Color.primary : NativeDesign.secondary)
                                .frame(maxWidth: .infinity)
                        }
                    }.frame(height: monthLabelLine).padding(.top, CalendarMetrics92.medium).padding(.bottom, NativeDesign.Space.small)
                    Divider()
                }
                HStack(alignment: .top, spacing: CalendarMetrics92.xs) {
                    ForEach(0..<7, id: \.self) { index in
                        let item = days[week * 7 + index]
                        let displayed = CalendarDayPresentation(day: item.day, label: item.label, shift: item.shift, eventCount: item.eventCount, isToday: item.isToday, isWeekend: item.isWeekend, isCurrentMonth: true,
                                                                personal: personalIcons[item.day] ?? [], personalCount: personalByDay[item.day]?.count ?? 0)
                            Button {
                                if !store.busy { store.calendarMonth = String(item.day.prefix(7)) }
                                selected = item.day
                                // CALENDAR-TAP-SELECT-97: a tap only selects the day; the agenda opens from «Agenda».
                                // Accessibility sizes have no Mese/Agenda switch, so there the day still opens it.
                                if !painting && typeSize.isAccessibilitySize {
                                    monthReturnDay = item.day
                                    showingDay = true
                                }
                                if painting && paintMeetings { toggleMeeting(item.day) }
                                else if painting {
                                    let old = item.shift?.rawValue ?? "erase", kind = brush
                                    Task {
                                        do {
                                            try await store.perform("paintShift", ["day": .string(item.day), "kind": .string(kind)])
                                            lastShift = (item.day, old)
                                        } catch { store.error = NativeFailure.message(error, writing: true) }
                                    }
                                }
                            } label: {
                                CalendarDayCell(item: displayed, active: item.day == selected)
                                    .equatable()
                                    .padding(.vertical, (NativeDesign.Layout.calendarMonthDayHeight - NativeDesign.Layout.calendarDayHeight) / 2)
                                    .contentShape(Rectangle())
                            }
                                .buttonStyle(NativePressStyle()).disabled(painting && (paintMeetings ? meetingsBusy : (store.busy || (!store.isDemo && monthData[month] == nil))))
                                .id(item.day).accessibilityIdentifier("calendar-day-" + item.day)
                                .accessibilityLabel(item.label + ", " + (item.shift?.title ?? "nessun turno"))
                                .accessibilityValue(item.eventCount == 1 ? "1 evento" : "\(item.eventCount) eventi")
                                .accessibilityAddTraits(item.day == selected ? .isSelected : [])

                    }
                }.frame(height: NativeDesign.Layout.calendarMonthDayHeight, alignment: .top)
                Divider()
        }.dynamicTypeSize(...DynamicTypeSize.xxxLarge)
    }
    /// Mese / Agenda (build 93 preview). Agenda opens the selected day with the next days.
    private var viewSwitch: some View {
        LOSegmented(options: [("Mese", "month"), ("Agenda", "agenda")], selection: Binding(
            get: { showingDay ? "Agenda" : "Mese" },
            set: { value in
                if value == "Agenda", !showingDay { monthReturnDay = selected; showingDay = true }
                else if value == "Mese", showingDay { returnToMonth() }
            }), identifierPrefix: "calendar-view-")
    }
    private var personalTypes: [NativeEventType] { eventDoc.active }
    private var meetingBrush: some View {
        let type = eventDoc.type(meetingType)
        let summary = meetingTypeChosen && brushReady
            ? (brushPeople + type.fields.map { NativeEventTypes.valueText($0, brushValues[$0.id]) }).filter { !$0.isEmpty }.joined(separator: " · ") : ""
        return VStack(alignment: .leading, spacing: NativeDesign.Space.small) {
            NativeEventChips(items: personalTypes.map { NativeEventChip(id: $0.id, title: $0.name, icon: $0.icon, color: $0.color) },
                             isOn: { meetingTypeChosen && $0 == meetingType }, toggle: { chooseBrushType($0) }, identifier: "paint-type-")
            if !summary.isEmpty {
                Button { showingBrushForm = true } label: {
                    Label(summary, systemImage: "pencil").font(.footnote).foregroundStyle(NativeDesign.secondary).lineLimit(1)
                        .frame(minHeight: NativeDesign.Layout.touchTarget, alignment: .leading).contentShape(Rectangle())
                }.buttonStyle(NativePressStyle()).accessibilityIdentifier("paint-preset-edit")
            }
        }.accessibilityIdentifier("paint-meetings")
    }
    private func chooseBrushType(_ id: String) {
        let again = meetingTypeChosen && meetingType == id
        meetingType = id; meetingTypeChosen = true
        if !again { brushPeople = []; brushValues = [:] }
        if NativeEventTypes.asksInput(eventDoc.type(id), entries: meetings) { if !again { brushReady = false }; showingBrushForm = true }
        else { brushReady = true }
    }
    private func loadMeetings() async {
        do {
            let r = try await NativePrivateLog.read(store); meetings = r.entries; meetingsModified = r.modified
            eventDoc = try await NativeEventTypes.read(store).doc
            if !personalTypes.contains(where: { $0.id == meetingType }) { meetingTypeChosen = false }
        } catch { if let text = NativePrivateLog.loadProblem(error) { store.error = text } }
    }
    /// The brush adds; on a day that already has the event it opens it (never deletes it).
    private func toggleMeeting(_ day: String) {
        guard meetingTypeChosen, !meetingsBusy else { return }
        guard brushReady else { showingBrushForm = true; return }
        let type = meetingType, people = brushPeople
        if let have = meetings.first(where: { $0.text("day") == day && $0.text("type", fallback: "incontro") == type
                                               && (people.isEmpty || !Set(NativeEventTypes.people($0)).isDisjoint(with: people)) }) {
            privateDay = NativePrivateDay(day: day, editID: have.text("id")); return
        }
        var entry: Record = ["id": .string(UUID().uuidString), "day": .string(day), "type": .string(type)]
        if !people.isEmpty { entry["people"] = .array(people.map(JSONValue.string)); entry["person"] = .string(people[0]) }
        let kept = brushValues.filter { key, _ in eventDoc.type(type).fields.contains { $0.id == key } }
        if !kept.isEmpty { entry["values"] = .object(kept) }
        Task { if await applyMeetings([["op": .string("add"), "entry": .object(entry)]]) { lastMeetingID = entry.text("id") } }
    }
    @discardableResult private func applyMeetings(_ ops: [Record]) async -> Bool {
        meetingsBusy = true; defer { meetingsBusy = false }
        do {
            let r = try await NativePrivateLog.apply(store, ops, current: meetings)
            meetings = r.entries; meetingsModified = r.modified
            privateDays = Set(meetings.map { $0.text("day") }); personalIcons = NativeEventTypes.dayIcons(entries: meetings, doc: eventDoc)
            personalByDay = Dictionary(grouping: meetings, by: { $0.text("day") })
            return true
        } catch { store.error = NativeFailure.message(error, writing: true); return false }
    }
    private var painting: Bool {
        get { router.calendarPainting }
        nonmutating set { router.calendarPainting = newValue }
    }
    private var canUndoPaint: Bool { paintMeetings ? lastMeetingID != nil : lastShift != nil }
    @ViewBuilder private var undoPaintButton: some View {
        if paintMeetings, let lastMeetingID {
            Button("Annulla") { Task { if await applyMeetings([["op": .string("remove"), "id": .string(lastMeetingID)]]) { self.lastMeetingID = nil } } }
                .font(.subheadline).frame(minHeight: NativeDesign.Layout.touchTarget).disabled(meetingsBusy)
        } else if !paintMeetings, let lastShift {
            Button("Annulla") { Task { await store.run("paintShift", ["day": .string(lastShift.0), "kind": .string(lastShift.1)]); if store.error == nil { self.lastShift = nil } } }
                .font(.subheadline).frame(minHeight: NativeDesign.Layout.touchTarget).disabled(store.busy)
        }
    }
    private var brushPanel: some View {
        brushPanelContent
    }
    private var brushPanelContent: some View {
        VStack(alignment: .leading, spacing: NativeDesign.Space.small) {
            // Accessibility sizes keep the build 92 header exactly (Oggi in the row below, no
            // switch): the month stays the version proven with large text; days open the agenda.
            if !typeSize.isAccessibilitySize {
                HStack(spacing: NativeDesign.Space.small) {
                    // Same visible height as the Mese/Agenda switch; the touch area stays 44 pt.
                    Button(action: goToToday) {
                        Text("Oggi").font(.subheadline.weight(.semibold)).foregroundStyle(.primary)
                            .padding(.horizontal, NativeDesign.Space.medium)
                            .frame(height: NativeDesign.Layout.compactControl)
                            .modifier(NativeGlass())
                            .frame(minHeight: NativeDesign.Layout.touchTarget)
                            .contentShape(Rectangle())
                    }
                        .buttonStyle(NativePressStyle())
                        .accessibilityIdentifier("calendar-today").disabled(store.busy)
                    viewSwitch
                }
            }
            // IPA-104 (Nas 12/12): no row of its own any more. «Annulla» sits on the right of Turni/Personali,
            // so nothing ever opens a gap above the switch; with large text «Oggi» keeps its own row.
            if typeSize.isAccessibilitySize {
                HStack(spacing: NativeDesign.Space.large) {
                    Button(action: goToToday) {
                        Text("Oggi").frame(minWidth: NativeDesign.Layout.touchTarget, minHeight: NativeDesign.Layout.touchTarget).contentShape(Rectangle())
                    }
                    .accessibilityIdentifier("calendar-today").disabled(store.busy)
                    Spacer(minLength: 0)
                }.font(.subheadline).frame(minHeight: NativeDesign.Layout.touchTarget)
            }
            if painting {
                HStack(spacing: NativeDesign.Space.small) {
                    LOSegmented(options: [("Turni", "shifts"), ("Personali", "meetings")], selection: Binding(
                        get: { paintMeetings ? "Personali" : "Turni" },
                        set: { value in paintMeetings = value == "Personali"; if paintMeetings { meetingTypeChosen = false; brushReady = false; Task { await loadMeetings() } } }), identifierPrefix: "paint-target-")
                    if canUndoPaint { undoPaintButton }
                }
            }
            if painting && paintMeetings { meetingBrush }
            else if painting {
                ScrollView(.horizontal) {
                    HStack(spacing: NativeDesign.Space.small) {
                        ForEach(ShiftKind.allCases) { kind in
                            NativeShiftBrushOption(kind: kind, brush: Binding(get: { router.calendarBrush }, set: { router.calendarBrush = $0 }))
                        }
                    }
                    .padding(.vertical, NativeDesign.Space.xs)
                }
                .fixedSize(horizontal: false, vertical: true)
                .accessibilityIdentifier("shift-brush-scroll")
            }
        }.buttonStyle(NativePressStyle()).dynamicTypeSize(...DynamicTypeSize.xxxLarge)
    }

}
private struct NativeShiftBrushOption: View {
    let kind: ShiftKind
    @Binding var brush: String
    var body: some View {
        // SHIFT-BRUSH-105 (Nas 13/12): no hours under Mattina/Pomeriggio/Notte; every option is one line like Riposo/Ferie.
        Button { brush = kind.rawValue } label: {
            HStack(spacing: NativeDesign.Space.xs) {
                if kind == .erase {
                    Image(systemName: kind.symbol).font(.footnote.weight(.semibold))
                } else {
                    Circle().fill(kind.color).frame(width: NativeDesign.Space.medium, height: NativeDesign.Space.medium)
                }
                Text(kind.title).font(.footnote.weight(.semibold)).lineLimit(1)
            }
                .padding(.horizontal, NativeDesign.Space.medium)
                .frame(minWidth: NativeDesign.Layout.touchTarget, minHeight: NativeDesign.Layout.touchTarget)
                .fixedSize(horizontal: true, vertical: false)
                .contentShape(Rectangle())
        }.buttonStyle(NativeGlassButtonStyle())
            .background { Capsule().fill(brush == kind.rawValue && kind != .erase ? kind.color.opacity(0.28) : .clear) }
            .overlay(Capsule()
                .strokeBorder(brush == kind.rawValue ? (kind == .erase ? NativeDesign.secondary : kind.color) : .clear, lineWidth: NativeDesign.Layout.selectionLine))
            .accessibilityLabel(kind.title)
            .accessibilityHint("Tocca i giorni per applicare questo turno")
            .accessibilityIdentifier("shift-brush-" + kind.rawValue).accessibilityAddTraits(brush == kind.rawValue ? .isSelected : [])
    }
}

struct CalendarDayPresentation: Equatable {
    let day: String
    let label: String
    let shift: ShiftKind?
    let eventCount: Int
    let isToday: Bool
    let isWeekend: Bool
    let isCurrentMonth: Bool
    /// EVENT-TYPES-CUSTOM-97: icons of the day's personal events ("symbol|colour"), never any text.
    var personal: [String] = []
    /// IPA-102: how many personal events the day has (icons show at most two types; the rest is «+N»).
    var personalCount = 0
}
enum NativeCalendarDayAppearance { case month, week }

struct CalendarDayCell: View, Equatable {
    @Environment(\.nativeReduceMotion) private var reduceMotion
    let item: CalendarDayPresentation
    let active: Bool
    var appearance: NativeCalendarDayAppearance = .month
    @ScaledMetric(relativeTo: .subheadline) private var numberSize = NativeDesign.Layout.calendarDayNumber
    static func == (lhs: Self, rhs: Self) -> Bool { lhs.item == rhs.item && lhs.active == rhs.active && lhs.appearance == rhs.appearance }
    @ScaledMetric(relativeTo: .title3) private var calendarNumberSize = NativeDesign.Layout.calendarDateNumber
    var body: some View {
        let color = item.shift?.color ?? NativeDesign.accent
        VStack(spacing: NativeDesign.Space.xxs) {
            if appearance == .week {
                Text(String(Int(item.day.suffix(2)) ?? 0)).font(.subheadline.weight(active || item.isToday ? .semibold : .regular)).monospacedDigit()
                    .foregroundStyle(active ? (item.shift == nil ? NativeDesign.canvas : Color.black.opacity(0.85)) : Color.primary)
                    .minimumScaleFactor(0.8).lineLimit(1).frame(width: numberSize, height: numberSize)
                    .background(active ? color : .clear, in: Circle())
                    .overlay(Circle().stroke(item.isToday && !active ? color : .clear, lineWidth: NativeDesign.Space.hairline))
            } else {
                Text(String(Int(item.day.suffix(2)) ?? 0)).font(NativeDesign.calendarNumber(size: calendarNumberSize))
                    .foregroundStyle(active ? (item.shift == nil ? NativeDesign.onAccent : Color.black) : item.isWeekend ? NativeDesign.secondary : Color.primary)
                    .minimumScaleFactor(0.8).lineLimit(1)
                    .frame(width: NativeDesign.Layout.calendarDateLine, height: NativeDesign.Layout.calendarDateLine)
                    .background(active ? color : .clear, in: Circle())
                    .overlay(Circle().strokeBorder(item.isToday && !active ? color : .clear))
            }
            Group {
                if appearance == .week {
                    NativeShiftBadge(shift: item.shift)
                } else {
                    // IPA-102, site choice A (Nas 7/12): the shift is a full bar under the number, same height in every cell.
                    Text(item.shift?.letter ?? " ").font(.caption2.weight(.bold))
                        .foregroundStyle(Color.black.opacity(0.85))
                        .frame(maxWidth: .infinity).frame(height: 18)
                        .background(item.shift.map { $0.color.opacity(item.isWeekend ? 0.76 : 1) } ?? .clear, in: RoundedRectangle(cornerRadius: NativeDesign.badgeRadius))
                        .padding(.horizontal, NativeDesign.Space.xxs)
                        .accessibilityHidden(true)
                }
            }
            if appearance == .month { markRow } else { eventDots }
        }.frame(maxWidth: .infinity)
            .frame(minHeight: NativeDesign.Layout.calendarDayHeight, alignment: appearance == .month ? .top : .center)
            .contentShape(Rectangle()).opacity(appearance != .month || item.isCurrentMonth ? 1 : 0.38)
            .animation(reduceMotion ? nil : .easeOut(duration: NativeDesign.Motion.selectionDuration), value: active)
            .animation(reduceMotion ? nil : .easeOut(duration: NativeDesign.Motion.selectionDuration), value: item.shift)
            .accessibilityAddTraits(active ? .isSelected : [])
    }

    /// IPA-102: one fixed row under the shift: personal events as coloured type icons (at most two, then «+N»),
    /// other events as dots. Same height whether empty or not, so cells line up.
    private var markRow: some View {
        let extra = max(0, item.personalCount - item.personal.prefix(2).count)
        return HStack(spacing: NativeDesign.Space.xxs) {
            if !item.personal.isEmpty { NativeEventDayIcons(icons: Array(item.personal.prefix(2))) }
            if extra > 0 { Text("+" + String(extra)).font(.caption2.weight(.semibold)).monospacedDigit().foregroundStyle(NativeDesign.secondary) }
            if item.eventCount > 0 {
                ForEach(0..<min(item.eventCount, item.personal.isEmpty ? 3 : 1), id: \.self) { _ in
                    Circle().fill(item.shift?.color ?? NativeDesign.secondary).frame(width: NativeDesign.Space.xs, height: NativeDesign.Space.xs)
                }
            }
        }
        .frame(height: 12)
        .accessibilityHidden(true)
    }
    private var eventDots: some View {
        let count = appearance == .month ? item.eventCount : min(item.eventCount, 1)
        let color = item.shift?.color ?? NativeDesign.secondary
        let dotsPerRow = 3
        return VStack(spacing: NativeDesign.Space.xxs) {
            ForEach(0..<((count + dotsPerRow - 1) / dotsPerRow), id: \.self) { row in
                HStack(spacing: NativeDesign.Space.xxs) {
                    ForEach(0..<min(dotsPerRow, count - row * dotsPerRow), id: \.self) { _ in
                        Circle().fill(color).frame(width: NativeDesign.Space.xs, height: NativeDesign.Space.xs)
                    }
                }
            }
        }
        .frame(minHeight: NativeDesign.Space.xs)
        .accessibilityHidden(true)
    }
}
extension ShiftKind {
    var color: Color { LifeOSShiftPalette.color(rawValue) }
    var symbol: String {
        switch self { case .morning: return "sunrise"; case .afternoon: return "sun.max"; case .night: return "moon"; case .rest: return "leaf"; case .holiday: return "sun.horizon"; case .erase: return "eraser" }
    }
}
struct EventEditor: View {
    let record: Record
    var body: some View { NativeActivityEditor(record: record, source: "event") }
}

/// Read-only geometry is kept outside the calendar's data projection. It never
/// writes a native scroll offset during a user gesture.
private struct NativeCalendarMonthFrames: PreferenceKey {
    static var defaultValue: [String: CGRect] = [:]
    static func reduce(value: inout [String: CGRect], nextValue: () -> [String: CGRect]) {
        value.merge(nextValue(), uniquingKeysWith: { old, new in old.union(new) })
    }
}

private struct NativeCalendarViewportHeight: PreferenceKey {
    static var defaultValue: CGFloat = 0
    static func reduce(value: inout CGFloat, nextValue: () -> CGFloat) { value = max(value, nextValue()) }
}

/// Build 92 spacing for the month grid: the week rows keep the exact heights the anchored,
/// lazily realized month scroll was proven with (large text included).
enum CalendarMetrics92 {
    static let xs: CGFloat = 4
    static let medium: CGFloat = 12
    static let inset: CGFloat = 20
}

/// How far the agenda looks ahead of the selected day.
enum NativeCalendarAgendaRange {
    static let days = 30
}


/// AGENDA-TIMELINE-2026-11-24: a small circle (filled when done) with the line to the entries above and below.
/// It reaches the row edges (the row's vertical padding) so consecutive rows form one line.
struct NativeTimelineMark: View {
    let color: Color
    let up: Bool
    let down: Bool
    let done: Bool

    var body: some View {
        VStack(spacing: NativeDesign.Space.none) {
            Rectangle().fill(up ? color.opacity(0.6) : .clear).frame(width: NativeDesign.Space.xxs).frame(maxHeight: .infinity)
            ZStack {
                Circle().fill(done ? color : NativeDesign.canvas)
                Circle().strokeBorder(color, lineWidth: NativeDesign.Space.xxs)
            }
            .frame(width: NativeDesign.Space.medium, height: NativeDesign.Space.medium)
            Rectangle().fill(down ? color.opacity(0.6) : .clear).frame(width: NativeDesign.Space.xxs).frame(maxHeight: .infinity)
        }
        .frame(width: NativeDesign.Space.medium)
        .padding(.vertical, -NativeDesign.Space.small)
        .accessibilityHidden(true)
    }
}
