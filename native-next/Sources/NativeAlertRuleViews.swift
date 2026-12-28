import SwiftUI
import UserNotifications

// MARK: - Screen

struct NativeAlertsScreen: View {
    @EnvironmentObject private var store: NativeStore
    @ObservedObject private var center = NativeAlertsStore.shared
    @State private var editing: Record?
    @State private var resolvingConflict = false

    private func binding(_ id: String) -> Binding<Bool> {
        Binding(get: { center.rules.first { $0.text("id") == id }?["enabled"]?.bool != false },
                set: { on in Task {
                    guard var rule = center.rules.first(where: { $0.text("id") == id }) else { return }
                    rule["enabled"] = .bool(on)
                    await center.upsert(store, rule)
                } })
    }
    private var weekly: Binding<Bool> {
        Binding(get: { center.doc.record("weekly")["enabled"]?.bool != false },
                set: { on in Task { await center.save(store) { $0["weekly"] = .object(["enabled": .bool(on)]) } } })
    }
    private func quiet(_ key: String, _ fallback: String) -> Binding<Date> {
        Binding(get: { NativeHubPlan.moment(CivilDate.day(), center.doc.record("quiet").text(key, fallback: fallback)) ?? Date() },
                set: { date in
                    let text = NativeAlertsDoc.clock(date)
                    Task { await center.save(store) { doc in var quiet = doc.record("quiet"); quiet[key] = .string(text); doc["quiet"] = .object(quiet) } }
                })
    }

    var body: some View {
        List {
            let bad = center.checks.filter { !$0.ok }
            if !bad.isEmpty {
                Section {
                    Label { VStack(alignment: .leading) {
                        Text(bad.count > 1 ? String(bad.count) + " problemi" : bad[0].label + ": " + bad[0].detail).font(.subheadline.weight(.semibold))
                        if bad.count > 1 { Text(bad.map { $0.label + ": " + $0.detail }.joined(separator: " · ")).font(.footnote).foregroundStyle(NativeDesign.secondary) }
                    } } icon: { Image(systemName: "waveform.path.ecg").foregroundStyle(NativeDesign.overGoal) }
                }
                .listRowBackground(NativeDesign.overGoal.opacity(0.14))
                .accessibilityIdentifier("alerts-system-banner")
            }
            ForEach(NativeAlertType.Area.allCases, id: \.self) { area in
                let rules = center.rules.filter { NativeAlertType.of($0.text("type"))?.area == area }
                if !rules.isEmpty {
                    Section(area.rawValue) {
                        ForEach(rules.map { $0.text("id") }, id: \.self) { id in if let rule = rules.first(where: { $0.text("id") == id }) { row(rule) } }
                    }
                }
            }
            Section("Riepilogo") {
                Toggle(isOn: weekly) {
                    VStack(alignment: .leading, spacing: NativeDesign.Space.xxs) {
                        Text("La tua settimana")
                        Text("Lunedì, alla prima apertura").font(.footnote).foregroundStyle(NativeDesign.secondary)
                    }
                }.accessibilityIdentifier("alerts-weekly")
                Button("Vedi l'ultimo") { center.showWeekly = true }.accessibilityIdentifier("alerts-weekly-open")
            }
            Section("Limiti") {
                DatePicker("Silenzio dalle", selection: quiet("from", "22:00"), displayedComponents: .hourAndMinute)
                DatePicker("Silenzio alle", selection: quiet("to", "07:00"), displayedComponents: .hourAndMinute)
                Stepper(value: Binding(get: { max(1, center.doc.integer("maxPerDay") == 0 ? 6 : center.doc.integer("maxPerDay")) },
                                       set: { value in Task { await center.save(store) { $0["maxPerDay"] = .number(Double(min(20, max(1, value)))) } } }), in: 1...20) {
                    LabeledContent("Al massimo al giorno", value: String(center.doc.integer("maxPerDay") == 0 ? 6 : center.doc.integer("maxPerDay")))
                }
            }
            Section("Stato del sistema") {
                if center.checks.isEmpty { Text("In attesa del primo controllo").foregroundStyle(NativeDesign.secondary) }
                ForEach(center.checks) { check in
                    HStack(spacing: NativeDesign.Space.small) {
                        Circle().fill(check.ok ? NativeDesign.goalMet : NativeDesign.overGoal).frame(width: NativeDesign.Space.small, height: NativeDesign.Space.small).accessibilityHidden(true)
                        Text(check.label)
                        Spacer()
                        Text(check.detail).font(.footnote).foregroundStyle(check.ok ? NativeDesign.secondary : NativeDesign.overGoal)
                    }.accessibilityElement(children: .combine)
                }
            }
            if !center.log.isEmpty {
                Section("Arrivati") {
                    ForEach(Array(center.log.prefix(5).enumerated()), id: \.offset) { _, item in
                        VStack(alignment: .leading, spacing: NativeDesign.Space.xxs) {
                            Text(item.text("title"))
                            Text(item.text("body")).font(.footnote).foregroundStyle(NativeDesign.secondary)
                        }
                    }
                }
            }
            if let error = center.error {
                Section {
                    Text(error).font(.footnote).foregroundStyle(NativeDesign.overGoal)
                    if center.hasConflict { Button("Risolvi conflitto") { resolvingConflict = true } }
                }
            }
        }
        .listStyle(.insetGrouped)
        .scrollContentBackground(.hidden)
        .background(NativeDesign.canvas)
        .confirmationDialog("Quali regole mantenere?", isPresented: $resolvingConflict, titleVisibility: .visible) {
            Button("Mantieni le modifiche locali", role: .destructive) { Task { await center.resolve(store, keepLocal: true) } }
            Button("Usa le regole del sito", role: .destructive) { Task { await center.resolve(store, keepLocal: false) } }
            Button("Annulla", role: .cancel) {}
        } message: { Text("Rimane attiva la versione confermata dal sito finche non scegli.") }
        .navigationTitle("Avvisi").navigationBarTitleDisplayMode(.large)
        .toolbar {
            ToolbarItem(placement: .primaryAction) {
                Button { editing = ["id": .string(""), "type": .string("categoryOver"), "enabled": .bool(true), "time": .string("19:00"), "delivery": .string("sound"), "params": .object([:])] } label: { Image(systemName: "plus") }
                    .accessibilityLabel("Nuovo avviso").accessibilityIdentifier("alerts-new")
            }
        }
        .sheet(item: Binding(get: { editing.map(NativeAlertDraftBox.init) }, set: { editing = $0?.rule })) { box in
            NativeAlertEditor(rule: box.rule).environmentObject(store)
        }
        .task {
            await center.loadLog(store)
            _ = try? await UNUserNotificationCenter.current().requestAuthorization(options: [.alert, .sound])
        }
        .accessibilityIdentifier("alerts-screen")
    }

