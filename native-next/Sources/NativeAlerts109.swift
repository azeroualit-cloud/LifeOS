import SwiftUI
import UserNotifications

/// ALERTS-UNIFIED-2026-12-14 (Nas: «tutti gli avvisi devono essere modificabili sia dal sito sia dall'app e gestisco io il resto»).
/// One list of rules in the shared «alerts» document, version 2: the three Finance alerts and the prayer times became ordinary
/// rules; the weekly summary is a window on Monday, not a notification; the Worker writes system checks into doc.system.
/// The same migration runs in the Worker (saMigrate) and on the site (loAlertsMigrate): keep the three identical.
enum NativeAlertsDoc {
    static let prayers: [(key: String, name: String)] = [("fajr", "Fajr"), ("sunrise", "Shuruq"), ("dhuhr", "Dhuhr"), ("asr", "Asr"), ("maghrib", "Maghrib"), ("isha", "Isha")]

    static func isV2(_ doc: Record) -> Bool { doc.amount("version") >= 2 }

    /// Pure, tested. Legacy fields stay in the document for older apps; version 2 readers ignore them.
    static func migrate(_ input: Record) -> Record {
        var doc = input
        guard !isV2(doc) else { return doc }
        let old = doc.records("rules")
        let finance = doc.record("finance"), prayer = doc.record("prayer")
        func flag(_ key: String, _ fallback: Bool) -> Bool { finance[key] == nil ? fallback : finance.flag(key) }
        func number(_ key: String, _ fallback: Double) -> Double { finance[key]?.number ?? fallback }
        let frequency = number("frequency", 1)
        var rules = old.filter { $0.text("type") != "weeklySummary" }
        func add(_ rule: Record) { if !rules.contains(where: { $0.text("id") == rule.text("id") }) { rules.append(rule) } }
        add(["id": .string("fin-rhythm"), "name": .string("Ritmo sopra la norma"), "type": .string("paceAbove"), "enabled": .bool(flag("rhythmOn", true)), "delivery": .string("sound"),
             "params": .object(["percent": .number(number("rhythmThreshold", 10) == 0 ? 10 : number("rhythmThreshold", 10)), "frequency": .number(frequency)])])
        add(["id": .string("fin-recurring"), "name": .string("Spese ricorrenti fuori norma"), "type": .string("recurringOver"), "enabled": .bool(flag("recurringOn", true)), "delivery": .string("sound"),
             "params": .object(["percent": .number(number("recurringPercent", 25) == 0 ? 25 : number("recurringPercent", 25)), "euro": .number(number("recurringEuro", 15) == 0 ? 15 : number("recurringEuro", 15)), "frequency": .number(frequency)])])
        let defaults = ["fajr": true, "sunrise": false, "dhuhr": true, "asr": true, "maghrib": true, "isha": true]
        let chosen = prayers.map(\.key).filter { prayer.record("prayers")[$0] == nil ? defaults[$0] ?? false : prayer.record("prayers").flag($0) }
        add(["id": .string("prayer"), "name": .string("Orari della preghiera"), "type": .string("prayerTimes"), "enabled": .bool(prayer.flag("enabled")), "delivery": .string(prayer.text("delivery", fallback: "sound")),
             "params": .object(["before": .number(prayer["before"]?.number ?? 10), "prayers": .array(chosen.map { .string($0) })])])
        add(["id": .string("system"), "name": .string("Problemi del sito e dei dati"), "type": .string("systemHealth"), "enabled": .bool(true), "delivery": .string("quiet"), "params": .object([:])])
        doc["rules"] = .array(rules.map { .object($0) })
        let weeklyOn = doc["finance"] == nil ? true : flag("weeklyOn", true) || old.contains { $0.text("type") == "weeklySummary" && $0["enabled"]?.bool != false }
        doc["weekly"] = .object(["enabled": .bool(weeklyOn)])
        doc["version"] = .number(2)
        return doc
    }

