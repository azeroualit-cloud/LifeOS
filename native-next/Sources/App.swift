import SwiftUI
import Combine
import UIKit

@main struct LifeOSProbe: App {
    @StateObject private var store: NativeStore
    @StateObject private var health: NativeHealthStore
    init() {
        NativeScenePrivacy.shared.start()
        var directory: URL?
        #if DEBUG
        let args = ProcessInfo.processInfo.arguments
        if args.contains("--visual-test") {
            directory = FileManager.default.temporaryDirectory.appendingPathComponent("visual-" + UUID().uuidString)
            UserDefaults.standard.set(args.contains("--dark") ? "dark" : "light", forKey: "native-theme")
            UserDefaults.standard.set(false, forKey: "native-hide-money")
        }
        #endif
        let value = directory == nil ? NativeServices.store : NativeStore(directory: directory, migrateLegacy: false)
        _health = StateObject(wrappedValue: directory == nil ? NativeServices.health : NativeHealthStore())
        #if DEBUG
        if args.contains("--expense-routing") { value.seedVisualExpenseRouting() }
        if args.contains("--activity-agenda") { value.seedVisualActivityAgenda() }
        if args.contains("--waiting-list") { value.seedVisualWaitingList() }
        if args.contains("--compact-calendar") { value.seedVisualCompactCalendar() }
        if args.contains("--off-day-habit") { value.seedVisualOffDayHabit() }
        if args.contains("--stress-content") { value.seedVisualTasks() }
        if args.contains("--stress-money") { value.seedVisualMoney() }
        if args.contains("--six-weeks") { value.calendarMonth = "2026-03" }
        if args.contains("--empty-home") { value.seedVisualHome(empty: true) }
        if args.contains("--busy-home") { value.seedVisualHome(empty: false) }
        #endif
        NativeNotifications.shared.start()
        NativeServerAlerts.register() // SERVER-ALERTS-100: background refresh of the alerts document
        _store = StateObject(wrappedValue: value)
    }
    @StateObject private var router = NativeRouter()
    var body: some Scene {
        WindowGroup {
            // DESIGN-PASS-94: running text is 15 pt (subheadline) unless a view picks one of the five sizes.
            rootContent.environmentObject(store).environmentObject(health).environmentObject(router).tint(NativeDesign.accent).toggleStyle(NativeSwitchStyle())
                .font(.subheadline)
                .environment(\.calendar, CivilDate.calendar)
                .environment(\.timeZone, CivilDate.calendar.timeZone)
                .modifier(NativeVisualTestSize()).modifier(NativeVisualTestMotion())
        }
    }
    @ViewBuilder private var rootContent: some View {
        #if DEBUG
        if ProcessInfo.processInfo.arguments.contains("--apple-health-reference-seed") { NativeAppleHealthReferenceSeed() }
        else if ProcessInfo.processInfo.arguments.contains("--widget-preview") { NativeWidgetPreview() }
        else if ProcessInfo.processInfo.arguments.contains("--signin-preview") { NavigationStack { NativeSignInScreen {} } }
        else { NativeRoot() }
        #else
        NativeRoot()
        #endif
    }
}
enum NativeTab: Int, CaseIterable, Hashable, Identifiable {
    case dashboard, tasks, health, bloom, finance, calendar
    var id: Self { self }
    var title: String {
        switch self {
        case .dashboard: return "Dashboard"
        case .tasks: return "Attività"
        case .health: return "Salute"
        case .bloom: return "Bloom"
        case .finance: return "Finanza"
        case .calendar: return "Calendario"
        }
    }
    var symbol: String {
        switch self {
        case .dashboard: return "square.grid.2x2"
        case .tasks: return "checklist"
        case .health: return "heart"
        case .bloom: return "books.vertical"
        case .finance: return "chart.pie"
        case .calendar: return "calendar"
        }
    }
}
enum NativeDashboardDestination: Hashable { case finance, calendar, bloom }
enum NativeSheet: Identifiable {
    case weight(NativeWeightTransfer?)
    case financePlan, settings, task(Record), event(Record), movement(Record), extra(Record), routines, categories, budget, recurring(Record), planning, signIn
    var id: String {
        switch self {
        case .weight(let transfer): return "weight-" + (transfer?.id.uuidString ?? "new")
        case .financePlan: return "finance-plan"; case .settings: return "settings"; case .task: return "task"; case .event: return "event"
        case .movement: return "movement"; case .extra: return "extra"; case .routines: return "routines"
        case .categories: return "categories"; case .budget: return "budget"; case .recurring: return "recurring"; case .planning: return "planning"; case .signIn: return "sign-in"
        }
    }
}
@MainActor final class NativeRouter: ObservableObject {
    @Published var tab: NativeTab = .dashboard
    @Published var dashboardPath: [NativeDashboardDestination] = []
    @Published var bloomCaptureURL: String?
    @Published var sheet: NativeSheet?
    @Published var taskCategory = "action"
    /// Habit to open straight in the habits sheet (0 = none).
    @Published var routineFocus = 0
    @Published var financeSection = "Panoramica"
    @Published var calendarDay = CivilDate.day()
    @Published var activationDate = Date()
    @Published var calendarOpensDay = false
    @Published var calendarPainting = false
    @Published var calendarBrush = "consult"
    @Published var calendarFocusRequest = UUID()
    var requestedCalendarDay: String?
    init() {
        #if DEBUG
        if ProcessInfo.processInfo.arguments.contains("--six-weeks") { requestedCalendarDay = "2026-03-01"; calendarDay = "2026-03-01" }
        #endif
    }
    func enterCalendar(today: String = CivilDate.day()) -> String {
        let day = requestedCalendarDay ?? today
        calendarOpensDay = requestedCalendarDay != nil
        requestedCalendarDay = nil; calendarDay = day; calendarFocusRequest = UUID()
        return day
    }
    func showCalendar(day: String = CivilDate.day(), opensDay: Bool = true) {
        calendarOpensDay = opensDay
        let alreadyOpen = tab == .dashboard && dashboardPath.last == .calendar
        requestedCalendarDay = alreadyOpen ? nil : day; calendarDay = day; tab = .dashboard
        dashboardPath = [.calendar]; calendarFocusRequest = UUID()
    }
    /// NAV-E-SLOT-2026-11-25: Finanza and Bloom open as a tab when they are the fifth tab,
    /// otherwise from the Dashboard.
    func open(_ destination: NativeTab) {
        guard destination == .finance || destination == .bloom, !NativeAppLayout.shared.inBar(destination) else { tab = destination; return }
        tab = .dashboard; dashboardPath = [destination == .finance ? .finance : .bloom]
    }
}
private struct NativeFinanceAlertRefreshKey: Equatable {
    let finance: Record
    let month: String
    let settingsToken: String?
    let activation: Date
}