    private func row(_ rule: Record) -> some View {
        let type = NativeAlertType.of(rule.text("type"))!
        let on = rule["enabled"]?.bool != false
        let sourceToken = center.revisionForEdit
        return HStack(spacing: NativeDesign.Space.medium) {
            Button { editing = rule } label: {
                HStack(spacing: NativeDesign.Space.medium) {
                    NativeAlertTile(type: type)
                    VStack(alignment: .leading, spacing: NativeDesign.Space.xxs) {
                        Text(rule.text("name", fallback: type.label)).foregroundStyle(Color.primary)
                        Text(NativeAlertType.detail(rule)).font(.footnote).foregroundStyle(NativeDesign.secondary).lineLimit(1)
                    }
                    .frame(maxWidth: .infinity, alignment: .leading)
                }
                .contentShape(Rectangle())
                .opacity(on ? 1 : 0.45)
            }
            .buttonStyle(NativePressStyle())
            .accessibilityIdentifier("alerts-rule-" + rule.text("id"))
            Toggle(rule.text("name"), isOn: binding(rule.text("id"))).labelsHidden().accessibilityIdentifier("alerts-switch-" + rule.text("id"))
        }
        .swipeActions {
            Button(role: .destructive) { Task { await center.delete(store, id: rule.text("id"), basedOn: sourceToken) } } label: { Label("Elimina", systemImage: "trash") }
        }
    }
}

struct NativeAlertTile: View {
    let type: NativeAlertType
    var body: some View {
        Image(systemName: type.symbol).font(.subheadline).foregroundStyle(type.color)
            .frame(width: NativeDesign.Layout.iconTile, height: NativeDesign.Layout.iconTile)
            .loTileSurface(type.color.opacity(0.16))
            .accessibilityHidden(true)
    }
}