    /// «HH:MM» in Rome time, independent of the phone's locale.
    static func clock(_ date: Date) -> String {
        let parts = CivilDate.calendar.dateComponents([.hour, .minute], from: date)
        return String(format: "%02d:%02d", parts.hour ?? 0, parts.minute ?? 0)
    }
    /// «2026-W51»: ISO week, Monday first (same as the site).
    static func isoWeek(_ date: Date) -> String {
        var calendar = Calendar(identifier: .iso8601); calendar.timeZone = CivilDate.calendar.timeZone
        let parts = calendar.dateComponents([.yearForWeekOfYear, .weekOfYear], from: date)
        return String(parts.yearForWeekOfYear ?? 0) + "-W" + String(format: "%02d", parts.weekOfYear ?? 0)
    }
    /// The weekly window opens once a week, at the first opening from Monday on, if switched on.
    static func weeklyDue(_ doc: Record, seen: String?, now: Date) -> Bool {
        isV2(doc) && doc.record("weekly")["enabled"]?.bool != false && seen != isoWeek(now)
    }

    struct Check: Identifiable, Equatable { let id: String; let label: String; let ok: Bool; let detail: String }
    /// System checks written by the Worker; if the hourly check has not written for 8 hours, that is a problem too.
    static func checks(_ doc: Record, now: Date) -> [Check] {
        let system = doc.record("system")
        var out = system.records("checks").map { Check(id: $0.text("key"), label: $0.text("label"), ok: $0.flag("ok"), detail: $0.text("detail")) }
        guard !out.isEmpty, let checked = ISO8601DateFormatter.lenient(system.text("checked")) else { return out }
        let hours = Int(now.timeIntervalSince(checked) / 3600)
        out.insert(Check(id: "cron", label: "Controllo orario", ok: hours < 8, detail: hours < 8 ? checked.formatted(date: .omitted, time: .shortened) : "fermo da " + String(hours) + " ore"), at: min(1, out.count))
        return out
    }
}

extension ISO8601DateFormatter {
    static func lenient(_ text: String) -> Date? {
        let fractional = ISO8601DateFormatter(); fractional.formatOptions = [.withInternetDateTime, .withFractionalSeconds]
        return fractional.date(from: text) ?? ISO8601DateFormatter().date(from: text)
    }
}

