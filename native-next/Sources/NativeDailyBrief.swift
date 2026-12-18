import SwiftUI

struct DailyBrief: Identifiable, Equatable {
    let day: String
    let closing: Bool
    var id: String { day + (closing ? "-end" : "-start") }

    static func moment(_ now: Date, shift: ShiftKind?, previous: ShiftKind?,
                       morningEnd: Int, afternoonEnd: Int, restEnd: Int, nightEnd: Int) -> DailyBrief? {
        let calendar = CivilDate.calendar
        let minute = calendar.component(.hour, from: now) * 60 + calendar.component(.minute, from: now)
        let day = CivilDate.day(now)
        let habitDay = NativeHabitDay.day(now, previous: previous)
        if previous == .night && habitDay != day {
            guard minute >= nightEnd else { return nil }
            return DailyBrief(day: habitDay, closing: true)
        }
        if habitDay != day { return DailyBrief(day: habitDay, closing: true) }
        if previous == .night && minute < 720 { return nil }
        let end: Int
        switch shift {
        case .night:
            if minute >= 1320 { return nil }
            end = 1440
        case .morning: end = morningEnd
        case .afternoon: end = afternoonEnd
        default: end = restEnd
        }
        return DailyBrief(day: day, closing: minute >= end)
    }
}

struct NativeDailyPreferences: View {
    @AppStorage("brief.start") private var start = false
    @AppStorage("brief.end") private var end = false
    @AppStorage("brief.fun") private var fun = false
    @AppStorage("brief.limit") private var limit = 0
    var body: some View {
        Form {
            Section {
                Toggle("Primo accesso", isOn: $start)
                Toggle("Fine giornata", isOn: $end)
            } footer: {
                Text("Solo in Dashboard, una volta per riepilogo. Dopo la notte la nuova giornata appare da mezzogiorno. Nessuna notifica.")
            }
            if end {
                Section("Orario di chiusura") {
                    clock("Mattina", "brief.am", 1260, 840...1425)
                    clock("Pomeriggio", "brief.pm", 1350, 1320...1425)
                    clock("Notte, il giorno dopo", "brief.night", 375, 360...405)
                    clock("Riposo, ferie o senza turno", "brief.rest", 1350, 1080...1425)
                }
                Section {
                    Toggle("Un tocco di ironia", isOn: $fun)
                    if fun { Stepper(limit == 0 ? "Spesa esclusa" : "Soglia giornaliera \(limit) €", value: $limit, in: 0...10000, step: 5) }
                } footer: {
                    Text("La battuta su spese e calorie richiede una soglia di spesa e almeno il 25% oltre l’obiettivo calorico. Non modifica il budget.")
                }
            }
        }.navigationTitle("La mia giornata")
    }

    private func clock(_ title: String, _ key: String, _ initial: Int, _ bounds: ClosedRange<Int>) -> some View {
        BriefTime(title: title, key: key, initial: initial, bounds: bounds)
    }

    private struct BriefTime: View {
        let title: String
        @AppStorage var minutes: Int
        let bounds: ClosedRange<Int>
        init(title: String, key: String, initial: Int, bounds: ClosedRange<Int>) {
            self.title = title
            self.bounds = bounds
            _minutes = AppStorage(wrappedValue: initial, key)
        }
        var body: some View {
            Stepper(value: $minutes, in: bounds, step: 15) {
                LabeledContent(title, value: String(format: "%02d:%02d", minutes / 60, minutes % 60))
            }
        }
    }
}

struct DailyBriefPresenter: ViewModifier {
    let now: Date
    let blocked: Bool
    @EnvironmentObject private var store: NativeStore
    @EnvironmentObject private var router: NativeRouter
    @Environment(\.scenePhase) private var phase
    @ObservedObject private var alerts = NativeAlertsStore.shared
    @AppStorage("brief.start") private var start = false
    @AppStorage("brief.end") private var end = false
    @AppStorage("brief.am") private var am = 1260
    @AppStorage("brief.pm") private var pm = 1350
    @AppStorage("brief.night") private var night = 375
    @AppStorage("brief.rest") private var rest = 1350
    @AppStorage("brief.seen") private var seen = ""
    @AppStorage("brief.later") private var later = 0.0
    @State private var active: DailyBrief?

    private var candidate: DailyBrief? {
        guard start || end, phase == .active, !blocked, active == nil, !alerts.showWeekly,
              router.tab == .dashboard, router.sheet == nil, !store.busy, store.error == nil,
              !store.needsSignIn, !store.life.isEmpty, now.timeIntervalSince1970 >= later else { return nil }
        let day = CivilDate.day(now)
        guard let item = DailyBrief.moment(now, shift: store.shift(day), previous: store.shift(CivilDate.adding(-1, to: day)),
                                           morningEnd: am, afternoonEnd: pm, restEnd: rest, nightEnd: night),
              item.id != seen, (item.closing ? end : start) else { return nil }
        return item
    }

