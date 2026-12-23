import SwiftUI
import UserNotifications

/// Attività as lists (TASKS-LISTS-98): Da fare / Abitudini, one list at a time, open items with an
/// inline add row, «In attesa» visible, completed hidden; shopping lists get the cart and «Compra di nuovo».
struct TasksScreen: View {
    @EnvironmentObject var store: NativeStore
    @EnvironmentObject var router: NativeRouter
    /// A list (category) key; one list at a time (TASKS-LISTS-98).
    @State private var category = "action"
    @State private var view = "Da fare"
    @Environment(\.nativeReduceMotion) private var reduceMotion
    @State private var completedExpanded = false
    /// Order of «In attesa» chosen by dragging, per list, kept on this device (the server only orders open tasks).
    @AppStorage("lifeos-waiting-order-v1") private var waitingOrder = "{}"
    @State private var deletingTask: Record?
    @State private var newTitle = ""
    @FocusState private var adding: Bool
    /// Shopping items already emptied from the cart with "Svuota" (ids, this device only).
    @AppStorage("lifeos-cart-cleared-v1") private var cartCleared = ""
    private var categoryKeys: [String] { store.categories.map { $0.text("key") } }
    private func label(_ key: String) -> String { store.categories.first { $0.text("key") == key }?.text("label") ?? key }

    /// TASKS-LISTS-98: one list at a time, no date sections (the user never dates tasks here; dated
    /// things live in the Calendar). Open items, an inline "Aggiungi…" row, "In attesa" visible,
    /// completed items hidden. A shopping list adds the cart and "Compra di nuovo".
    private var checklist: some View {
        let snapshot = NativeTaskList.Snapshot(view == "Da fare" ? store.tasks : [], category: category)
        let open = snapshot.open.map { DisplayRecord($0) }
        let waiting = orderedWaiting(snapshot.waiting.map { DisplayRecord($0) })
        let completed = snapshot.done.map { DisplayRecord($0) }
        let shopping = isShopping(category)
        let cart = shopping ? completed.filter { inCart($0) } : []
        let again = shopping ? buyAgain(completed, open: open + waiting) : []
        return List {
            Section { header(snapshot.counts) }
                .listRowBackground(Color.clear).listRowInsets(EdgeInsets()).listRowSeparator(.hidden)
            if view == "Abitudini" {
                habits
            } else {
                Section {
                    ForEach(Array(open.enumerated()), id: \.element.id) { index, record in
                        taskRow(record.value, first: index == 0, last: false)
                    }
                    .onMove { indexes, destination in
                        var visible = open.map(\.value); visible.move(fromOffsets: indexes, toOffset: destination)
                        let ids = NativeTaskList.reorderIDs(tasks: store.tasks, category: category, visibleIDs: visible.map { $0.integer("id") })
                        Task { await store.run("reorderTasks", ["category": .string(category), "ids": .array(ids.map(JSONValue.int))]) }
                    }
                    addRow(first: open.isEmpty)
                }.listRowBackground(NativeDesign.surface)
                if !waiting.isEmpty {
                    Section {
                        ForEach(Array(waiting.enumerated()), id: \.element.id) { index, record in
                            taskRow(record.value, first: index == 0, last: index == waiting.count - 1)
                        }
                        .onMove { indexes, destination in
                            var ids = waiting.map { $0.value.integer("id") }; ids.move(fromOffsets: indexes, toOffset: destination)
                            saveWaitingOrder(ids)
                        }
                    } header: { countHeading("In attesa", count: waiting.count) }.listRowBackground(NativeDesign.surface)
                }
                if shopping && !cart.isEmpty {
                    Section {
                        ForEach(Array(cart.enumerated()), id: \.element.id) { index, record in
                            taskRow(record.value, first: index == 0, last: index == cart.count - 1)
                        }
                    } header: {
                        HStack {
                            Label("Nel carrello " + String(cart.count), systemImage: "cart").font(.subheadline)
                            Spacer()
                            Button("Svuota") { clearCart(cart.map(\.value)) }
                                .font(.subheadline.weight(.semibold)).foregroundStyle(NativeDesign.tasksTitle)
                                .frame(minHeight: NativeDesign.Layout.touchTarget)
                                .accessibilityIdentifier("task-cart-clear")
                        }
                        .foregroundStyle(NativeDesign.secondary).textCase(nil)
                        .accessibilityIdentifier("task-cart")
                    }.listRowBackground(NativeDesign.surface)
                }
                if shopping && !again.isEmpty {
                    Section {
                        againChips(again)
                            .listRowBackground(Color.clear).listRowInsets(EdgeInsets()).listRowSeparator(.hidden)
                    } header: { checklistHeading("Compra di nuovo") }.listRowBackground(NativeDesign.surface)
                }
                if !shopping && !completed.isEmpty {
                    Section {
                        if completedExpanded {
                            ForEach(Array(completed.enumerated()), id: \.element.id) { index, record in taskRow(record.value, first: index == 0, last: index == completed.count - 1) }
                        }
                    } header: { foldHeading("Completate", count: completed.count, expanded: $completedExpanded, identifier: "toggle-completed-tasks") }.listRowBackground(NativeDesign.surface)
                }
            }
        }
    }

