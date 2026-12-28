import SwiftUI

/// One editor and one identity. Date presence determines the presentation as task or event.
struct NativeActivityEditor: View {
    @EnvironmentObject private var store: NativeStore
    @Environment(\.dismiss) private var dismiss
    let record: Record
    let source: String
    private enum Field: Hashable { case title, notes, location }
    @FocusState private var focusedField: Field?
    @State private var title = ""
    @State private var notes = ""
    @State private var location = ""
    @State private var category = "action"
    @State private var hasDate = false
    @State private var date = Date()
    @State private var hasDue = false
    @State private var due = Date()
    @State private var hasTime = false
    @State private var start = Date()
    @State private var hasEnd = false
    @State private var end = Date()
    @State private var frequency = "none"
    @State private var hasUntil = false
    @State private var until = Date()
    @State private var fromHere = false
    @State private var urgent = false
    @State private var saving = false
    @State private var failure: String?
    @State private var deleteTask = false
    @State private var choosingStart = false
    @State private var choosingDue = false
    @State private var deleteSeries = false
    @State private var identity = UUID().uuidString
    var body: some View {
        LOForm {
            Section {
                TextField("Titolo", text: $title).focused($focusedField, equals: .title).accessibilityIdentifier("activity-title")
                VStack(alignment: .leading, spacing: NativeDesign.Space.small) {
                    Text("Descrizione").font(NativeDesign.metadata).foregroundStyle(NativeDesign.secondary)
                    TextEditor(text: $notes).focused($focusedField, equals: .notes).frame(minHeight: NativeDesign.Layout.activityDescriptionHeight).accessibilityLabel("Descrizione")
                }
                HStack(alignment: .top, spacing: NativeDesign.Space.small) {
                    VStack(alignment: .leading) {
                        dateField("Inizio", enabled: $hasDate, date: $date, presented: $choosingStart)
                        if hasDate { timeField("Ora iniziale", enabled: $hasTime, value: $start) }
                    }
                    VStack(alignment: .leading) {
                        dateField("Scadenza", enabled: $hasDue, date: $due, presented: $choosingDue)
                        if hasDue || (hasDate && hasEnd) {
                            if hasDate { timeField("Ora finale", enabled: endEnabled, value: $end) }
                            else { timeField("Promemoria", enabled: $hasTime, value: $start) }
                        }
                    }
                }.id("dates")
            }.listRowBackground(NativeDesign.surface)
            Section {
                Picker("Categoria", selection: $category) {
                    ForEach(store.categories.map { DisplayRecord($0, key: "key") }) { item in Text(item.value.text("label")).tag(item.value.text("key")) }
                }
                TextField("Luogo", text: $location).focused($focusedField, equals: .location)
            }.listRowBackground(NativeDesign.surface)
            if hasDate {
                Section("Avviso evento") {
                    if #available(iOS 26.0, *) {
                        Toggle("Sveglia urgente", isOn: $urgent).disabled(store.isDemo || (!urgent && !alarmEligible))
                            .accessibilityIdentifier("activity-urgent-alarm")
                        Text(store.isDemo ? "Le sveglie non vengono programmate nella demo." : frequency != "none" ? "Disponibile per eventi senza ripetizione." : !hasTime ? "Aggiungi un orario per attivarla." : !alarmEligible ? "Scegli una data e un’ora future." : "Suona anche in silenzioso e Full immersion. Solo su questo iPhone.")
                            .font(.footnote).foregroundStyle(NativeDesign.secondary)
                    } else { Text("La sveglia urgente è disponibile da iOS 26.").font(.footnote).foregroundStyle(NativeDesign.secondary) }
                }.listRowBackground(NativeDesign.surface)
            }
            if hasDate {
                Section("Ripetizione") {
                    Picker("Frequenza", selection: $frequency) {
                        Text("Mai").tag("none"); Text("Ogni settimana").tag("weekly"); Text("Ogni mese").tag("monthly"); Text("Ogni anno").tag("yearly")
                    }
                    if frequency != "none" {
                        Toggle("Data finale", isOn: $hasUntil)
                        if hasUntil { DatePicker("Fino al", selection: $until, in: date..., displayedComponents: .date) }
                    }
                    if source == "event", record.integer("id") > 0, record.text("frequency", fallback: "none") != "none" {
                        Toggle("Modifica da questa occorrenza", isOn: $fromHere)
                        Text("Le occorrenze precedenti restano nello storico.").font(.footnote).foregroundStyle(NativeDesign.secondary)
                    }
                }.listRowBackground(NativeDesign.surface).id("repeat")
            }
            if record.integer("id") > 0, source == "task" {
                Section("Gestisci attività") {
                    Button(record.text("status") == "done" ? "Segna da fare" : "Segna completata") {
                        Task { await store.run("setTaskStatus", ["id": .int(record.integer("id")), "status": .string(NativeTaskList.completionStatus(record))]); if store.error == nil { cancelAlarmAndDismiss() } }
                    }
                    Button(NativeTaskList.section(record) == "waiting" ? "Riattiva attività" : "Metti in attesa") {
                        Task { await store.run("setTaskStatus", ["id": .int(record.integer("id")), "status": .string(NativeTaskList.section(record) == "waiting" ? "todo" : "waiting")]); if store.error == nil { cancelAlarmAndDismiss() } }
                    }
                    Button("Elimina attività", role: .destructive) { deleteTask = true }
                }.listRowBackground(NativeDesign.surface)
            }
            if record.integer("id") > 0, source == "event" {
                Section {
                    Button(record.text("occurrence_status") == "done" ? "Riapri questa occorrenza" : "Segna fatta questa occorrenza") {
                        Task { await store.run("setEventOccurrence", ["id": .int(record.integer("id")), "day": .string(record.text("day")), "status": .string(record.text("occurrence_status") == "done" ? "open" : "done"), "expectedToken": .string(record.text("occurrence_revision"))]); if store.error == nil { cancelAlarmAndDismiss() } }
                    }
                    Button("Elimina solo questa occorrenza", role: .destructive) {
                        Task { await store.run("setEventOccurrence", ["id": .int(record.integer("id")), "day": .string(record.text("day")), "status": .string("skipped"), "expectedToken": .string(record.text("occurrence_revision"))]); if store.error == nil { cancelAlarmAndDismiss() } }
                    }
                    Button("Elimina intera serie", role: .destructive) { deleteSeries = true }
                }.listRowBackground(NativeDesign.surface).id("actions")
            }
            if let failure { NativeInlineMessage(text: failure) }
        }.modifier(NativeListAppearance()).scrollDismissesKeyboard(.interactively)
            .navigationTitle(record.integer("id") != 0 ? "Modifica attività" : "Nuova attività").navigationBarTitleDisplayMode(.inline)
            .toolbar {
                ToolbarItem(placement: .cancellationAction) { NativeSheetCancel { dismiss() }.disabled(saving) }
                ToolbarItem(placement: .confirmationAction) { NativeSheetConfirm(saving: saving) { Task { await save() } }.disabled(saving || title.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty) }
            }
            .onAppear(perform: load)
            .onChange(of: hasTime) { _, enabled in if !enabled { hasEnd = false } }
        .onChange(of: fromHere) { _, value in date = CivilDate.date(value ? record.text("day") : record.text("series_day", fallback: record.text("day"))) }
            .presentationDetents([.large])
            .loSheet()
            .alert("Eliminare questa attività?", isPresented: $deleteTask) {
                Button("Annulla", role: .cancel) {}
                Button("Elimina attività", role: .destructive) { Task { await store.run("deleteTask", args: NativeLifeProof.deleteArgs(record.integer("id"),token:record.text("activity_revision"))); if store.error == nil { cancelAlarmAndDismiss() } } }
            }
            .alert("Eliminare la serie e tutti gli stati delle occorrenze?", isPresented: $deleteSeries) {
                Button("Annulla", role: .cancel) {}
                Button("Elimina serie", role: .destructive) { Task { await store.run("deleteEvent", args: NativeLifeProof.deleteArgs(record.integer("id"),token:record.text("series_revision"))); if store.error == nil { cancelAlarmAndDismiss() } } }
            }
    }
    private var endEnabled: Binding<Bool> {
        Binding(get: { hasEnd }, set: { enabled in
            hasEnd = enabled
            if enabled { hasTime = true }
        })
    }
    private var alarmEligible: Bool {
        hasDate && hasTime && frequency == "none" && (NativeUrgentAlarm.date(day: CivilDate.day(date), time: clock(start)) ?? .distantPast) > Date()
    }
    private func cancelAlarmAndDismiss() {
        do { try NativeUrgentAlarm.cancel(identity: identity, demo: store.isDemo); dismiss() }
        catch { failure = "Attività aggiornata, ma la sveglia non è stata rimossa: " + NativeFailure.message(error) }
    }
    private func dateField(_ title: String, enabled: Binding<Bool>, date: Binding<Date>, presented: Binding<Bool>) -> some View {
        VStack(alignment: .leading, spacing: NativeDesign.Space.xs) {
            Text(title).font(NativeDesign.metadata).foregroundStyle(NativeDesign.secondary)
            HStack(spacing: NativeDesign.Space.none) {
                Button {
                    focusedField = nil
                    enabled.wrappedValue = true
                    presented.wrappedValue = true
                } label: {
                    Text(enabled.wrappedValue ? NativeActivityDraft.dateLabel(date.wrappedValue) : "Aggiungi data")
                        .font(.subheadline).frame(maxWidth: .infinity, minHeight: NativeDesign.Layout.touchTarget, alignment: .leading).contentShape(Rectangle())
                }.buttonStyle(NativePressStyle()).accessibilityIdentifier("activity-date-" + title)
                if enabled.wrappedValue {
                    NativeIconButton(symbol: "xmark.circle.fill", label: "Rimuovi " + title.lowercased()) { enabled.wrappedValue = false }
                }
            }
        }.frame(maxWidth: .infinity, alignment: .leading)
        .sheet(isPresented: presented) {
            NavigationStack {
                ScrollView {
                    DatePicker(title, selection: date, displayedComponents: .date)
                        .datePickerStyle(.graphical).labelsHidden()
                        .frame(maxWidth: .infinity).padding(NativeDesign.Space.large)
                        .accessibilityIdentifier("activity-full-width-date-picker")
                }.navigationTitle(title).navigationBarTitleDisplayMode(.inline)
                    .toolbar { ToolbarItem(placement: .confirmationAction) { Button("Fine") { presented.wrappedValue = false } } }
            }.tint(NativeDesign.calendarAccent)
                .presentationDetents([.height(NativeDesign.Layout.datePickerSheetHeight), .large])
                .loSheet()
        }
    }

    private func timeField(_ title: String, enabled: Binding<Bool>, value: Binding<Date>) -> some View {
        VStack(alignment: .leading, spacing: NativeDesign.Space.xs) {
            if enabled.wrappedValue {
                HStack(spacing: NativeDesign.Space.none) {
                    DatePicker(title, selection: value, displayedComponents: .hourAndMinute).labelsHidden()
                        .accessibilityLabel(title)
                    NativeIconButton(symbol: "xmark.circle.fill", label: "Rimuovi " + title.lowercased()) { enabled.wrappedValue = false }
                }
            } else {
                Button { focusedField = nil; enabled.wrappedValue = true } label: {
                    Label(title, systemImage: "clock").font(.footnote)
                        .frame(maxWidth: .infinity, minHeight: NativeDesign.Layout.touchTarget, alignment: .leading).contentShape(Rectangle())
                }.buttonStyle(NativePressStyle())
            }
        }
    }
    private func load() {
        title = record.text("title"); notes = record.text("notes"); location = record.text("location")
        category = record.text("list_kind", fallback: "action")
        if !store.categories.contains(where: { $0.text("key") == category }) { category = store.categories.first?.text("key") ?? "action" }
        let day = source == "event" ? record.text("series_day", fallback: record.text("day")) : record.text("scheduled_date")
        hasDate = !day.isEmpty; date = CivilDate.date(day.isEmpty ? CivilDate.day() : day)
        hasDue = !record.text("due_date").isEmpty; due = CivilDate.date(record.text("due_date", fallback: CivilDate.day()))
        let time = record.text("start_time", fallback: record.text("scheduled_time"))
        hasTime = !time.isEmpty; start = clockDate(time.isEmpty ? "09:00" : time)
        hasEnd = !record.text("end_time").isEmpty; end = clockDate(record.text("end_time", fallback: "10:00"))
        frequency = record.text("frequency", fallback: "none")
        hasUntil = !record.text("until_day").isEmpty; until = CivilDate.date(record.text("until_day", fallback: CivilDate.adding(365, to: CivilDate.day())))
        if record.integer("id") != 0 { identity = record.text("activity_uid", fallback: source + ":" + String(record.integer("id"))) }
        urgent = !store.isDemo && NativeUrgentAlarm.enabled(identity: identity)
    }
    private func clockDate(_ value: String) -> Date {
        let parts = value.split(separator: ":").compactMap { Int($0) }
        return CivilDate.calendar.date(bySettingHour: parts.first ?? 9, minute: parts.last ?? 0, second: 0, of: Date()) ?? Date()
    }
    private func clock(_ value: Date) -> String { String(format: "%02d:%02d", CivilDate.calendar.component(.hour, from: value), CivilDate.calendar.component(.minute, from: value)) }
    private func save() async {
        saving = true; defer { saving = false }
        var p: Record = ["uid": .string(identity), "source": .string(source), "sourceId": .int(max(0, record.integer("id"))), "title": .string(title), "notes": .string(notes), "location": .string(location), "list_kind": .string(category), "day": hasDate ? .string(CivilDate.day(date)) : .null, "due_date": hasDue ? .string(CivilDate.day(due)) : .null, "start_time": hasDate && hasTime ? .string(clock(start)) : .null, "end_time": hasDate && hasTime && hasEnd ? .string(clock(end)) : .null, "scheduled_time": hasTime && (hasDate || hasDue) ? .string(clock(start)) : .null, "frequency": .string(frequency), "until_day": hasUntil ? .string(CivilDate.day(until)) : .null, "completed": .bool(record.text("status") == "done" || record.text("occurrence_status") == "done")]
        if record.integer("id") > 0 {p["expectedToken"] = .string(record.text(source == "event" ? "series_revision" : "activity_revision"))}
        do {
            if hasDate && hasDue && CivilDate.day(due) < CivilDate.day(date) { throw Message(text: "La scadenza deve seguire la data iniziale.") }
            if fromHere {
                guard hasDate else { throw Message(text: "Mantieni la data per separare questa occorrenza dalla serie.") }
                p["id"] = record["id"]; p["split_from"] = record["day"]
                try await store.perform("splitEventSeries", p)
            } else { try await store.perform("saveActivity", p) }
            do {
                if !store.isDemo {
                    try await NativeUrgentAlarm.set(identity: identity, enabled: urgent && hasDate && hasTime && frequency == "none", day: CivilDate.day(date), time: clock(start), title: title)
                }
            } catch { store.error = "Attività salvata. Sveglia non aggiornata: " + NativeFailure.message(error) }
            dismiss()
        } catch { failure = NativeFailure.message(error, writing: true) }
    }
}