struct NativeAlertDraftBox: Identifiable { let rule: Record; var id: String { rule.text("id", fallback: "new") } }

// MARK: - Editor

struct NativeAlertEditor: View {
    @AppStorage("native-hide-money") private var conceal110 = false
    private var sample110: String {
        guard type.area == .finance else { return type.sample(preview) }
        guard !conceal110 else { return "Importi nascosti" }
        if let message = NativeRecurringAlertSnapshot.previewMessage(ruleType: type.key) { return message }
        guard store.financeMonth == CivilDate.month(), !store.summary.isEmpty else { return "Apri il mese corrente in Finanza per vedere i dati." }
        let context = NativeHubContext(store: store, health: NativeServices.health)
        switch type.key {
        case "budgetBelow": return context.remaining.map { "Residuo " + $0.euro + " / avviso sotto " + preview.amount("amount").euro } ?? "Residuo non disponibile"
        case "dailyBudget": return context.daily.map { "Oggi " + $0.euro } ?? "Budget non disponibile"
        case "categoryOver": return preview.text("category") + " " + (context.categorySpend[preview.text("category")] ?? 0).euro + " / oltre " + preview.amount("amount").euro
        default:
            let settings = NativeFinanceAlertRules.settings(["type": .string(type.key), "params": .object(preview)])
            let results = NativeFinanceAlertRules.candidates(finance: store.finance, transactions: store.transactions, settings: settings, month: store.financeMonth)
            return results.first.map { $0.title + " " + $0.body } ?? "Nessun superamento rilevato nei dati disponibili."
        }
    }
    @EnvironmentObject private var store: NativeStore
    @Environment(\.dismiss) private var dismiss
    @State private var rule: Record
    @State private var sourceToken = NativeAlertsStore.shared.revisionForEdit
    @State private var confirmDelete = false
    private let isNew: Bool
    private let originalType: String

    init(rule: Record) {
        _rule = State(initialValue: rule)
        isNew = rule.text("id").isEmpty
        originalType = rule.text("type")
    }
    private var type: NativeAlertType { NativeAlertType.of(rule.text("type")) ?? NativeAlertType.all[0] }
    private var params: Record { rule.record("params") }
    private func set(_ key: String, _ value: JSONValue) { var p = params; p[key] = value; rule["params"] = .object(p) }
    private func value(_ field: NativeAlertType.Field) -> JSONValue { params[field.key] ?? field.initial }

    private var typeBinding: Binding<String> {
        Binding(get: { rule.text("type") }, set: { next in
            let keepName = !rule.text("name").isEmpty && rule.text("name") != type.label
            rule["type"] = .string(next)
            if !keepName { rule["name"] = .string(NativeAlertType.of(next)?.label ?? "") }
            if next != originalType { rule["params"] = .object([:]) }
        })
    }
    private var name: Binding<String> { Binding(get: { rule.text("name", fallback: type.label) }, set: { rule["name"] = .string($0) }) }
    private var time: Binding<Date> {
        Binding(get: { NativeHubPlan.moment(CivilDate.day(), rule.text("time", fallback: "09:00")) ?? Date() },
                set: { rule["time"] = .string(NativeAlertsDoc.clock($0)) })
    }
    private var chosenDays: [Int] { let d = (rule["days"]?.array ?? []).map { Int($0.number) }; return d.isEmpty ? Array(1...7) : d }
    private var enabled: Binding<Bool> { Binding(get: { rule["enabled"]?.bool != false }, set: { rule["enabled"] = .bool($0) }) }
    private var delivery: Binding<String> { Binding(get: { rule.text("delivery", fallback: "sound") }, set: { rule["delivery"] = .string($0) }) }
    private var preview: Record { var p = params; for field in type.fields where p[field.key] == nil { p[field.key] = field.initial }; return p }