    private func orderedWaiting(_ records: [DisplayRecord]) -> [DisplayRecord] {
        let saved = (try? JSONDecoder().decode([String: [Int]].self, from: Data(waitingOrder.utf8)))?[category] ?? []
        guard !saved.isEmpty else { return records }
        let rank = Dictionary(uniqueKeysWithValues: saved.enumerated().map { ($1, $0) })
        return records.enumerated().sorted { a, b in
            let ra = rank[a.element.value.integer("id")] ?? Int.max, rb = rank[b.element.value.integer("id")] ?? Int.max
            return ra != rb ? ra < rb : a.offset < b.offset
        }.map(\.element)
    }
    private func saveWaitingOrder(_ ids: [Int]) {
        var all = (try? JSONDecoder().decode([String: [Int]].self, from: Data(waitingOrder.utf8))) ?? [:]
        all[category] = ids
        if let data = try? JSONEncoder().encode(all), let text = String(data: data, encoding: .utf8) { waitingOrder = text }
    }
    /// A list for the supermarket, recognised by its name.
    private func isShopping(_ key: String) -> Bool {
        let name = label(key).lowercased()
        return ["spesa", "supermercato", "grocery", "shopping"].contains { name.contains($0) }
    }
    private var clearedIDs: Set<Int> { Set(cartCleared.split(separator: ",").compactMap { Int($0) }) }
    /// Ticked in the last two days and not yet emptied with "Svuota".
    private func inCart(_ record: DisplayRecord) -> Bool {
        let day = String(record.value.text("completed_at").prefix(10))
        return !clearedIDs.contains(record.value.integer("id")) && day >= CivilDate.adding(-1, to: CivilDate.day())
    }
    private func clearCart(_ records: [Record]) {
        let ids = clearedIDs.union(records.map { $0.integer("id") })
        cartCleared = ids.sorted().suffix(300).map(String.init).joined(separator: ",")
    }
    /// Bought before, not in the list now: one per name, most recent first.
    private func buyAgain(_ completed: [DisplayRecord], open: [DisplayRecord]) -> [Record] {
        let current = Set(open.map { $0.value.text("title").lowercased() })
        var seen = Set<String>()
        return completed.map(\.value).filter { !inCart(DisplayRecord($0)) }
            .sorted { $0.text("completed_at") > $1.text("completed_at") }
            .filter { let key = $0.text("title").lowercased(); return !current.contains(key) && seen.insert(key).inserted }
            .prefix(12).map { $0 }
    }
    private func againChips(_ records: [Record]) -> some View {
        LOFlowLayout(spacing: NativeDesign.Space.small) {
            ForEach(records.map { DisplayRecord($0) }) { item in
                Button {
                    let id = item.value.integer("id")
                    cartCleared = clearedIDs.subtracting([id]).sorted().map(String.init).joined(separator: ",")
                    Task { await store.run("setTaskStatus", ["id": .int(id), "status": .string("todo")]) }
                } label: {
                    // HStack, not Label: inside the List row the Label lost its text (CI screenshot 29/11).
                    HStack(spacing: NativeDesign.Space.xs) {
                        Image(systemName: "arrow.clockwise").foregroundStyle(NativeDesign.secondary)
                        Text(item.value.text("title")).lineLimit(1)
                    }
                        .font(.subheadline)
                        .foregroundStyle(Color.primary)
                        .fixedSize()
                        .padding(.horizontal, NativeDesign.Space.medium)
                        .frame(minHeight: NativeDesign.Layout.compactControl)
                        .modifier(NativeChipBackground(selected: false))
                        .frame(minHeight: NativeDesign.Layout.touchTarget)
                        .contentShape(Rectangle())
                }
                .buttonStyle(NativePressStyle())
                .disabled(store.busy)
                .accessibilityLabel("Compra di nuovo " + item.value.text("title"))
                .accessibilityIdentifier("task-again-" + String(item.value.integer("id")))
            }
        }
    }
    /// "Aggiungi…" at the end of the list: Invio saves and keeps the keyboard for the next one.
    private func addRow(first: Bool) -> some View {
        HStack(spacing: NativeDesign.Space.medium) {
            Image(systemName: "plus").font(.subheadline.weight(.semibold)).foregroundStyle(NativeDesign.tasksTitle)
                .frame(width: NativeDesign.Layout.compactControl)
            TextField("Aggiungi…", text: $newTitle)
                .focused($adding)
                .submitLabel(.next)
                .onSubmit { addTask() }
                .accessibilityIdentifier("task-quick-add")
        }
        .frame(minHeight: NativeDesign.Layout.touchTarget)
        .modifier(NativeChecklistListRow(first: first, last: true))
        .moveDisabled(true)
    }
    private func addTask() {
        let title = newTitle.trimmingCharacters(in: .whitespacesAndNewlines)
        guard !title.isEmpty else { adding = false; return }
        newTitle = ""
        adding = true
        let list = category
        Task {
            do {
                try await store.perform("saveTask", ["id": .int(0), "title": .string(title), "list_kind": .string(list), "notes": .string(""), "due_date": .null, "scheduled_date": .null, "scheduled_time": .null])
            } catch {
                if category == list && newTitle.isEmpty && !NativeFailure.uncertain(error) { newTitle = title }
                store.error = NativeFailure.message(error, writing: true)
            }
        }
    }
    /// Heading with the number of items, same look as the foldable ones but always open.
    private func countHeading(_ title: String, count: Int) -> some View {
        HStack(spacing: NativeDesign.Space.small) {
            LOSectionLabel(title: title).padding(.horizontal, -NativeDesign.Space.large)
            Spacer()
            Text(String(count)).font(.subheadline).monospacedDigit()
        }
        .foregroundStyle(NativeDesign.secondary).textCase(nil)
        .padding(.horizontal, NativeDesign.Space.large)
        .listRowInsets(EdgeInsets())
        .accessibilityElement(children: .combine)
        .accessibilityIdentifier("task-heading-" + title)
    }
    private func foldHeading(_ title: String, count: Int, expanded: Binding<Bool>, identifier: String) -> some View {
        Button {
            withAnimation(reduceMotion ? nil : NativeDesign.Motion.layout) { expanded.wrappedValue.toggle() }
        } label: {
            HStack(spacing: NativeDesign.Space.small) {
                LOSectionLabel(title: title).padding(.horizontal, -NativeDesign.Space.large)
                    .accessibilityIdentifier("task-heading-" + title)
                Spacer()
                Text(String(count)).font(.subheadline).monospacedDigit()
                Image(systemName: "chevron.down").font(.footnote.weight(.semibold))
                    .rotationEffect(.degrees(expanded.wrappedValue ? 0 : -90))
            }
            .foregroundStyle(NativeDesign.secondary).textCase(nil)
            .padding(.horizontal, NativeDesign.Space.large)
            .frame(minHeight: NativeDesign.Layout.touchTarget)
            .contentShape(Rectangle())
        }
        .buttonStyle(NativePressStyle()).listRowInsets(EdgeInsets()).accessibilityIdentifier(identifier)
        .accessibilityValue(expanded.wrappedValue ? "Aperta" : "Chiusa")
    }

