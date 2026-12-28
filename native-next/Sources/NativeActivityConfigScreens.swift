import SwiftUI
import UserNotifications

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
                    Button("Elimina categoria e sposta le attività", role: .destructive) { Task { await store.run("deleteCategory", ["key": .string(deleting.text("key")), "destination": .string(destination), "expectedToken": .string(deleting.text("category_revision"))]); showDelete = false } }.disabled(destination.isEmpty || store.busy)
                    Button("Annulla") { showDelete = false }
                }.listRowBackground(NativeDesign.surface)
            }
        }.modifier(NativeListAppearance()).navigationTitle("Categorie").toolbar { DoneButton(); ToolbarItem(placement: .topBarLeading) { EditButton() } }
        .alert("Rinomina categoria", isPresented: $showRename) {
            TextField("Nome", text: $renameText)
            Button("Salva") { if let rename { Task { await store.run("renameCategory", ["key": .string(rename.text("key")), "label": .string(renameText), "expectedToken": .string(rename.text("category_revision"))]) } } }
            Button("Annulla", role: .cancel) { renameText = "" }
        }
    }
}
struct RoutinesEditor: View {
    @EnvironmentObject var store: NativeStore
    @EnvironmentObject var router: NativeRouter
    @State private var name = ""
    @State private var editingID = 0
    @State private var editingToken = ""
    @State private var draftRequestID = UUID().uuidString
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
                    Button("Elimina abitudine", role: .destructive) { remove(editingID,token:editingToken) }.accessibilityIdentifier("routine-delete")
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
        .loConfirmDeletion($deletingRoutine, title: "Eliminare questa abitudine?", detail: { $0.text("title") }) { remove($0.integer("id"),token:$0.text("routine_revision")) }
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
    private func remove(_ id: Int,token:String) {
        Task {
            await store.run("deleteRoutine", args: NativeLifeProof.deleteArgs(id,token:token))
            guard store.error == nil else { return }
            NativeHabitReminders.set(id, time: nil); refreshReminders()
            if editingID == id { reset() }
        }
    }
    private func edit(_ record: Record) {
        do {
            let value = try NativeRoutineSchedule(record["pendingSchedule"] ?? record["schedule"])
            editingID = record.integer("id"); editingToken=record.text("routine_revision"); draftRequestID=UUID().uuidString; name = record.text("pendingTitle",fallback:record.text("title")); mode = value.mode; interval = value.mode == "interval" ? value.intervalDays : 2; weekdays = Set(value.days); startDate = value.startDate.isEmpty ? Date() : CivilDate.date(value.startDate)
            if let time = NativeHabitReminders.time(for: editingID) { reminderTime = NativeHabitReminders.date(clock: time); reminderOn = true } else { reminderOn = false }
        } catch { store.error = NativeFailure.message(error) }
    }
    private func reset() { editingID = 0; editingToken="";draftRequestID=UUID().uuidString; name = ""; mode = "daily"; interval = 2; weekdays = []; startDate = Date(); reminderOn = false; reminderTime = NativeHabitReminders.date(clock: NativeHabitReminders.defaultTime) }
    private func save() {
        guard let schedule, !saving else { return }
        let title = name.trimmingCharacters(in: .whitespacesAndNewlines), id = editingID, previousIDs = Set(store.routines.map { $0.integer("id") })
        let wantsReminder = reminderOn, clock = NativeHabitReminders.clock(of: reminderTime)
        saving = true
        Task {
            defer { saving = false }
            do {
                var intent:Record=["id":.int(id),"title":.string(title),"schedule":schedule.value]
                if NativeLifeProof.supported(store.life) {intent["requestId"] = .string(draftRequestID);if id>0{intent["expectedToken"] = .string(editingToken)}}
                try await store.perform("saveRoutine",intent)
                let saved = store.routines.first { id == 0 ? !previousIDs.contains($0.integer("id")) && $0.text("title") == title : $0.integer("id") == id }
                guard let saved, saved.text("pendingTitle",fallback:saved.text("title")) == title, try NativeRoutineSchedule(saved["pendingSchedule"] ?? saved["schedule"]) == schedule else { throw Message(text: "Operazione inviata. Sincronizza e verifica l’abitudine prima di ripetere il salvataggio.") }
                NativeHabitReminders.set(saved.integer("id"), time: wantsReminder ? clock : nil)
                refreshReminders()
                reset()
            } catch { store.error = NativeFailure.message(error, writing: true) }
        }
    }
}