    var body: some View {
        NavigationStack {
            Form {
                Section("Cosa controllare") {
                    Picker(selection: typeBinding) {
                        ForEach(NativeAlertType.Area.allCases, id: \.self) { area in
                            Section(area.rawValue) {
                                ForEach(NativeAlertType.all.filter { $0.area == area }, id: \.key) { item in
                                    Label { Text(item.label) } icon: { Image(systemName: item.symbol).foregroundStyle(item.color) }.tag(item.key)
                                }
                            }
                        }
                    } label: {
                        HStack(spacing: NativeDesign.Space.medium) { NativeAlertTile(type: type); Text("Tipo") }
                    }
                    .pickerStyle(.navigationLink)
                    .accessibilityIdentifier("alert-type")
                    if !isNew { Toggle("Attivo", isOn: enabled).accessibilityIdentifier("alert-enabled") }
                }
                Section("Dettagli") {
                    LabeledContent("Nome") { TextField("Nome", text: name).multilineTextAlignment(.trailing).accessibilityIdentifier("alert-name") }
                    ForEach(type.fields, id: \.key) { field in fieldRow(field) }
                    if type.key == "prayerTimes" { prayerRows }
                    if type.timed {
                        DatePicker("Ora", selection: time, displayedComponents: .hourAndMinute).accessibilityIdentifier("alert-time")
                        HStack(spacing: NativeDesign.Space.xs) {
                            ForEach(1...7, id: \.self) { day in
                                let on = chosenDays.contains(day)
                                Button(NativeAlertType.dayLetters[day - 1]) {
                                    var next = chosenDays
                                    if on { next.removeAll { $0 == day } } else { next.append(day) }
                                    rule["days"] = .array((next.isEmpty ? [day] : next).sorted().map { .number(Double($0)) })
                                }
                                .font(.subheadline.weight(on ? .semibold : .regular))
                                .frame(maxWidth: .infinity, minHeight: NativeDesign.Layout.iconTile)
                                .foregroundStyle(on ? NativeDesign.onAccent : Color.primary)
                                .loTileSurface(on ? NativeDesign.accent : NativeDesign.actionSurface)
                                .buttonStyle(NativePressStyle())
                                .accessibilityAddTraits(on ? .isSelected : [])
                                .accessibilityIdentifier("alert-day-" + String(day))
                            }
                        }
                    }
                }
                Section("Come arriva") {
                    Picker("Come arriva", selection: delivery) {
                        ForEach(NativeAlertType.deliveries, id: \.0) { Text($0.1).tag($0.0) }
                    }.pickerStyle(.segmented).labelsHidden().accessibilityIdentifier("alert-delivery")
                }
                Section("Anteprima") {
                    HStack(alignment: .top, spacing: NativeDesign.Space.medium) {
                        NativeAlertTile(type: type)
                        VStack(alignment: .leading, spacing: NativeDesign.Space.xxs) {
                            HStack {
                                Text(name.wrappedValue).font(.subheadline.weight(.semibold))
                                Spacer()
                                Text(type.timed ? rule.text("time", fallback: "09:00") : "adesso").font(.footnote).foregroundStyle(NativeDesign.secondary)
                            }
                            Text(sample110).font(.footnote).foregroundStyle(NativeDesign.secondary)
                        }
                    }.accessibilityElement(children: .combine).accessibilityIdentifier("alert-preview")
                }
                if !isNew {
                    Section {
                        Button("Elimina avviso", role: .destructive) { confirmDelete = true }.frame(maxWidth: .infinity).accessibilityIdentifier("alert-delete")
                    }
                }
            }
            .scrollContentBackground(.hidden)
            .background(NativeDesign.canvas)
            .navigationTitle(isNew ? "Nuovo avviso" : "Modifica avviso")
            .navigationBarTitleDisplayMode(.inline)
            .toolbar {
                ToolbarItem(placement: .cancellationAction) { NativeSheetCancel { dismiss() }.accessibilityIdentifier("alert-cancel") }
                ToolbarItem(placement: .confirmationAction) {
                    NativeSheetConfirm(title: isNew ? "Aggiungi" : "Salva") { saveAndClose() }.fontWeight(.semibold).accessibilityIdentifier("alert-save")
                        .disabled(type.key == "categoryOver" && preview.text("category").isEmpty)
                }
            }
            .confirmationDialog("Eliminare «" + name.wrappedValue + "»?", isPresented: $confirmDelete, titleVisibility: .visible) {
                Button("Elimina", role: .destructive) {
                    let id = rule.text("id"); dismiss()
                    Task { await NativeAlertsStore.shared.delete(store, id: id, basedOn: sourceToken) }
                }
            }
        }
        .presentationDetents([.large])
        .loSheet()
        .accessibilityIdentifier("alert-editor")
    }