    /// Da fare / Abitudini, then the lists as one row of chips with their open count and «…» to manage them.
    private func header(_ counts: [String: Int]) -> some View {
        VStack(alignment: .leading, spacing: NativeDesign.Space.small) {
            Picker("Attività", selection: $view) {
                Text("Da fare").tag("Da fare")
                Text("Abitudini").tag("Abitudini")
            }
            .pickerStyle(.segmented)
            .accessibilityIdentifier("activity-view")
            if view == "Da fare" {
                ScrollView(.horizontal, showsIndicators: false) {
                    HStack(spacing: NativeDesign.Space.small) {
                        ForEach(store.categories.map { DisplayRecord($0, key: "key") }) { item in
                            let key = item.value.text("key")
                            categoryChip(item.value.text("label"), key: key, count: counts[key, default: 0], identifier: "task-category-" + key)
                        }
                        Button { router.sheet = .categories } label: {
                            Image(systemName: "ellipsis").font(.subheadline.weight(.semibold))
                                .frame(width: NativeDesign.Layout.compactControl, height: NativeDesign.Layout.compactControl)
                                .modifier(NativeGlass())
                                .frame(width: NativeDesign.Layout.touchTarget, height: NativeDesign.Layout.touchTarget)
                                .contentShape(Rectangle())
                        }
                        .buttonStyle(NativePressStyle())
                        .accessibilityLabel("Gestisci liste")
                        .accessibilityIdentifier("task-category-manage")
                    }
                    .padding(.vertical, NativeDesign.Space.xxs)
                }
                .scrollClipDisabled()
                .accessibilityIdentifier("task-category-filter")
            }
        }
        .padding(.vertical, NativeDesign.Space.xs)
    }
    /// One list: neutral glass, the selected one filled (no accent colour, UI-LOOK-92), open count beside the name.
    private func categoryChip(_ title: String, key: String, count: Int, identifier: String) -> some View {
        let selected = category == key
        return Button { category = key } label: {
            HStack(spacing: NativeDesign.Space.xs) {
                Text(title).font(.subheadline.weight(selected ? .semibold : .regular))
                if count > 0 { Text(String(count)).font(.footnote).monospacedDigit().opacity(0.6) }
            }
                .foregroundStyle(selected ? Color(uiColor: .systemBackground) : Color.primary)
                .padding(.horizontal, NativeDesign.Space.medium)
                .frame(minHeight: NativeDesign.Layout.compactControl)
                // Selected: solid fill without glass on top (the glass washed it out to grey, 1.6:1).
                .modifier(NativeChipBackground(selected: selected))
                .frame(minHeight: NativeDesign.Layout.touchTarget)
                .contentShape(Rectangle())
        }
        .buttonStyle(NativePressStyle())
        .accessibilityAddTraits(selected ? .isSelected : [])
        .accessibilityIdentifier(identifier)
    }