/// What each rule type looks like and asks for. Areas and colours follow the section palette.
struct NativeAlertType {
    enum Area: String, CaseIterable { case finance = "Finanza", nutrition = "Nutrizione", calendar = "Calendario", other = "Altro" }
    enum Kind { case number(unit: String), text, choice([(String, String)]) }
    struct Field { let key: String; let label: String; let kind: Kind; let initial: JSONValue }
    let key: String, label: String, area: Area, symbol: String, timed: Bool, fields: [Field]
    let sample: (Record) -> String
    var color: Color {
        switch key {
        case "prayerTimes": return NativeDesign.bloomTitle
        case "custom": return NativeDesign.tasksTitle
        case "systemHealth": return NativeDesign.overGoal
        default: return area == .finance ? NativeDesign.financeTitle : area == .nutrition ? NativeDesign.nutritionFill : area == .calendar ? NativeDesign.calendarTitle : NativeDesign.tasksTitle
        }
    }
    static let frequencies: [(String, String)] = [("0", "1 a settimana in tutto"), ("1", "1 al mese per voce"), ("2", "1 al mese in tutto")]
    static let nutrients: [(String, String)] = [("protein", "Proteine"), ("kcal", "Calorie"), ("fibre", "Fibre")]
    static let all: [NativeAlertType] = [
        .init(key: "budgetBelow", label: "Budget sotto una soglia", area: .finance, symbol: "creditcard", timed: true, fields: [.init(key: "amount", label: "Soglia", kind: .number(unit: "€"), initial: .number(50))]) { "Ti restano " + String(Int(max(0, $0.amount("amount") - 12))) + " € per 9 giorni." },
        .init(key: "categoryOver", label: "Soglia fissa mensile per categoria", area: .finance, symbol: "tag", timed: true, fields: [.init(key: "category", label: "Categoria", kind: .text, initial: .string("")), .init(key: "amount", label: "Oltre", kind: .number(unit: "€ nel mese"), initial: .number(150))]) { $0.text("category", fallback: "Categoria") + ": " + String(Int($0.amount("amount") + 13)) + " € questo mese, oltre " + String(Int($0.amount("amount"))) + " €." },
        .init(key: "dailyBudget", label: "Quanto spendere oggi", area: .finance, symbol: "eurosign", timed: true, fields: []) { _ in "Oggi puoi spendere 38 €." },
        .init(key: "paceAbove", label: "Tendenza di spesa degli ultimi 3 mesi", area: .finance, symbol: "chart.line.uptrend.xyaxis", timed: false, fields: [.init(key: "percent", label: "Oltre la norma di", kind: .number(unit: "%"), initial: .number(10)), .init(key: "frequency", label: "Al massimo", kind: .choice(frequencies), initial: .number(1))]) { "Negli ultimi 3 mesi stai spendendo il " + String(Int($0.amount("percent") + 2)) + "% sopra la tua norma." },
        .init(key: "recurringOver", label: "Ricorrenti sopra la stima", area: .finance, symbol: "arrow.triangle.2.circlepath", timed: false, fields: [.init(key: "percent", label: "Oltre la norma di", kind: .number(unit: "%"), initial: .number(25)), .init(key: "euro", label: "E almeno", kind: .number(unit: "€"), initial: .number(15)), .init(key: "frequency", label: "Al massimo", kind: .choice(frequencies), initial: .number(1))]) { "Luce: 96 €, il " + String(Int($0.amount("percent") + 8)) + "% sopra la norma (70 €)." },
        .init(key: "nutritionBelow", label: "Nutrizione sotto l'obiettivo", area: .nutrition, symbol: "leaf", timed: true, fields: [.init(key: "nutrient", label: "Cosa", kind: .choice(nutrients), initial: .string("protein")), .init(key: "percent", label: "Sotto il", kind: .number(unit: "% dell'obiettivo"), initial: .number(70))]) { ["kcal": "Calorie: 1.240 / 2.400 kcal.", "fibre": "Fibre: 12 / 30 g."][$0.text("nutrient")] ?? "Proteine: 92 / 160 g." },
        .init(key: "micronutrientBelow", label: "Micronutrienti bassi", area: .nutrition, symbol: "pills", timed: true, fields: [.init(key: "percent", label: "Sotto il", kind: .number(unit: "% del riferimento"), initial: .number(50)), .init(key: "days", label: "Per giorni di fila", kind: .number(unit: "giorni"), initial: .number(5))]) { "Negli ultimi " + String(Int($0.amount("days") == 0 ? 5 : $0.amount("days"))) + " giorni con diario: Vit. D 31%, Potassio 44% del riferimento." },
        .init(key: "shiftTomorrow", label: "Turno di domani", area: .calendar, symbol: "clock", timed: true, fields: []) { _ in "Domani: Mattina." },
        .init(key: "eventTomorrow", label: "Impegni di domani", area: .calendar, symbol: "calendar", timed: true, fields: []) { _ in "Domani: Dentista, Cena con Luca." },
        .init(key: "prayerTimes", label: "Orari della preghiera", area: .other, symbol: "moon", timed: false, fields: []) { "Maghrib tra " + String(Int($0["before"]?.number ?? 10)) + " minuti, alle 16:52" },
        .init(key: "custom", label: "Promemoria", area: .other, symbol: "bell", timed: true, fields: [.init(key: "title", label: "Titolo", kind: .text, initial: .string("Promemoria")), .init(key: "body", label: "Testo", kind: .text, initial: .string(""))]) { $0.text("body", fallback: "Il testo che scrivi.") },
        .init(key: "systemHealth", label: "Problemi del sito e dei dati", area: .other, symbol: "waveform.path.ecg", timed: false, fields: []) { _ in "Salute dall'iPhone: 3 giorni fa" },
    ]
    static func of(_ key: String) -> NativeAlertType? { all.first { $0.key == key } }