struct NativeRoot: View {
    @ObservedObject private var alertCenter = NativeAlertsStore.shared
    @EnvironmentObject var store: NativeStore
    @EnvironmentObject var router: NativeRouter
    @Environment(\.scenePhase) private var scenePhase
    @AppStorage("native-theme") private var theme = "system"
    @State private var currentDay = CivilDate.day()
    @State private var lastHabitDay = ""
    @State private var returnedFromBackground = false
    @State private var presentingSignIn = false
    @State private var signInWaiting = false
    private func presentSignIn() { presentingSignIn = true; router.sheet = .signIn }
    /// SYNC-ON-EVENTS-2026-12-05: no periodic sync. The 30 s clock only checks the day change.
    @EnvironmentObject private var health: NativeHealthStore
    @AppStorage("native-reminders-enabled") private var remindersEnabled = false
    @ObservedObject private var layout = NativeAppLayout.shared
    var body: some View {
        nativeTabs
        .overlay(alignment: .bottom) {
            NativeOperationFeedback()
                .padding(.bottom, NativeDesign.Layout.scrollClearance)
                .allowsHitTesting(false)
        }
        .symbolVariant(.none).symbolRenderingMode(.monochrome)
        .font(NativeDesign.body)
        .environment(\.defaultMinListRowHeight, NativeDesign.Layout.touchTarget)
        .preferredColorScheme(theme == "dark" ? .dark : theme == "light" ? .light : nil)
        .sheet(item: $router.sheet, onDismiss: {
            if presentingSignIn { presentingSignIn = false; store.needsSignIn = false } // signed in, or «Annulla»: ask again at the next 401
            else if signInWaiting { signInWaiting = false; if store.needsSignIn { DispatchQueue.main.async { presentSignIn() } } }
        }) { sheet in
            NavigationStack {
                switch sheet {
                case .weight(let transfer): NativeAddWeightSheet(health: health, transfer: transfer)
                case .financePlan: NativePlanEditor()
                case .settings: NativeSettings()
                case .task(let record): TaskEditor(record: record)
                case .event(let record): EventEditor(record: record)
                case .movement(let record): MovementEditor(record: record)
                case .extra(let record): ExtraEditor(record: record)
                case .routines: RoutinesEditor()
                case .categories: CategoriesEditor()
                case .budget: BudgetDetail()
                case .recurring: NativePlansScreen()
                case .planning: PlanningEditor()
                case .signIn: NativeSignInScreen { router.sheet = nil; Task { await store.sync() } }
                }
            }.modifier(NativeVisualTestSize()).modifier(NativeVisualTestMotion())
                .loSheet()
        }
        .alert("Operazione non riuscita", isPresented: Binding(get: { store.error != nil }, set: { if !$0 { store.error = nil } })) {
            Button("OK") { store.error = nil }
        } message: { Text(store.error ?? "") }
        .task {
            if let url = NativeIntentDraft.pendingURL { route(url) }
            if NativeIntentDraft.taskTitle != nil { route(URL(string: "lifeos://task")!) }
            if NativeIntentDraft.expense != nil { route(URL(string: "lifeos://expense")!) }
            async let sync: Void = store.sync(automatic: true)
            await health.start(demo: NativeHealthLaunchPolicy.simulated)
            await sync
        }
        .onOpenURL { route($0) }
        // SIGNIN-401-108: the server no longer knows this phone (401): ask for the password here, not «reopen the app».
        .onChange(of: store.needsSignIn) { _, needed in
            guard needed, !store.isDemo else { return }
            if router.sheet == nil { presentSignIn() } else { signInWaiting = true } // never close an editor the user is filling in
        }
        .onReceive(NotificationCenter.default.publisher(for: .lifeOSRoute)) { note in
            if let url = note.object as? URL { route(url) }
        }
        .onChange(of: store.life, initial: true) { _, _ in updateReminders() }
        // FINANCE-ALERTS-2026-11-21: re-evaluated after every finance refresh (never in demo).
        .task(id: NativeFinanceAlertRefreshKey(finance: store.finance, month: store.financeMonth, settingsToken: alertCenter.revisionForEdit, activation: router.activationDate)) {
            await NativeFinanceAlerts.shared.update(finance: store.finance, transactions: store.transactions, month: store.financeMonth, enabled: !store.isDemo, store: store)
        }
        .fullScreenCover(isPresented: $alertCenter.showWeekly) { NativeWeeklyRecapHost().environmentObject(store) }
        .task(id: NativeUrgentAlarmSource(life: store.life, editing: router.sheet != nil)) {
            guard router.sheet == nil, !store.isDemo else { return }
            do { try await NativeUrgentAlarm.reconcile(life: store.life) }
            catch { if !Task.isCancelled { store.error = "Controlla le sveglie urgenti: " + error.localizedDescription } }
        }
        .onChange(of: remindersEnabled) { _, _ in updateReminders() }
        .onChange(of: store.isDemo) { _, _ in updateReminders() }
        .onChange(of: scenePhase) { _, phase in
            if phase == .background { returnedFromBackground = true; NativeArchiveWriter.shared.flush() } // PERF-109: the last copy is on disk before suspension
            if phase == .active {
                if returnedFromBackground {
                    returnedFromBackground = false; router.activationDate = Date()
                }
                currentDay = CivilDate.day(); store.rollover(); Task { await store.sync(automatic: true) }
                Task { await NativeBloomShareImport.run() } // BLOOM-SHARE-98
            }
        }
        .onReceive(Timer.publish(every: 30, on: .main, in: .common).autoconnect()) { _ in
            let day = CivilDate.day()
            let habit = store.habitDay
            if habit != lastHabitDay {
                lastHabitDay = habit
                store.objectWillChange.send()
            }
            if day != currentDay {
                currentDay = day; store.rollover()
                Task { await store.sync(automatic: true) }
            }
        }
    }
    private func updateReminders() { NativeNotifications.shared.update(life: store.life, enabled: remindersEnabled && !store.isDemo) }
    private func route(_ url: URL) {
        if let target = NativeReminderTarget(url) {
            NativeIntentDraft.pendingURL = nil
            switch target.kind {
            case .task:
                router.tab = .tasks
                if let record = store.tasks.first(where: { $0.integer("id") == target.id }) {
                    router.taskCategory = record.text("list_kind", fallback: "action")
                    router.sheet = .task(record)
                } else { store.notice = "L’attività non è più disponibile. Aggiorna i dati per verificarla." }
            case .event, .day:
                router.showCalendar(day: target.day); store.calendarMonth = String(target.day.prefix(7))
                if target.kind == .event, let record = store.events.first(where: { $0.integer("id") == target.id && $0.text("day") == target.day }) { router.sheet = .event(record) }
            }
            return
        }
        if url.scheme == "lifeos", url.host == "bloom" {
            if let raw = URLComponents(url: url, resolvingAgainstBaseURL: false)?.queryItems?.first(where: { $0.name == "url" })?.value {
                guard router.sheet == nil else { store.notice = "Chiudi la schermata aperta e riapri il link per preparare la nota Bloom."; return }
                guard let target = URL(string: raw), ["https", "http"].contains(target.scheme?.lowercased() ?? ""), target.host != nil else { store.error = "Link Bloom non valido."; return }
                router.bloomCaptureURL = raw
            }
            NativeIntentDraft.pendingURL = nil; router.open(.bloom)
            return
        }
        if url.scheme == "lifeos", url.host == "expense" { // SIRI-109
            guard let draft = NativeIntentDraft.expense else { return }
            guard router.sheet == nil else { store.notice = "Chiudi la schermata aperta per aggiungere una spesa."; return }
            NativeIntentDraft.expense = nil
            router.sheet = .movement(["type": .string("Spesa"), "description": .string(draft.name), "amount": .number(draft.amount)])
            return
        }
        if url.scheme == "lifeos", url.host == "weight", url.query != nil {
            do {
                let transfer = try NativeWeightTransfer(url: url)
                guard router.sheet == nil else { throw Message(text: "Chiudi prima la schermata aperta e riapri la pesata.") }
                router.sheet = .weight(transfer)
            } catch { store.error = error.localizedDescription }
            return
        }
        guard let route = LifeOSRoute(url) else { return }
        NativeIntentDraft.pendingURL = nil
        switch route {
        case .activities: router.tab = .tasks
        case .task:
            guard router.sheet == nil else { store.notice = "Chiudi la schermata aperta per aggiungere un’attività."; return }
            var record: Record = ["list_kind": .string(router.taskCategory)]
            if let title = NativeIntentDraft.taskTitle { record["title"] = .string(title); NativeIntentDraft.taskTitle = nil }
            router.tab = .tasks; router.sheet = .task(record)
        case .weight: router.tab = .dashboard; router.sheet = .weight(nil)
        case .calendar: router.showCalendar(opensDay: false)
        case .dashboard: router.tab = .dashboard
        }
    }
    /// The fifth tab is Finanza or Bloom (NAV-E-SLOT-2026-11-25); the other lives in the Dashboard
    /// stack, so the bar never selects it. Tapping the selected destination again returns the
    /// Dashboard to its root, as the previous bar did.
    private var tabSelection: Binding<NativeTab> {
        Binding(get: { layout.inBar(router.tab) ? router.tab : .dashboard }, set: { selected in
            if selected == router.tab, selected == .dashboard { router.dashboardPath = [] }
            #if DEBUG
            if ProcessInfo.processInfo.arguments.contains("--visual-test") {
                print("NATIVE_TAB_ACTION target=\(selected.rawValue) previous=\(router.tab.rawValue)")
            }
            #endif
            router.tab = selected
        })
    }
    /// The iOS tab bar (UI-FRAMEWORK-92): Liquid Glass, contrast, keyboard and safe
    /// areas are the system's. No screen reserves space for it.
    private var nativeTabs: some View {
        TabView(selection: tabSelection) {
            ForEach(layout.barOrder) { tab in
                tabContent(tab)
                    .tint(NativeDesign.accent)
                    .tabItem { Label(tab.title, systemImage: tab.symbol) }
                    .tag(tab)
            }
        }
        .environment(\.calendar, CivilDate.calendar)
        .environment(\.timeZone, CivilDate.calendar.timeZone)
        // TAB-ACCENT-97 (user 28/11): the selected tab icon takes the colour of its section.
        .tint(Self.tabAccent(router.tab)).toggleStyle(NativeSwitchStyle())
        .modifier(NativeVisualTestSize()).modifier(NativeVisualTestMotion())
        .sensoryFeedback(.selection, trigger: router.tab)
    }
    static func tabAccent(_ tab: NativeTab) -> Color {
        switch tab {
        case .dashboard: return NativeDesign.accent
        case .tasks: return NativeDesign.tasksTitle
        case .calendar: return NativeDesign.calendarTitle
        case .health: return NativeDesign.nutritionTitle
        case .bloom: return NativeDesign.bloomTitle
        case .finance: return NativeDesign.financeTitle
        }
    }
    @ViewBuilder private func tabContent(_ tab: NativeTab) -> some View {
        Group {
            switch tab {
            case .dashboard: dashboard
            case .tasks: tasks
            case .health: NavigationStack { NativeHealthDetail(health: health, demo: NativeHealthLaunchPolicy.simulated) }
            case .bloom: NavigationStack { NativeBloomScreen() }
            case .finance: NavigationStack { FinanceScreen() }
            case .calendar: NavigationStack { CalendarScreen() }
            }
        }
    }
    private var dashboard: some View {
        NativeDashboardStack(content: AnyView(
            DashboardScreen().toolbar { tools }.navigationTitle("Dashboard").navigationBarTitleDisplayMode(.inline)
        ))
    }
    private var tasks: some View { NavigationStack { TasksScreen().toolbar { tools }.navigationTitle("Attività").navigationBarTitleDisplayMode(.inline) } }
    @ToolbarContentBuilder private var tools: some ToolbarContent {
        if #available(iOS 26.0, *) {
            ToolbarItem(placement: .topBarTrailing) { addControl }
                .sharedBackgroundVisibility(.hidden)
            ToolbarItem(placement: .topBarLeading) { settingsControl }
                .sharedBackgroundVisibility(.hidden)
        } else {
            ToolbarItem(placement: .topBarTrailing) { addControl }
            ToolbarItem(placement: .topBarLeading) { settingsControl }
        }
    }
    private var addControl: some View {
        NativeToolbarButton(symbol: "plus", label: addLabel, action: addItem)
            .accessibilityIdentifier("primary-add")
    }
    private var settingsControl: some View {
        NativeToolbarButton(symbol: "gearshape", label: "Impostazioni") { router.sheet = .settings }
            .contextMenu { Button("Sincronizza", systemImage: "arrow.triangle.2.circlepath") { Task { await store.sync() } }.disabled(store.busy || store.syncing) }
    }
    private func addItem() {
        switch router.tab {
        case .dashboard, .finance: router.sheet = .movement([:])
        case .calendar: router.sheet = .event(["day": .string(router.calendarDay)])
        case .health: break
        case .bloom: break
        case .tasks: router.sheet = .task(["list_kind": .string(router.taskCategory)])
        }
    }
    private var addLabel: String {
        switch router.tab {
        case .dashboard, .finance: return "Aggiungi spesa"
        case .calendar: return "Aggiungi evento"
        case .health: return "Aggiungi nutrienti"
        case .bloom: return "Nuova nota"
        case .tasks: return "Aggiungi attività"
        }
    }
}
/// The cached host must own the router subscription used by its NavigationStack.
/// Observing only NativeRoot outside that host leaves external path writes stale.
private struct NativeDashboardStack: View {
    @EnvironmentObject private var router: NativeRouter
    let content: AnyView