    @ViewBuilder private func fieldRow(_ field: NativeAlertType.Field) -> some View {
        switch field.kind {
        case .number(let unit):
            LabeledContent(field.label) {
                HStack(spacing: NativeDesign.Space.xs) {
                    TextField(field.label, value: Binding(get: { value(field).number }, set: { set(field.key, .number($0)) }), format: .number)
                        .keyboardType(.decimalPad).multilineTextAlignment(.trailing)
                    Text(unit).foregroundStyle(NativeDesign.secondary)
                }
            }.accessibilityIdentifier("alert-field-" + field.key)
        case .text:
            if type.key == "categoryOver" && field.key == "category" {
                let current = value(field).string
                let choices = NativeCategoryCatalog.choices(type: "Uscita", current: current)
                Picker(field.label, selection: Binding(get: { current }, set: { set(field.key, .string($0)) })) {
                    Text("Scegli categoria").tag("")
                    ForEach(choices.filter { !$0.isEmpty }, id: \.self) { Text($0).tag($0) }
                }.accessibilityIdentifier("alert-field-category")
            } else {
                LabeledContent(field.label) {
                    TextField(field.label, text: Binding(get: { value(field).string }, set: { set(field.key, .string($0)) })).multilineTextAlignment(.trailing)
                }.accessibilityIdentifier("alert-field-" + field.key)
            }
        case .choice(let options):
            Picker(field.label, selection: Binding(get: { value(field).number != 0 || field.key == "frequency" ? String(Int(value(field).number)) : value(field).string },
                                                   set: { set(field.key, field.key == "frequency" ? .number(Double($0) ?? 1) : .string($0)) })) {
                ForEach(options, id: \.0) { Text($0.1).tag($0.0) }
            }.accessibilityIdentifier("alert-field-" + field.key)
        }
    }

    @ViewBuilder private var prayerRows: some View {
        Picker("Avvisami", selection: Binding(get: { Int(params["before"]?.number ?? 10) }, set: { set("before", .number(Double($0))) })) {
            ForEach([0, 5, 10, 15, 20, 30], id: \.self) { Text($0 == 0 ? "All'orario" : String($0) + " minuti prima").tag($0) }
        }
        let chosen = Set((params["prayers"]?.array ?? []).map(\.string))
        ForEach(NativeAlertsDoc.prayers, id: \.key) { prayer in
            Toggle(prayer.name, isOn: Binding(get: { chosen.contains(prayer.key) }, set: { on in
                var next = chosen; if on { next.insert(prayer.key) } else { next.remove(prayer.key) }
                set("prayers", .array(NativeAlertsDoc.prayers.map(\.key).filter { next.contains($0) }.map { .string($0) }))
            })).accessibilityIdentifier("alert-prayer-" + prayer.key)
        }
    }

    private func saveAndClose() {
        var out = rule
        if out.text("id").isEmpty { out["id"] = .string("rule-" + String(Int(Date().timeIntervalSince1970 * 1000), radix: 36)) }
        if out.text("name").isEmpty { out["name"] = .string(type.label) }
        var p = preview
        if type.key == "prayerTimes" { if p["before"] == nil { p["before"] = .number(10) }; if p["prayers"] == nil { p["prayers"] = .array([]) } }
        out["params"] = .object(p)
        if type.timed {
            if out["time"] == nil { out["time"] = .string("09:00") }
            if (out["days"]?.array ?? []).isEmpty { out["days"] = .array((1...7).map { .number(Double($0)) }) }
        } else { out.removeValue(forKey: "time"); out.removeValue(forKey: "days") }
        if out["enabled"] == nil { out["enabled"] = .bool(true) }
        dismiss()
        Task { await NativeAlertsStore.shared.upsert(store, out, basedOn: sourceToken) }
    }
}

/// Weekly window host: the graphics come from the Wrapped thread (WeeklyRecapView); this file is the only seam between the two.
struct NativeWeeklyRecapHost: View {
    var body: some View { WeeklyRecapView().accessibilityIdentifier("weekly-recap") }
}