    /// Abitudini: every habit with its schedule and next date; today's can be checked.
    @ViewBuilder private var habits: some View {
        let routines = store.routines
        Section {
            if routines.isEmpty {
                Text("Nessuna abitudine").foregroundStyle(NativeDesign.secondary)
                    .modifier(NativeChecklistListRow(first: true, last: false))
            }
            ForEach(Array(routines.enumerated()), id: \.offset) { index, routine in
                let due = NativeRoutineSchedule.due(routine, day: routine.text("habitDay"))
                let summary = (try? NativeRoutineSchedule(routine["schedule"]).summary) ?? ""
                NativeChecklistRow(title: routine.text("title"),
                    subtitle: [summary, NativeRoutineSchedule.nextLabel(routine, today: routine.text("habitDay"))].filter { !$0.isEmpty }.joined(separator: " · "),
                    checked: due && routine.flag("checked"), showsDisclosure: true,
                    completionIdentifier: "habit-check-\(routine.integer("id"))",
                    openIdentifier: "habit-open-\(routine.integer("id"))",
                    completionLabel: "Completa abitudine " + routine.text("title"),
                    onComplete: { if due { checkRoutine(routine) } },
                    onOpen: { router.routineFocus = routine.integer("id"); router.sheet = .routines })
                    .modifier(NativeChecklistListRow(first: index == 0, last: false))
                    .disabled(store.busy || !due)
            }
            // HABIT-ADD-ROW-105 (Nas 13/12): «Nuova abitudine» is one more row of the list (no grey band, «+» in the
            // circle column, text aligned with the habit names), not a full-width button with its own background.
            Button { router.sheet = .routines } label: {
                HStack(spacing: NativeDesign.Space.small) {
                    Image(systemName: "plus").font(LOReadingStyle.control.weight(.medium)).foregroundStyle(NativeDesign.secondary)
                        .frame(width: NativeDesign.Layout.touchTarget, height: NativeDesign.Layout.touchTarget)
                    Text("Nuova abitudine").foregroundStyle(NativeDesign.secondary)
                    Spacer(minLength: 0)
                }.frame(maxWidth: .infinity, minHeight: NativeDesign.Layout.touchTarget, alignment: .leading).contentShape(Rectangle())
            }
                .buttonStyle(.borderless)
                .modifier(NativeChecklistListRow(first: false, last: true))
                .accessibilityIdentifier("habit-add")
        } header: { checklistHeading("Abitudini") }.listRowBackground(NativeDesign.surface)
    }