    /// One line under the rule's name (same wording as the site).
    static func detail(_ rule: Record) -> String {
        let params = rule.record("params")
        let frequency = (frequencies.first { $0.0 == String(Int(params["frequency"]?.number ?? 1)) } ?? frequencies[1]).1.lowercased()
        let what: String
        switch rule.text("type") {
        case "budgetBelow": what = "sotto " + String(Int(params.amount("amount"))) + " €"
        case "categoryOver": what = params.text("category", fallback: "?") + " oltre " + String(Int(params.amount("amount"))) + " €"
        case "paceAbove": what = "media 3 mesi oltre +" + String(Int(params.amount("percent"))) + "% · al massimo " + frequency
        case "recurringOver": what = "oltre +" + String(Int(params.amount("percent"))) + "% e +" + String(Int(params.amount("euro"))) + " €"
        case "nutritionBelow": what = "sotto il " + String(Int(params.amount("percent"))) + "% dell'obiettivo"
        case "micronutrientBelow": what = String(Int(params["days"]?.number ?? 5)) + " giorni sotto il " + String(Int(params.amount("percent"))) + "%"
        case "custom": what = params.text("body")
        case "prayerTimes":
            let names = params["prayers"]?.array.map(\.string).compactMap { key in NativeAlertsDoc.prayers.first { $0.key == key }?.name } ?? []
            let before = Int(params["before"]?.number ?? 10)
            what = (names.isEmpty ? "nessuna" : names.joined(separator: ", ")) + " · " + (before > 0 ? String(before) + " minuti prima" : "all'orario")
        case "systemHealth": what = "solo quando cambia qualcosa"
        default: what = ""
        }
        var parts = [what]
        if of(rule.text("type"))?.timed == true { parts.append("alle " + rule.text("time", fallback: "09:00") + " · " + days(rule)) }
        return parts.filter { !$0.isEmpty }.joined(separator: " · ")
    }
    static let dayLetters = ["L", "M", "M", "G", "V", "S", "D"]
    static func days(_ rule: Record) -> String {
        let chosen = (rule["days"]?.array ?? []).map { Int($0.number) }
        guard !chosen.isEmpty, chosen.count < 7 else { return "ogni giorno" }
        return (1...7).filter { chosen.contains($0) }.map { dayLetters[$0 - 1] }.joined(separator: " ")
    }
    static let deliveries: [(String, String)] = [("sound", "Con suono"), ("silent", "Senza suono"), ("quiet", "Discreta")]
}

/// The shared alerts document as the app sees it. Read by NativeHub95 at every refresh; edited from the Avvisi screen.
@MainActor final class NativeAlertsStore: ObservableObject {
    static let shared = NativeAlertsStore()
    @Published private(set) var doc: Record = NativeAlertsDoc.migrate([:])
    @Published private(set) var log: [Record] = []
    @Published var error: String?
    @Published var showWeekly = false
    private let journal = NativeVersionedSettingJournal(settingKey: "alerts", archiveKey: "lifeos-alerts-setting-v2", sendFullDocument: true)
    @Published private(set) var hasConflict = false
    var revisionForEdit: String? { journal.confirmedToken }
    private static let seenKey = "native-weekly-seen-109"

    var rules: [Record] { doc.records("rules").filter { NativeAlertType.of($0.text("type")) != nil } }
    var checks: [NativeAlertsDoc.Check] { NativeAlertsDoc.checks(doc, now: Date()) }