    func body(content: Content) -> some View {
        content.onChange(of: candidate, initial: true) { _, item in
            if let item { active = item }
        }
        .sheet(item: $active) { item in
            DailyBriefSheet(item: item) {
                later = Date.now.timeIntervalSince1970 + 1800
                seen = ""
                active = nil
            }
            .onAppear { seen = item.id }
            .presentationDetents([.medium, .large])
        }
    }
}

private struct DailyBriefSheet: View {
    let item: DailyBrief
    let snooze: () -> Void
    @EnvironmentObject private var store: NativeStore
    @EnvironmentObject private var health: NativeHealthStore
    @Environment(\.dismiss) private var dismiss
    @AppStorage("brief.fun") private var fun = false
    @AppStorage("brief.limit") private var limit = 0
    @AppStorage("native-hide-money") private var hidden = false
    @State private var saving: String?
    @State private var failure: String?
    @State private var completed = Set<String>()

    private struct Entry: Identifiable {
        let record: Record
        let method: String
        let subtitle: String
        var id: String { method + String(record.integer("id")) }
    }

    private var entries: [Entry] {
        var ids = Set<Int>()
        var rows = store.dashboardEvents.filter {
            $0.text("day") == item.day && ids.insert($0.integer("id")).inserted &&
            $0.text("occurrence_status", fallback: "open") == "open"
        }.sorted { $0.text("start_time") < $1.text("start_time") }
            .map { Entry(record: $0, method: "setEventOccurrence", subtitle: "Evento " + $0.text("start_time")) }
        for task in store.tasks where task.text("status") == "todo" {
            let scheduled = task.text("scheduled_date"), due = task.text("due_date")
            if scheduled == item.day || (due == item.day && scheduled <= item.day) {
                rows.append(Entry(record: task, method: "setTaskStatus", subtitle: "Attività"))
            }
        }
        if item.day == store.habitDay {
            for habit in store.todayRoutines where !habit.flag("checked") {
                rows.append(Entry(record: habit, method: "setRoutineCheck", subtitle: "Abitudine"))
            }
        }
        return rows.filter { !completed.contains($0.id) }
    }

    private var joke: String? {
        guard item.closing, fun, limit > 0, !hidden, store.financeMonth == String(item.day.prefix(7)),
              let goal = health.goalTargets?.calories, goal > 0,
              let kcal = health.calories(on: CivilDate.date(item.day)), kcal >= goal * NativeNutritionLimits.calories else { return nil }
        let spent = store.transactions.reduce(0.0) { total, row in
            row.text("date") == item.day && NativeFinanceAnalysis93.isExpense(row) ? total - row.amount("amount") : total
        }
        return spent > Double(limit) ? "Spese e calorie hanno fatto squadra. Giocavano contro di noi." : nil
    }

    var body: some View {
        let rows = entries
        NavigationStack {
            List {
                Section(CivilDate.label(item.day)) {
                    if let shift = store.shift(item.day) { LabeledContent(shift.title, value: shift.time) }
                    if let joke { Text(joke) }
                    if let failure { Text(failure).foregroundStyle(NativeDesign.danger) }
                    if rows.isEmpty {
                        Text(fun && !completed.isEmpty ? "Lista finita. I titoli di coda li scegli tu." : "Nessun altro impegno in questo riepilogo.")
                    }
                    ForEach(rows) { row in
                        HStack {
                            VStack(alignment: .leading) {
                                Text(row.record.text("title"))
                                Text(row.subtitle).font(.footnote).foregroundStyle(.secondary)
                            }
                            Spacer()
                            if saving == row.id { ProgressView() }
                            else if item.closing {
                                Button("Fatto") { finish(row) }.buttonStyle(NativePressStyle())
                                    .disabled(saving != nil || store.busy)
                            }
                        }
                    }
                }
                Button("Ricordamelo tra 30 minuti", action: snooze).disabled(saving != nil)
            }
            .navigationTitle(item.closing ? "Chiudiamo la giornata?" : "La tua giornata")
            .navigationBarTitleDisplayMode(.inline)
            .toolbar { Button("Chiudi") { dismiss() }.disabled(saving != nil) }
        }.interactiveDismissDisabled(saving != nil)
    }

    private func finish(_ row: Entry) {
        guard saving == nil else { return }
        saving = row.id
        failure = nil
        var payload: Record = ["id": .int(row.record.integer("id"))]
        if row.method != "setTaskStatus" { payload["day"] = .string(item.day) }
        if row.method == "setRoutineCheck" { payload["checked"] = .bool(true) }
        else { payload["status"] = .string("done") }
        Task {
            defer { saving = nil }
            do {
                try await store.perform(row.method, payload)
                completed.insert(row.id)
            } catch { failure = NativeFailure.message(error, writing: true) }
        }
    }
}