    private func checkRoutine(_ record: Record) {
        Task {
            await store.run("setRoutineCheck", ["id": .int(record.integer("id")), "day": .string(record.text("habitDay")), "checked": .bool(!record.flag("checked"))])
        }
    }

    var body: some View {
        checklist
        .modifier(NativeChecklistListAppearance())
        .loConfirmDeletion($deletingTask, title: "Eliminare questa attività?", detail: { $0.text("title") }) { item in
            Task { await store.run("deleteTask", args: [.int(item.integer("id"))]) }
        }
        .listSectionSpacing(NativeDesign.Space.small)
        .scrollDismissesKeyboard(.interactively)
        .animation(reduceMotion ? nil : NativeDesign.Motion.layout, value: store.tasks)
        .onChange(of: category) { _, _ in completedExpanded = false; newTitle = "" }
        .onAppear {
            let keys = categoryKeys
            category = keys.contains(router.taskCategory) ? router.taskCategory : keys.first ?? "action"
        }
        .onChange(of: category) { _, value in router.taskCategory = value }
        .onChange(of: router.taskCategory) { _, value in
            if store.categories.contains(where: { $0.text("key") == value }) { category = value }
        }
        .onChange(of: categoryKeys) { _, keys in if !keys.contains(category) { category = keys.first ?? "action" } }
    }
    private func checklistHeading(_ title: String) -> some View {
        LOSectionLabel(title: title)
            .padding(.horizontal, -NativeDesign.Space.large)
            .accessibilityLabel(title)
            .textCase(nil).padding(.top, NativeDesign.Space.small)
            .listRowInsets(EdgeInsets(top: 0, leading: NativeDesign.Layout.screenInset, bottom: NativeDesign.Space.xs, trailing: 0))
            .accessibilityIdentifier("task-heading-" + title)
    }
    private func subtitle(_ r: Record, isEvent: Bool) -> String {
        var parts: [String] = []
        if isEvent {
            parts.append(CivilDate.label(r.text("day")) + (r.text("start_time").isEmpty ? "" : " · " + r.text("start_time")))
        } else if !r.text("notes").isEmpty { parts.append(r.text("notes")) }
        return parts.joined(separator: " · ")
    }
    private func taskRow(_ r: Record, first: Bool, last: Bool) -> some View {
        NativeChecklistRow(title: r.text("title"), subtitle: subtitle(r, isEvent: false), checked: r.text("status") == "done", dueDay: r.text("due_date"), openIdentifier: "task-open-" + String(r.integer("id")), completionLabel: "Cambia completamento " + r.text("title"), onComplete: {
            Task { await store.run("setTaskStatus", ["id": .int(r.integer("id")), "status": .string(NativeTaskList.completionStatus(r))]) }
        }, onOpen: { router.sheet = .task(r) })
        .modifier(NativeChecklistListRow(first: first, last: last)).disabled(store.busy)
        // TASKS-SWIPE-97: quick actions with a swipe; deleting asks first.
        .swipeActions(edge: .trailing, allowsFullSwipe: false) {
            Button("Elimina") { deletingTask = r }
                .tint(NativeDesign.swipeDelete).accessibilityIdentifier("task-swipe-delete-" + String(r.integer("id")))
            if r.text("status") == "waiting" {
                Button("Riattiva") { Task { await store.run("setTaskStatus", ["id": .int(r.integer("id")), "status": .string("todo")]) } }
                    .tint(NativeDesign.goalMet).accessibilityIdentifier("task-swipe-resume-" + String(r.integer("id")))
            } else if r.text("status") != "done" {
                Button("In attesa") { Task { await store.run("setTaskStatus", ["id": .int(r.integer("id")), "status": .string("waiting")]) } }
                    .tint(NativeDesign.overGoal).accessibilityIdentifier("task-swipe-wait-" + String(r.integer("id")))
            }
        }

    }
}

