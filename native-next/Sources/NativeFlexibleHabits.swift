import SwiftUI

struct NativeFlexibleDay: NativeScopedResponse {
    let day, activeDay, clientScope: String
    let habits: [Habit]
    struct Habit: Decodable, Identifiable {
        let id, name, firstDueDay, nextDueDay, token: String
        let intervalDays, daysUntil: Int
        let lastCompletedDay: String?
        let daysSince: Int?
        let completedToday: Bool
    }

    var isValid: Bool {
        day == activeDay && CivilDate.day(CivilDate.date(day)) == day && !clientScope.isEmpty &&
        Set(habits.map(\.id)).count == habits.count && habits.allSatisfy {
            UUID(uuidString: $0.id) != nil && $0.token.count == 64 && $0.token.allSatisfy(\.isHexDigit) &&
            (1...365).contains($0.intervalDays) && !$0.name.isEmpty && $0.name.utf16.count <= 100 &&
            $0.completedToday == ($0.lastCompletedDay == day) &&
            CivilDate.day(CivilDate.date($0.firstDueDay)) == $0.firstDueDay &&
            CivilDate.day(CivilDate.date($0.nextDueDay)) == $0.nextDueDay
        }
    }

    enum Action: String { case create, update, complete, undo, archive }
    func command(_ action: Action, habit: Habit?, name: String = "", interval: Int = 1, first: String = "") -> Record? {
        guard isValid, (action == .create) == (habit == nil) else { return nil }
        var body: Record = ["requestId": .string(UUID().uuidString), "day": .string(day),
                            "type": .string(action.rawValue), "id": .string(habit?.id ?? UUID().uuidString.lowercased())]
        if let habit {
            guard habits.contains(where: { $0.id == habit.id && $0.token == habit.token }),
                  action != .complete || !habit.completedToday, action != .undo || habit.completedToday else { return nil }
            body["expectedToken"] = .string(habit.token)
        }
        if action == .create || action == .update {
            let clean = name.trimmingCharacters(in: .whitespacesAndNewlines)
            guard !clean.isEmpty, clean.utf16.count <= 100, (1...365).contains(interval),
                  CivilDate.day(CivilDate.date(first)) == first,
                  habit?.lastCompletedDay == nil || habit?.firstDueDay == first else { return nil }
            body["name"] = .string(clean)
            body["intervalDays"] = .int(interval)
            body["firstDueDay"] = .string(first)
        }
        return body
    }
}

struct NativeFlexibleHabits: View {
    @EnvironmentObject private var store: NativeStore
    @Environment(\.scenePhase) private var phase
    @State private var snapshot: NativeFlexibleDay?
    @State private var editing: NativeFlexibleDay.Habit?
    @State private var archiving: NativeFlexibleDay.Habit?
    @State private var editor = false
    @State private var name = ""
    @State private var interval = 7
    @State private var first = Date()
    @State private var busy = false
    @State private var error: String?
    @State private var retry: Record?
    @State private var generation = UUID()

    var body: some View {
        List {
            if let error {
                Section {
                    Text(error)
                    if let retry { Button("Riprova la stessa modifica") { send(retry) } }
                    Button("Ricarica dal server") { Task { await load() } }
                }
            }
            if busy { ProgressView() }
            if let snapshot, retry == nil {
                Section {
                    Button("Nuova abitudine flessibile") { edit(nil, day: snapshot.day) }
                        .accessibilityIdentifier("flexible-create")
                } footer: {
                    Text("La prossima scadenza dipende dall’ultimo completamento.")
                }
                Section("Giorno attivo · " + CivilDate.label(snapshot.day)) {
                    ForEach(snapshot.habits) { habit in
                        VStack(alignment: .leading, spacing: NativeDesign.Space.small) {
                            Button(habit.name) { edit(habit, day: snapshot.day) }
                            Text("Ogni \(habit.intervalDays) giorni · Prossima \(CivilDate.label(habit.nextDueDay))")
                                .font(.subheadline)
                            if let last = habit.lastCompletedDay {
                                Text("Ultima volta " + CivilDate.label(last)).font(.caption)
                            }
                            Button(habit.completedToday ? "Annulla completamento" : "Completa") {
                                send(snapshot.command(habit.completedToday ? .undo : .complete, habit: habit))
                            }.accessibilityIdentifier("flexible-toggle-" + habit.id)
                        }.buttonStyle(.borderless)
                        .swipeActions {
                            Button("Archivia", role: .destructive) { archiving = habit }
                        }
                    }
                    if snapshot.habits.isEmpty { Text("Nessuna abitudine flessibile.") }
                }
            }
        }
        .disabled(busy)
        .navigationTitle("Abitudini flessibili")
        .task(id: store.server) { await load() }
        .onChange(of: phase) { _, value in
            if value == .active && !editor && !busy && retry == nil { Task { await load() } }
        }
        .confirmationDialog("Archiviare l’abitudine mantenendo lo storico?", isPresented: Binding(
            get: { archiving != nil }, set: { if !$0 { archiving = nil } }
        ), presenting: archiving) { item in
            Button("Archivia", role: .destructive) { send(snapshot?.command(.archive, habit: item)) }
        }
        .sheet(isPresented: $editor) {
            NavigationStack {
                Form {
                    TextField("Nome", text: $name)
                    Stepper("Ogni \(interval) giorni", value: $interval, in: 1...365)
                    DatePicker("Prima scadenza", selection: $first, displayedComponents: .date)
                        .disabled(editing?.lastCompletedDay != nil)
                        .environment(\.timeZone, CivilDate.calendar.timeZone)
                }
                .navigationTitle(editing == nil ? "Nuova abitudine" : "Modifica abitudine")
                .toolbar {
                    ToolbarItem(placement: .cancellationAction) { Button("Annulla") { editor = false } }
                    ToolbarItem(placement: .confirmationAction) {
                        Button("Salva") { let body = draft; editor = false; send(body) }.disabled(draft == nil)
                    }
                }
            }
        }
    }

    private var draft: Record? {
        snapshot?.command(editing == nil ? .create : .update, habit: editing, name: name,
                          interval: interval, first: CivilDate.day(first))
    }
    private func edit(_ item: NativeFlexibleDay.Habit?, day: String) {
        editing = item
        name = item?.name ?? ""
        interval = item?.intervalDays ?? 7
        first = CivilDate.date(item?.firstDueDay ?? day)
        editor = true
    }

    @MainActor private func load() async {
        let token = UUID()
        generation = token
        busy = true
        snapshot = nil
        error = nil
        retry = nil
        defer { if generation == token { busy = false } }
        do {
            let fresh = try await store.flexibleDay()
            if token == generation { snapshot = fresh }
        } catch {
            if token == generation { self.error = "Abitudini non disponibili. Verifica sessione e connessione." }
        }
    }

    private func send(_ body: Record?) {
        guard !busy, let body, let scope = snapshot?.clientScope else { return }
        busy = true
        let token = generation
        Task { @MainActor in
            do {
                try await store.applyFlexibleHabit(body, scope: scope)
                if generation == token { await load() }
            } catch {
                guard token == generation else { return }
                busy = false
                if let failure = error as? NativeRequestRejected, [400, 403, 409].contains(failure.status) {
                    snapshot = nil
                    retry = nil
                    self.error = "Giorno o dati cambiati. Ricarica prima di modificare."
                } else {
                    retry = body
                    self.error = "Esito non confermato. Riprova oppure controlla i dati sul server."
                }
            }
        }
    }
}