    /// After every read of the document (NativeHub95.refresh): keep it, open the weekly window when due.
    private func applyConfirmed(_ value: Record) {
        doc = value
        let seen = UserDefaults.standard.string(forKey: Self.seenKey)
        if NativeAlertsDoc.weeklyDue(value, seen: seen, now: Date()) {
            UserDefaults.standard.set(NativeAlertsDoc.isoWeek(Date()), forKey: Self.seenKey)
            showWeekly = true
        }
    }
    func loadLog(_ store: NativeStore) async {
        guard !store.isDemo, store.server != nil else { return }
        if let rows = try? await store.read("listAlertLog", args: [.number(20)]).object.records("entries") { log = rows }
    }
    // Actual notification scheduling only sees confirmed server state; the
    // pending settings intent is durable and never silently replaces it.
    func sync(_ read: NativeOnlineSync.Reader) async -> Record? {
        let confirmed = await journal.sync(local: [:], legacyStamp: 0, read: read)
        guard let value = confirmed ?? journal.lastObservedDocument else { return nil }
        applyConfirmed(NativeAlertsDoc.migrate(value))
        hasConflict = journal.state == .conflict
        if hasConflict { error = "Le regole sono cambiate sul sito. La modifica locale e conservata." }
        else if journal.pendingPatch != nil { error = "Modifica in attesa di sincronizzazione." }
        else { error = nil }
        return doc
    }
    func resolve(_ store: NativeStore, keepLocal: Bool) async {
        journal.resolve(keepLocal: keepLocal)
        if let value = journal.takeReplacement() { applyConfirmed(NativeAlertsDoc.migrate(value)) }
        let read: NativeOnlineSync.Reader = { method,args in try await store.read(method,args:args) }
        _ = await sync(read)
        await NativeHub95.shared.refresh(store: store, health: NativeServices.health)
    }
    func save(_ store: NativeStore, _ mutate: (inout Record) -> Void) async {
        await save(store, basedOn: journal.confirmedToken, mutate)
    }
    func save(_ store: NativeStore, basedOn token: String?, _ mutate: (inout Record) -> Void) async {
        let before = doc.merging(journal.pendingPatch ?? [:]) { _, value in value }
        var next = before; mutate(&next)
        if store.isDemo { doc = next; return }
        let patch = next.filter { before[$0.key] != $0.value }
        guard !patch.isEmpty else { return }
        journal.edit(patch, basedOn: token)
        error = "Modifica in attesa di sincronizzazione."
        guard store.server != nil else { return }
        let read: NativeOnlineSync.Reader = { method,args in try await store.read(method,args:args) }
        _ = await sync(read)
        await NativeHub95.shared.refresh(store: store, health: NativeServices.health)
    }
    func upsert(_ store: NativeStore, _ rule: Record) async { await upsert(store, rule, basedOn: journal.confirmedToken) }
    func upsert(_ store: NativeStore, _ rule: Record, basedOn token: String?) async {
        if NativeHubPlan.duplicateThreshold(rule, in: rules) {
            error = "Esiste già una soglia attiva per questa categoria, cifra, orario, giorni e modalità di consegna."
            return
        }
        await save(store, basedOn: token) { doc in
            var rules = doc.records("rules")
            if let index = rules.firstIndex(where: { $0.text("id") == rule.text("id") }) { rules[index] = rule } else { rules.append(rule) }
            doc["rules"] = .array(rules.map { .object($0) })
        }
    }
    func delete(_ store: NativeStore, id: String, basedOn token: String?) async {
        await save(store, basedOn: token) { doc in doc["rules"] = .array(doc.records("rules").filter { $0.text("id") != id }.map { .object($0) }) }
    }
}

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
            Button(role: .destructive) { Task { await center.delete(store, id: rule.text("id")) } } label: { Label("Elimina", systemImage: "trash") }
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