    var body: some View {
        NavigationStack(path: $router.dashboardPath) {
            content.navigationDestination(for: NativeDashboardDestination.self) { destination in
                switch destination {
                case .finance: FinanceScreen()
                case .calendar: CalendarScreen()
                case .bloom: NativeBloomScreen()
                }
            }
        }
    }
}

struct MoneyText: View {
    let amount: Double
    var large = false
    var body: some View {
        Text(amount.euro).font(large ? .system(.largeTitle, weight: .bold) : .body)
            .modifier(NativeNumericFeedback(value: amount))
            .monospacedDigit().minimumScaleFactor(0.6).lineLimit(1)
    }
}
struct MonthControl: View {
    @EnvironmentObject var store: NativeStore
    let finance: Bool
    var body: some View {
        HStack {
            Button { Task { await store.changeMonth(-1, finance: finance) } } label: { Image(systemName: "chevron.left").frame(minWidth: NativeDesign.Layout.touchTarget, minHeight: NativeDesign.Layout.touchTarget) }.accessibilityLabel("Mese precedente")
            Spacer(); Text(CivilDate.monthTitle(finance ? store.financeMonth : store.calendarMonth)).font(.headline).accessibilityIdentifier(finance ? "finance-month" : "calendar-month")
            Spacer(); Button { Task { await store.changeMonth(1, finance: finance) } } label: { Image(systemName: "chevron.right").frame(minWidth: NativeDesign.Layout.touchTarget, minHeight: NativeDesign.Layout.touchTarget) }.accessibilityLabel("Mese successivo")
        }.buttonStyle(NativePressStyle()).disabled(store.busy)
    }
}
struct DoneButton: ToolbarContent {
    @Environment(\.dismiss) private var dismiss
    var body: some ToolbarContent { ToolbarItem(placement: .confirmationAction) { Button("Fine") { dismiss() } } }
}

struct NativeVisualTestSize: ViewModifier {
    @ViewBuilder func body(content: Content) -> some View {
        #if DEBUG
        if ProcessInfo.processInfo.arguments.contains("--large-text") { content.dynamicTypeSize(.accessibility2) }
        else { content }
        #else
        content
        #endif
    }
}

/// A local test override; normal launches retain the user's system preference.
struct NativeVisualTestMotion: ViewModifier {
    @ViewBuilder func body(content: Content) -> some View {
        #if DEBUG
        if ProcessInfo.processInfo.arguments.contains("--reduce-motion") {
            content.environment(\.nativeForceReduceMotion, true)
        } else { content }
        #else
        content
        #endif
    }
}