struct TaskEditor: View {
    let record: Record
    var body: some View { NativeActivityEditor(record: record, source: "task") }
}
struct CategoriesEditor: View {
    @EnvironmentObject var store: NativeStore
    @State private var name = ""
    @State private var rename: Record?
    @State private var renameText = ""
    @State private var adding = false
    @State private var failure: String?
    @State private var deleting: Record?
    @State private var destination = "action"
    @State private var showRename = false
    @State private var showDelete = false
    var body: some View {
        List {
            Section {
                ForEach(store.categories.map { DisplayRecord($0, key: "key") }) { item in
                    HStack { Text(item.value.text("label")); Spacer(); Button { rename = item.value; renameText = item.value.text("label"); showRename = true } label: { Image(systemName: "pencil") }.buttonStyle(.borderless) }
                        .swipeActions { Button("Elimina", role: .destructive) { deleting = item.value; destination = store.categories.first(where: { $0.text("key") != item.value.text("key") })?.text("key") ?? ""; showDelete = true }.tint(NativeDesign.swipeDelete) }
                }.onMove { offsets, to in
                    var rows = store.categories; rows.move(fromOffsets: offsets, toOffset: to)
                    Task { await store.run("reorderCategories", ["keys": .array(rows.map { .string($0.text("key")) })]) }
                }
            }.listRowBackground(NativeDesign.surface)
            Section("Nuova categoria") {
                TextField("Nome", text: $name)
                Button {
                    guard !adding else { return }
                    let submitted = name
                    adding = true
                    failure = nil
                    Task {
                        defer { adding = false }
                        do {
                            try await store.perform("addCategory", ["label": .string(submitted)])
                            if name == submitted { name = "" }
                        } catch { failure = NativeFailure.message(error, writing: true) }
                    }
                } label: {
                    if adding { ProgressView("Aggiunta in corso") }
                    else { Text("Aggiungi") }
                }.disabled(adding || name.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty || store.busy)
                if let failure { Text(failure).font(.footnote) }
            }.listRowBackground(NativeDesign.surface)
            if showDelete, let deleting {
                Section("Conserva le attività") {
                    Picker("Sposta in", selection: $destination) { ForEach(store.categories.filter { $0.text("key") != deleting.text("key") }.map { DisplayRecord($0, key: "key") }) { item in Text(item.value.text("label")).tag(item.value.text("key")) } }
                    Button("Elimina categoria e sposta le attività", role: .destructive) { Task { await store.run("deleteCategory", ["key": .string(deleting.text("key")), "destination": .string(destination)]); showDelete = false } }.disabled(destination.isEmpty || store.busy)
                    Button("Annulla") { showDelete = false }
                }.listRowBackground(NativeDesign.surface)
            }
        }.modifier(NativeListAppearance()).navigationTitle("Categorie").toolbar { DoneButton(); ToolbarItem(placement: .topBarLeading) { EditButton() } }
        .alert("Rinomina categoria", isPresented: $showRename) {
            TextField("Nome", text: $renameText)
            Button("Salva") { if let rename { Task { await store.run("renameCategory", ["key": .string(rename.text("key")), "label": .string(renameText)]) } } }
            Button("Annulla", role: .cancel) { renameText = "" }
        }
    }
}
struct RoutinesEditor: View {
    @EnvironmentObject var store: NativeStore
    @EnvironmentObject var router: NativeRouter
    @State private var name = ""
    @State private var editingID = 0
    @State private var mode = "daily"
    @State private var interval = 2
    @State private var weekdays: Set<Int> = []
    @State private var startDate = Date()
    @State private var saving = false
    @State private var reminderOn = false
    @State private var reminderTime = NativeHabitReminders.date(clock: NativeHabitReminders.defaultTime)
    @State private var deletingRoutine: Record?
    @State private var reminders = NativeHabitReminders.all()
    private var supported: Bool { store.isDemo || store.life.integer("routineScheduleVersion") == 1 }
    private var schedule: NativeRoutineSchedule? { try? NativeRoutineSchedule(.object(["mode": .string(mode), "intervalDays": .int(interval), "weekdays": .array(weekdays.sorted().map(JSONValue.int)), "startDate": .string(mode == "daily" ? "" : CivilDate.day(startDate))])) }
    var body: some View {
        LOForm {
            // The form comes first: tapping a habit (here or on the dashboard) edits it right at the top.
            Section {
                TextField("Nome", text: $name).accessibilityIdentifier("routine-name")
                VStack(alignment: .leading, spacing: NativeDesign.Space.small) {
                    Text("Ripetizione").font(.footnote).foregroundStyle(NativeDesign.secondary)
                    LOSegmented(options: [("Ogni giorno", "daily"), ("Ogni N giorni", "interval"), ("Giorni", "weekdays")], selection: Binding(
                        get: { mode == "daily" ? "Ogni giorno" : mode == "interval" ? "Ogni N giorni" : "Giorni" },
                        set: { mode = $0 == "Ogni giorno" ? "daily" : $0 == "Ogni N giorni" ? "interval" : "weekdays" }),
                        identifierPrefix: "routine-repeat-")
                }
                if mode == "interval" { Stepper("Ogni \(interval) \(interval == 1 ? "giorno" : "giorni")", value: $interval, in: 1...365).accessibilityIdentifier("routine-interval") }
                if mode == "weekdays" {
                    HStack(spacing: NativeDesign.Space.xs) {
                        ForEach(1...7, id: \.self) { day in
                            let on = weekdays.contains(day)
                            Button { if on { weekdays.remove(day) } else { weekdays.insert(day) } } label: {
                                Text(["L", "M", "M", "G", "V", "S", "D"][day - 1]).font(.subheadline.weight(.semibold))
                                    .foregroundStyle(on ? NativeDesign.onAccent : Color.primary)
                                    .frame(width: NativeDesign.Layout.touchTarget, height: NativeDesign.Layout.touchTarget)
                                    .background { Circle().fill(on ? NativeDesign.accent : NativeDesign.barTrack) }
                                    .contentShape(Circle())
                            }
                            .buttonStyle(NativePressStyle())
                            .frame(maxWidth: .infinity)
                            .accessibilityLabel(NativeRoutineSchedule.weekdays[day - 1])
                            .accessibilityAddTraits(on ? .isSelected : [])
                            .accessibilityIdentifier("routine-weekday-\(day)")
                        }
                    }
                }
                if mode != "daily" { DatePicker("Data di inizio", selection: $startDate, displayedComponents: .date).accessibilityIdentifier("routine-start") }
                Toggle(isOn: $reminderOn) { Label("Notifica", systemImage: "bell") }.accessibilityIdentifier("routine-reminder")
                if reminderOn {
                    DatePicker("Orario", selection: $reminderTime, displayedComponents: .hourAndMinute).accessibilityIdentifier("routine-reminder-time")
                    Text("Arriva solo nei giorni previsti e solo se non l’hai ancora fatta.").font(.footnote).foregroundStyle(NativeDesign.secondary)
                }
                if !supported { Text("Aggiorna il Worker collegato per programmare le abitudini.").foregroundStyle(NativeDesign.warning) }
                Button(action: save) { NativeSaveLabel(saving: saving) }.disabled(!supported || schedule == nil || name.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty || name.count > 60).accessibilityIdentifier("routine-save")
                if editingID != 0 {
                    Button("Elimina abitudine", role: .destructive) { remove(editingID) }.accessibilityIdentifier("routine-delete")
                    Button("Nuova abitudine invece") { reset() }.accessibilityIdentifier("routine-new")
                }
            } header: { Text(editingID == 0 ? "Nuova abitudine" : "Modifica abitudine") }.listRowBackground(NativeDesign.surface)
            Section("Le tue abitudini") {
                ForEach(store.routines.map { DisplayRecord($0) }) { item in
                    let id = item.value.integer("id")
                    Button { edit(item.value) } label: {
                        HStack(spacing: NativeDesign.Space.small) {
                            VStack(alignment: .leading, spacing: NativeDesign.Space.xs) {
                                Text(item.value.text("title")).foregroundStyle(Color.primary)
                                Text((try? NativeRoutineSchedule(item.value["schedule"]).summary) ?? "Programmazione non valida").font(.footnote).foregroundStyle(NativeDesign.secondary)
                                Text(NativeRoutineSchedule.nextLabel(item.value, today: item.value.text("habitDay"))).font(.footnote).foregroundStyle(NativeDesign.secondary)
                                    .accessibilityIdentifier("routine-next-\(id)")
                            }
                            Spacer(minLength: 0)
                            if let time = reminders[id] { Label(time, systemImage: "bell").font(.footnote).foregroundStyle(NativeDesign.secondary) }
                            Image(systemName: editingID == id ? "pencil.circle.fill" : "chevron.right").font(.footnote).foregroundStyle(NativeDesign.secondary)
                        }
                    }.accessibilityIdentifier("routine-edit-\(id)")
                        .swipeActions(allowsFullSwipe: false) { Button("Elimina") { deletingRoutine = item.value }.tint(NativeDesign.swipeDelete) }
                }
            }.listRowBackground(NativeDesign.surface)
            Text("La dashboard mostra le abitudini previste oggi. Gli intervalli si contano dalla data di inizio, anche se salti un completamento. Ogni data ha i propri completamenti.").font(.footnote).foregroundStyle(NativeDesign.secondary)
        }.disabled(saving || store.busy).modifier(NativeListAppearance()).navigationTitle("Abitudini").toolbar { DoneButton() }
        .loConfirmDeletion($deletingRoutine, title: "Eliminare questa abitudine?", detail: { $0.text("title") }) { remove($0.integer("id")) }
        .onAppear {
            let focus = router.routineFocus; router.routineFocus = 0
            if focus != 0, let record = store.routines.first(where: { $0.integer("id") == focus }) { edit(record) }
        }
        .onChange(of: reminderOn) { _, on in if on { Task { await allowNotifications() } } }
    }
    private func allowNotifications() async {
        let center = UNUserNotificationCenter.current()
        let status = await center.notificationSettings().authorizationStatus
        var granted = status == .authorized || status == .provisional
        if status == .notDetermined { granted = (try? await center.requestAuthorization(options: [.alert, .sound, .badge])) ?? false }
        if granted { UserDefaults.standard.set(true, forKey: "native-reminders-enabled") } else {
            reminderOn = false
            store.error = "Le notifiche sono disattivate per LifeOS. Attivale da Impostazioni di iPhone."
        }
    }
    private func refreshReminders() {
        reminders = NativeHabitReminders.all()
        NativeNotifications.shared.update(life: store.life, enabled: UserDefaults.standard.bool(forKey: "native-reminders-enabled") && !store.isDemo)
    }
    private func remove(_ id: Int) {
        Task {
            await store.run("deleteRoutine", args: [.int(id)])
            guard store.error == nil else { return }
            NativeHabitReminders.set(id, time: nil); refreshReminders()
            if editingID == id { reset() }
        }
    }
    private func edit(_ record: Record) {
        do {
            let value = try NativeRoutineSchedule(record["schedule"])
            editingID = record.integer("id"); name = record.text("title"); mode = value.mode; interval = value.mode == "interval" ? value.intervalDays : 2; weekdays = Set(value.days); startDate = value.startDate.isEmpty ? Date() : CivilDate.date(value.startDate)
            if let time = NativeHabitReminders.time(for: editingID) { reminderTime = NativeHabitReminders.date(clock: time); reminderOn = true } else { reminderOn = false }
        } catch { store.error = NativeFailure.message(error) }
    }
    private func reset() { editingID = 0; name = ""; mode = "daily"; interval = 2; weekdays = []; startDate = Date(); reminderOn = false; reminderTime = NativeHabitReminders.date(clock: NativeHabitReminders.defaultTime) }
    private func save() {
        guard let schedule, !saving else { return }
        let title = name.trimmingCharacters(in: .whitespacesAndNewlines), id = editingID, previousIDs = Set(store.routines.map { $0.integer("id") })
        let wantsReminder = reminderOn, clock = NativeHabitReminders.clock(of: reminderTime)
        saving = true
        Task {
            defer { saving = false }
            do {
                try await store.perform("saveRoutine", ["id": .int(id), "title": .string(title), "schedule": schedule.value])
                let saved = store.routines.first { id == 0 ? !previousIDs.contains($0.integer("id")) && $0.text("title") == title : $0.integer("id") == id }
                guard let saved, saved.text("title") == title, try NativeRoutineSchedule(saved["schedule"]) == schedule else { throw Message(text: "Operazione inviata. Sincronizza e verifica l’abitudine prima di ripetere il salvataggio.") }
                NativeHabitReminders.set(saved.integer("id"), time: wantsReminder ? clock : nil)
                refreshReminders()
                reset()
            } catch { store.error = NativeFailure.message(error, writing: true) }
        }
    }
}

private struct NativeChipBackground: ViewModifier {
    let selected: Bool
    @ViewBuilder func body(content: Content) -> some View {
        if selected { content.background(Capsule().fill(Color.primary)) } else { content.modifier(NativeGlass()) }
    }
}
