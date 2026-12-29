import Foundation
import SwiftUI

@MainActor final class NativeStore: ObservableObject {
    private static let loginAccount = "nas"
    @Published private(set) var state = NativeArchive() {
        didSet { derivedShifts = nil; derivedTasks = nil; derivedCategories = nil; derivedEvents = nil; derivedTransactions = nil }
    }
    // Read-only projections of `state.life`, rebuilt lazily after each state change.
    private var derivedShifts: [String: String]?
    private var derivedTasks: [Record]?
    private var derivedCategories: [Record]?
    private var derivedEvents: [Record]?
    private var derivedTransactions: (month: String, rows: [Record])?
    @Published private(set) var busy = false
    @Published private(set) var syncing = false
    private var syncTask: Task<Void, Never>?
    private let automaticallySyncsWrites: Bool
    @Published var error: String?
    @Published var notice: String?
    @Published private(set) var operationReceipt: NativeOperationReceipt?
    @Published var financeMonth = CivilDate.month()
    @Published var calendarMonth = CivilDate.month()
    @Published var weather = ""
    @Published private(set) var weatherDetails: NativeWeather?
    @Published private(set) var weatherDate: Date?
    @Published private(set) var syncStatus = ""
    /// SYNC-ON-EVENTS-2026-12-05: @Published fires on every assignment; publish the status only when it changes.
    private func setStatus(_ value: String) { if syncStatus != value { syncStatus = value } }
    /// ETag per read (method + args) for the two big reads. A 304 skips download, decode, comparison and save.
    private var etags: [String: String] = [:]
    private static let etagMethods: Set<String> = ["getLifeData", "getFinanceOverview"]
    @Published private(set) var plansBusy = false
    @Published private(set) var plansError: String?
    @Published private(set) var analysisBusy = false
    @Published private(set) var financeGeneration = 0
    @Published private(set) var sharedDatabase = false
    /// SIGNIN-401-108 (revisione 13/12): the server answered 401 (cookie missing or expired, e.g. after 30 days or a reinstall).
    /// The app opens «Accedi» by itself instead of asking to reopen it; queued changes stay on the device.
    @Published var needsSignIn = false
    private var weatherBusy = false
    private var analysisGeneration = -1
    private var lastAutomaticSync = Date.distantPast
    private let publishesWidgets: Bool
    private let persistsSession: Bool
    private let file: URL
    private let session: URLSession
    private var connectionFile: URL { file.deletingLastPathComponent().appendingPathComponent("lifeos-connection-backup.json") }
    var hasSavedConnection: Bool { FileManager.default.fileExists(atPath: connectionFile.path) }
    private var revision = 0
    var reportGeneration: Int { revision }
    private var archiveWritable = true
    /// OFFLINE-109: last answer of each read, used when the server cannot be reached.
    private let readCache: NativeReadCache
    var server: URL? { state.endpoint.flatMap(URL.init(string:)) }
    var isDemo: Bool { state.demo }
    var life: Record { state.life }
    @Published private var preview: (month: String, data: Record)? {
        didSet { derivedTransactions = nil }
    }
    var finance: Record {
        if isDemo || financeMonth == state.financeMonth { return state.finance }
        return preview?.month == financeMonth ? preview?.data ?? [:] : [:]
    }
    var showingLocalFinance: Bool { preview?.month == financeMonth && state.financeMonth != financeMonth }
    var summary: Record { finance.record("summary") }
    private var transferablePending: [PendingWrite] { state.pending.filter { $0.method != "saveHealthEntry" } }
    var financialPending: [PendingWrite] { state.pending.filter { ["saveTransaction", "saveUtilityBill", "saveExtra"].contains($0.method) } }
    var tasks: [Record] {
        if let derivedTasks { return derivedTasks }
        let rows = life.records("tasks")
        derivedTasks = rows
        return rows
    }
    var categories: [Record] {
        if let derivedCategories { return derivedCategories }
        let rows = life.records("categories").sorted { $0.amount("position") < $1.amount("position") }
        derivedCategories = rows
        return rows
    }
    var habitDay: String {
        let now = Date()
        return NativeHabitDay.day(now, previous: shift(CivilDate.adding(-1, to: CivilDate.day(now))))
    }
    var routines: [Record] { NativeHabitDay.rows(life, day: habitDay) }
    var todayRoutines: [Record] {
        let day = habitDay
        return NativeHabitDay.rows(life, day: day).filter { NativeRoutineSchedule.due($0, day: day) }
    }
    var transactions: [Record] {
        if let cached = derivedTransactions, cached.month == financeMonth { return cached.rows }
        let rows = NativeMovementOrder.sorted(finance.records("transactions").filter { !isDemo || $0.text("date").hasPrefix(financeMonth) })
        derivedTransactions = (financeMonth, rows)
        return rows
    }
    var allocations: [Record] { (showingLocalFinance ? finance.record("extraPlan") : state.plan).records("allocations") }
    var dashboardEvents: [Record] {
        let today = CivilDate.day()
        // Upcoming excludes timed events that started earlier today. Open events
        // for the attention checklist also come from the independent activity range.
        return isDemo ? expandedEvents(low: today, high: CivilDate.adding(7, to: today), source: life.records("events")) : life.records("activityEvents") + life.records("upcomingEvents") + life.records("events")
    }
    var events: [Record] {
        guard isDemo else {
            if let derivedEvents { return derivedEvents }
            let rows = life.records("events").map { NativeActivityCatalog.calendarRecord($0) }
            derivedEvents = rows
            return rows
        }
        let low = CivilDate.adding(-1, to: calendarMonth + "-01", component: .month)
        let high = CivilDate.adding(2, to: calendarMonth + "-01", component: .month)
        return expandedEvents(low: low, high: high, source: life.records("events"))
    }
    var activityEvents: [Record] {
        let today = CivilDate.day()
        return isDemo ? expandedEvents(low: today, high: CivilDate.adding(8, to: today), source: life.records("events")) : life.records("activityEvents") + life.records("events") + life.records("upcomingEvents")
    }
    var highlights: [Record] {
        let upcoming: [Record]
        if isDemo {
            let now = Date(), hour = CivilDate.calendar.component(.hour, from: now), minute = CivilDate.calendar.component(.minute, from: now)
            let clock = String(format: "%02d:%02d", hour, minute)
            upcoming = expandedEvents(low: CivilDate.day(), high: CivilDate.adding(7, to: CivilDate.day()), source: life.records("events"))
                .filter { $0.text("occurrence_status", fallback: "open") == "open" && ($0.text("day") > CivilDate.day() || $0.text("start_time").isEmpty || $0.text("start_time") >= clock) }
        } else { upcoming = life.records("upcomingEvents") }
        let first = CivilDate.day(), last = CivilDate.adding(6, to: CivilDate.day())
        let priority = upcoming.filter { $0.text("day") >= first && $0.text("day") <= last && $0.text("occurrence_status", fallback: "open") == "open" }
            .sorted { ($0.text("day"), $0.text("start_time")) < ($1.text("day"), $1.text("start_time")) }
        let events = priority.prefix(3).map { row -> Record in var r = row; r["highlightKind"] = .string("event"); return r }
        let todo = NativeTaskList.rows(tasks, category: "action", section: "todo").sorted {
            let a = $0.text("due_date", fallback: "9999"), b = $1.text("due_date", fallback: "9999")
            return a == b ? $0.amount("sort_order") < $1.amount("sort_order") : a < b
        }.prefix(max(0, 3 - events.count)).map { row -> Record in var r = row; r["highlightKind"] = .string("task"); return r }
        return events + todo
    }
    init(directory: URL? = nil, session injectedSession: URLSession? = nil, migrateLegacy: Bool = true, automaticallySyncsWrites: Bool = true) {
        self.automaticallySyncsWrites = automaticallySyncsWrites
        publishesWidgets = directory == nil && injectedSession == nil
        let config = URLSessionConfiguration.ephemeral; config.timeoutIntervalForRequest = 40; config.timeoutIntervalForResource = 90
        persistsSession = injectedSession == nil
        session = injectedSession ?? URLSession(configuration: config)
        let folder = directory ?? FileManager.default.urls(for: .applicationSupportDirectory, in: .userDomainMask)[0]
        file = folder.appendingPathComponent("lifeos-native-v2.json")
        readCache = NativeReadCache(folder: folder.appendingPathComponent("lifeos-read-cache", isDirectory: true))
        do {
            try FileManager.default.createDirectory(at: folder, withIntermediateDirectories: true)
            NativeArchiveWriter.shared.flush() // a copy still being written by a previous store is read, not the older file
            if FileManager.default.fileExists(atPath: file.path) {
                state = try NativeArchive.fast(Data(contentsOf: file)) // PERF-109
            } else {
                var initial = DemoData.make()
                let legacy = migrateLegacy ? try Storage(folder: folder).load() : Archive()
                if !legacy.queue.isEmpty || !legacy.confirmed.isEmpty || legacy.finance != nil {
                    initial.demo = false
                    initial.imported = true
                    initial.life = DemoData.emptyLife()
                    initial.plan = [:]
                    initial.endpoint = UserDefaults.standard.string(forKey: "test-server")
                    if let finance = legacy.finance {
                        initial.finance = try JSONDecoder().decode(JSONValue.self, from: JSONEncoder().encode(finance)).object
                    } else { initial.finance = [:] }
                    initial.pending = try legacy.queue.map { e in
                        PendingWrite(id: e.requestId, method: "saveTransaction", payload: try JSONDecoder().decode(JSONValue.self, from: JSONEncoder().encode(e)).object)
                    } + legacy.confirmed.map { e in
                        PendingWrite(id: e.requestId, method: "saveTransaction", payload: try JSONDecoder().decode(JSONValue.self, from: JSONEncoder().encode(e)).object, accepted: true)
                    }
                }
                try save(initial)
            }
            financeMonth = state.financeMonth; calendarMonth = state.calendarMonth
            rollover()
            if persistsSession, let server { acceptCookies(SessionVault.load(origin: server.absoluteString)) }
            if publishesWidgets { NativeWidgetBridge.publish(life: state.life, demo: state.demo, updatedAt: state.lifeRefreshedAt) }
            if publishesWidgets {
                // OFFLINE-109: changes saved without network leave as soon as it is back, without opening the app again.
                NativeNetworkMonitor.shared.start { [weak self] in
                    Task { @MainActor in await self?.sync(automatic: true, writeTriggered: true) }
                }
            }
        } catch { archiveWritable = false; self.error = "Archivio non disponibile: \(NativeFailure.message(error)). I dati precedenti non sono stati cancellati." }
    }
    #if DEBUG
    func seedVisualExpenseRouting() {
        var demo = state
        do {
            try NativePlanDemo.apply("saveFinancePlan", payload: ["requestId": .string("water-plan-fixture"), "kind": .string("estimated"), "name": .string("Acqua"), "category": .string("Acqua"), "amountCents": .int(2000), "startMonth": .string(CivilDate.month())], state: &demo)
            try save(demo)
        } catch { self.error = NativeFailure.message(error) }
    }
    func seedVisualActivityAgenda() {
        guard isDemo else { return }
        var demo = state
        let today = CivilDate.day()
        func task(_ id: Int, _ title: String, _ status: String, _ day: String = "") -> Record {
            ["id": .int(id), "title": .string(title), "status": .string(status), "section_status": .string("waiting"), "list_kind": .string("action"), "scheduled_date": .string(day), "sort_order": .int(id)]
        }
        let tasks = [task(101, "Da fare libera", "todo"), task(102, "Attività futura nascosta", "todo", CivilDate.adding(1, to: today)), task(103, "In attesa libera", "waiting"), task(104, "Attività archiviata", "done")]
        let events: [Record] = [(201, "Evento oggi", 0), (202, "Evento domani", 1), (203, "Evento fra sette giorni", 7), (204, "Evento oltre settimana", 8), (205, "Evento passato", -1), (206, "Evento già completato", 2)].map { id, title, delta in
            ["id": .int(id), "title": .string(title), "day": .string(CivilDate.adding(delta, to: today)), "frequency": .string("none")]
        }
        demo.life["tasks"] = .array(tasks.map(JSONValue.object))
        demo.life["events"] = .array(events.map(JSONValue.object))
        demo.life["occurrences"] = .object(["206:" + CivilDate.adding(2, to: today): .string("done")])
        do { try save(demo) } catch { self.error = NativeFailure.message(error) }
    }
    /// Review only (`--waiting-list`): a few open tasks and six waiting ones.
    func seedVisualWaitingList() {
        guard isDemo else { return }
        var demo = state
        func task(_ id: Int, _ title: String, _ status: String) -> Record {
            ["id": .int(id), "title": .string(title), "status": .string(status), "section_status": .string(status), "list_kind": .string("action"), "scheduled_date": .string(""), "sort_order": .int(id)]
        }
        let rows = [task(1, "Prenotare revisione auto", "todo"), task(2, "Pagare bollo", "todo"), task(3, "Chiamare il commercialista", "todo"),
                    task(11, "Risposta del proprietario", "waiting"), task(12, "Rimborso assicurazione", "waiting"), task(13, "Preventivo cucina", "waiting"),
                    task(14, "Pacco da Amazon", "waiting"), task(15, "Esito visita", "waiting"), task(16, "Contratto palestra", "waiting")]
        demo.life["tasks"] = .array(rows.map(JSONValue.object))
        do { try save(demo) } catch { self.error = NativeFailure.message(error) }
    }
    func seedVisualCompactCalendar() {
        guard isDemo else { return }
        seedVisualActivityAgenda()
        var demo = state
        let today = CivilDate.day()
        var events = demo.life.records("events")
        for (id, title, start, end) in [(301, "Evento lungo", "06:00", "14:00"), (302, "Visita interna", "08:00", "09:00"), (303, "Dopo il turno", "15:00", ""), (304, "Ultimo impegno", "23:59", "")] {
            events.append(["id": .int(id), "title": .string(title), "day": .string(today), "start_time": .string(start), "end_time": .string(end), "frequency": .string("none")])
        }
        demo.life["events"] = .array(events.map(JSONValue.object))
        let weekday = CivilDate.calendar.component(.weekday, from: CivilDate.date(today))
        let monday = CivilDate.adding(-((weekday + 5) % 7), to: today)
        let kinds: [ShiftKind] = [.morning, .afternoon, .night, .rest, .holiday, .morning, .rest]
        demo.life["shifts"] = .array((0..<7).map { index in .object(["day": .string(CivilDate.adding(index, to: monday)), "kind": .string(kinds[index].rawValue)]) })
        do { try save(demo) } catch { self.error = NativeFailure.message(error) }
    }
    func seedVisualOffDayHabit() {
        guard isDemo else { return }
        var demo = state
        let schedule: Record = ["mode": .string("daily"), "startDate": .string(CivilDate.adding(1, to: CivilDate.day()))]
        var rows = demo.life.records("routines")
        rows.append(["id": .int(999), "title": .string("Abitudine di domani"), "schedule": .object(schedule)])
        demo.life["routines"] = .array(rows.map(JSONValue.object))
        try? save(demo)
    }
    func seedVisualHome(empty: Bool) {
        guard isDemo else { return }
        var demo = state
        if empty {
            for key in ["events", "tasks", "routines", "shifts"] { demo.life[key] = .array([]) }
            demo.finance["summary"] = .object([:])
        } else {
            let today = CivilDate.day()
            // AGENDA-TIMELINE-2026-11-24: tomorrow's three entries have a time, so the tour shows the connecting line.
            let times = [1: "09:00", 6: "13:30", 11: "18:00"]
            demo.life["events"] = .array((1...12).map { i in .object(["id": .int(i), "day": .string(CivilDate.adding(i % 5, to: today)), "title": .string("Appuntamento \(i)"), "frequency": .string("none"),
                                                                       "start_time": .string(times[i] ?? "")]) })
            demo.life["routines"] = .array((1...8).map { i in .object(["id": .int(i), "title": .string(i == 1 ? "Abitudine con un nome molto lungo da leggere senza sovrapposizioni" : "Abitudine \(i)"), "checked": .bool(i % 2 == 0)]) })
        }
        try? save(demo)
    }
    func seedVisualMoney() {
        var demo = state
        var summary = demo.finance.record("summary")
        summary["budget"] = .number(12345.67); summary["committedCurrent"] = .number(345.67); summary["remainingFree"] = .number(12000)
        summary["monthlyRemaining"] = .number(-1234.56)
        demo.finance["summary"] = .object(summary)
        let names = ["Casa", "Alimentari", "Ristorazione", "Benzina", "Shopping", "Abbonamenti", "Salute", "Svago"]
        demo.finance["categories"] = .array(names.enumerated().map { index, name in .object(["name": .string(name), "amount": .number(Double(800 - index * 90))]) })
        try? save(demo)
    }
    func seedVisualTasks() {
            var demo = state
            let sample = demo.life.records("tasks").first ?? [:]
            demo.life["tasks"] = .array((1...60).map { i in
                var row = sample; row["id"] = .int(i); row["title"] = .string("Attività lunga di verifica \(i): pianificare e organizzare gli impegni della settimana"); row["notes"] = .string("Nota su due righe per controllare l’allineamento e lo scorrimento della lista."); row["status"] = .string(i % 3 == 0 ? "waiting" : "todo"); row["sort_order"] = .int(i)
                return .object(row)
            })
            try? save(demo)
    }
    #endif
    private func save(_ archive: NativeArchive) throws {
        var next = archive
        let cutoff = Date().timeIntervalSince1970 - 30 * 86400
        next.changes110.removeAll { $0.amount("time") <= cutoff }
        guard archiveWritable else { throw Message(text: "L’archivio esistente non è leggibile. Conserva i file prima di tentare un recupero.") }
        // PERF-109: a new change waiting for the server is on disk before the call returns (it must survive a crash);
        // every other save (server copies, accepted flags, months) is written off the main thread, newest copy only.
        let known = Set(state.pending.map(\.id))
        let acknowledged = Set(state.pending.filter { $0.accepted }.map(\.id))
        let uncertain = Set(state.pending.filter { $0.awaitingVerification == true }.map(\.id))
        if state.planPaymentIntent != next.planPaymentIntent || state.changes110 != next.changes110 || uncertain != Set(next.pending.filter { $0.awaitingVerification == true }.map(\.id)) || next.pending.contains(where: { !known.contains($0.id) || ($0.accepted && !acknowledged.contains($0.id)) }) || next.pending.count < state.pending.count {
            NativeArchiveWriter.shared.flush()
            try NativeArchiveWriter.store(next, to: file)
        } else {
            NativeArchiveWriter.shared.write(next, to: file) { [weak self] message in
                Task { @MainActor in self?.error = "Archivio non salvato: \(message). I dati restano in memoria finché l’app è aperta." }
            }
        }
        let widgetChanged = state.life != next.life || state.demo != next.demo || state.lifeRefreshedAt != next.lifeRefreshedAt
        state = next
        if publishesWidgets && widgetChanged { NativeWidgetBridge.publish(life: next.life, demo: next.demo, updatedAt: next.lifeRefreshedAt) }
    }
    func rollover(today: String = CivilDate.day()) {
        // Activities also change priority at midnight, even without routines.
        guard state.demo || ["tasks", "routines", "events", "activityEvents", "upcomingEvents"].contains(where: { !life.records($0).isEmpty }) else { return }
        let previousDay = state.demo ? state.routineDay : state.life.text("today", fallback: state.routineDay)
        guard previousDay != today else { return }
        var next = state
        next.routineDay = today; next.life["today"] = .string(today)
        let consecutive = previousDay == CivilDate.adding(-1, to: today)
        next.life["routines"] = .array(life.records("routines").map {
            var r = $0
            r["previousChecked"] = .bool(consecutive && r.flag("checked"))
            r["checked"] = .int(0)
            return .object(r)
        })
        do {
            for write in next.pending where write.method == "setRoutineCheck" {
                try LocalLifeMutation.apply(write.method, write.payload, to: &next.life)
            }
            try save(next)
        } catch { self.error = NativeFailure.message(error) }
    }
    func configure(_ raw: String) throws {
        etags = [:]
        guard !busy, !syncing else { throw Message(text: "Attendi la fine dell’operazione.") }
        guard let u = URL(string: raw.trimmingCharacters(in: .whitespacesAndNewlines)), u.scheme == "https", let host = u.host,
              u.user == nil, u.password == nil, u.query == nil, u.fragment == nil, u.path.isEmpty || u.path == "/" else {
            throw Message(text: "Inserisci l’indirizzo HTTPS del server Life OS.")
        }
        let clean = "https://" + host + (u.port.map { ":\($0)" } ?? "")
        guard state.planPaymentIntent == nil || clean == state.endpoint else {
            throw Message(text: "Conferma prima l’esito del pagamento in sospeso sul server originale.")
        }
        let firstConnection = state.endpoint == nil && !state.pending.contains(where: { $0.accepted })
        guard state.pending.isEmpty || clean == state.endpoint || firstConnection else {
            throw Message(text: "Ci sono movimenti da conservare: non possono essere inviati automaticamente a un altro server.")
        }
        if state.endpoint == clean { return }
        revision += 1
        var next = NativeArchive(); next.demo = false; next.endpoint = clean
        // A local write created before the first connection has no server to leave.
        // Keep its UUID/payload and persist the destination before any network request.
        next.pending = state.pending
        try save(next)
        weatherDetails = nil; weatherDate = nil; weather = ""
        sharedDatabase = false; analysisGeneration = -1; financeGeneration += 1
        financeMonth = state.financeMonth; calendarMonth = state.calendarMonth
        session.configuration.httpCookieStorage?.removeCookies(since: .distantPast)
    }
    func useDemo() throws {
        guard archiveWritable else { throw Message(text: "L’archivio precedente non è leggibile e non verrà sovrascritto.") }
        guard !busy, !syncing else { throw Message(text: "Attendi la fine dell’operazione.") }
        guard state.planPaymentIntent == nil else { throw Message(text: "Conferma prima l’esito del pagamento in sospeso.") }
        guard !state.demo else { notice = "La demo è già aperta. Le modifiche locali sono conservate."; return }
        if !state.demo {
            try JSONEncoder().encode(state).write(to: connectionFile, options: [.atomic, .completeFileProtectionUntilFirstUserAuthentication])
        }
        revision += 1
        try save(DemoData.make())
        weatherDetails = nil; weatherDate = nil; weather = ""
        sharedDatabase = false; analysisGeneration = -1; financeGeneration += 1
        financeMonth = state.financeMonth; calendarMonth = state.calendarMonth
        session.configuration.httpCookieStorage?.removeCookies(since: .distantPast)
        notice = "Demo con dati simulati. Nessuna connessione al database."
    }
    func restoreConnection() throws {
        guard !busy, !syncing, state.demo, hasSavedConnection else { throw Message(text: "L’archivio precedente si ripristina dalla demo.") }
        let previous = try JSONDecoder().decode(NativeArchive.self, from: Data(contentsOf: connectionFile))
        revision += 1
        try save(previous)
        weatherDetails = nil; weatherDate = nil; weather = ""
        sharedDatabase = false; analysisGeneration = -1; financeGeneration += 1
        financeMonth = state.financeMonth; calendarMonth = state.calendarMonth
        session.configuration.httpCookieStorage?.removeCookies(since: .distantPast)
    }
    func importFinance(_ data: Data) throws {
        guard server == nil, !busy, !syncing else { throw Message(text: "L’importazione locale è disponibile senza un server configurato.") }
        let snapshot = try NativeValidation.snapshot(data)
        var next = state; next.finance = snapshot; next.demo = false; next.imported = true
        let key = snapshot.text("key")
        let months = Set(snapshot.records("transactions").map { String($0.text("date").prefix(7)) })
        if key.range(of: #"^20\d\d-(0[1-9]|1[0-2])$"#, options: .regularExpression) != nil { next.financeMonth = key }
        else if months.count == 1, let month = months.first { next.financeMonth = month }
        next.life = DemoData.emptyLife(); next.plan = [:]; next.refreshedAt = Date(); next.financeRefreshedAt = Date()
        try save(next); financeMonth = next.financeMonth; notice = "Snapshot importato. I movimenti locali sono conservati."
    }
    func backupData() throws -> Data {
        guard archiveWritable else { throw Message(text: "L’archivio non è leggibile. Conserva il file originale per il recupero.") }
        let current = try JSONDecoder().decode(JSONValue.self, from: JSONEncoder().encode(state))
        var result: Record = ["format": .string("LifeOS-native-backup-v2"), "current": current]
        if hasSavedConnection { result["previous"] = try JSONDecoder().decode(JSONValue.self, from: Data(contentsOf: connectionFile)) }
        return try JSONEncoder().encode(JSONValue.object(result))
    }
    func acceptCookies(_ cookies: [HTTPCookie]) {
        guard let server else { return }
        let matching = cookies.filter { c in
            let domain = c.domain.hasPrefix(".") ? String(c.domain.dropFirst()) : c.domain
            return domain == server.host || (c.domain.hasPrefix(".") && server.host!.hasSuffix("." + domain))
        }
        session.configuration.httpCookieStorage?.setCookies(matching, for: server, mainDocumentURL: server)
        if persistsSession, !matching.isEmpty, !SessionVault.save(matching, origin: server.absoluteString) {
            notice = "Accesso riuscito. La sessione non è stata conservata nel Portachiavi: potresti dover accedere di nuovo alla prossima apertura."
        }
    }
    func signIn(password: String) async throws {
        guard let server else { throw Message(text: "Collega prima il tuo server Life OS.") }
        guard !busy, !syncing else { throw Message(text: "Attendi la fine dell’aggiornamento e riprova.") }
        busy = true; defer { busy = false }
        var request = URLRequest(url: server.appendingPathComponent("auth/login"))
        request.httpMethod = "POST"; request.timeoutInterval = 40
        request.setValue(server.absoluteString, forHTTPHeaderField: "Origin")
        request.setValue("application/json", forHTTPHeaderField: "Content-Type")
        request.setValue("2", forHTTPHeaderField: "X-LifeOS-Plans-Version")
        request.httpBody = try JSONEncoder().encode(["user": Self.loginAccount, "password": password])
        let generation = revision
        let (_, response) = try await session.data(for: request, delegate: NativePlanNoRedirect())
        guard self.server == server, generation == revision else { throw CancellationError() }
        guard let http = response as? HTTPURLResponse, http.url?.host == server.host,
              http.url?.scheme == server.scheme, http.url?.port == server.port else { throw Message(text: "Risposta di accesso non valida.") }
        if http.statusCode == 503 { throw Message(text: "Servizio iPhone non disponibile. Riprova più tardi.") }
        if http.statusCode == 429 { throw Message(text: "Troppi tentativi. Attendi prima di riprovare.") }
        guard http.statusCode == 200 else { throw Message(text: http.statusCode == 401 ? "Password non valida." : "Accesso non riuscito. Riprova tra poco.") }
        let headers = http.allHeaderFields.reduce(into: [String: String]()) { $0[String(describing: $1.key)] = String(describing: $1.value) }
        let cookies = HTTPCookie.cookies(withResponseHeaderFields: headers, for: server)
        guard cookies.contains(where: { $0.name == "liquidita_session" && $0.isSecure }) else { throw Message(text: "Il server non ha confermato la sessione.") }
        if http.value(forHTTPHeaderField: "X-LifeOS-Data-Source") == "shared" { sharedDatabase = true }
        acceptCookies(cookies)
        // A delayed response from before reauthentication must not expire the new session.
        revision += 1
        needsSignIn = false
    }
    func read(_ method: String, args: [JSONValue] = []) async throws -> JSONValue {
        if state.finance.flag("reports110"), method == "getBloom" || method == "listFoodDiaryDays",
           let origin = server, !isDemo, !needsSignIn, state.pending.isEmpty,
           let stamps = try? await readDetailed("getRevisions110", useCache: false).value.object,
           let version = ReportRevision110.key(stamps, method: method, args: args, origin: origin.absoluteString) {
            let copy = await readCache.snapshot(version)
            guard server == origin, !isDemo, !needsSignIn, !Task.isCancelled else { throw CancellationError() }
            if let copy { return copy }
            let answer = try await readDetailed(method, args: args)
            if !answer.cached, let data = try? NativeFastJSON.data(answer.value) { readCache.store(data, key: version) }
            return answer.value
        }
        return try await readDetailed(method, args: args).value
    }
    /// OFFLINE-109: a read that cannot reach the server answers with the last copy received for the same call (`cached` true).
    /// Writes never do. `useCache: false` when an old copy would be worse than an error.
    func readDetailed(_ method: String, args: [JSONValue] = [], useCache: Bool = true, conditional: Bool = false) async throws -> (value: JSONValue, cached: Bool) {
        let origin = server
        let cacheKey = NativeOfflinePolicy.cacheable(method) ? server.flatMap { origin in
            (try? JSONEncoder().encode(args)).map { NativeReadCache.key(origin: origin.absoluteString, method: method, body: $0) }
        } : nil
        do {
            let (value, data) = try await requestWithRetry(method, args: args, conditional: conditional)
            guard origin == server else { throw CancellationError() }
            if let cacheKey { readCache.store(data, key: cacheKey) }
            return (withPendingPersonal(value, method: method, args: args), false)
        } catch {
            guard useCache, let cacheKey, NativeOfflinePolicy.unreachable(error), let cached = await readCache.snapshot(cacheKey) else { throw error }
            guard origin == server, !Task.isCancelled else { throw CancellationError() }
            return (withPendingPersonal(cached, method: method, args: args), true)
        }
    }
    /// OFFLINE-109: personal events saved without network stay visible in the agenda until the server has them.
    private func withPendingPersonal(_ value: JSONValue, method: String, args: [JSONValue]) -> JSONValue {
        guard method == "getSettings", args.first == .string("private-log") else { return value }
        let ops = state.pending.filter { !$0.accepted && $0.method == "applyEventOps" }.flatMap { $0.args?.first?.array.map(\.object) ?? [] }
        guard !ops.isEmpty else { return value }
        var root = value.object, doc = root.record("doc")
        doc["entries"] = .array(NativePrivateLog.applyLocally(ops, to: doc.records("entries")).map(JSONValue.object))
        root["doc"] = .object(doc)
        root["token"]=nil // optimistic document is not a confirmed revision
        return .object(root)
    }
    /// OFFLINE-109: the last copy of a read, without asking the server (screens show it while the fresh one arrives).
    func cachedRead(_ method: String, args: [JSONValue] = []) -> JSONValue? {
        guard !isDemo, NativeOfflinePolicy.cacheable(method), let origin = server, let body = try? JSONEncoder().encode(args) else { return nil }
        return readCache.value(NativeReadCache.key(origin: origin.absoluteString, method: method, body: body))
    }
    // Shared by Wrapped, analysis and stats only. Never used for an edit, export or alert.
    func reportShifts(months: [String], fresh: Bool = true) async throws -> [Record] {
        let wanted = Set(months)
        var byDay: [String: Record] = [:]
        for center in NativeWrapped.shiftWindows(months) {
            try Task.checkCancellation()
            let answer: JSONValue
            do {
                let last = String(CivilDate.adding(1, to: center + "-01", component: .month).prefix(7))
                answer = try await reportRead("getLifeData", args: [.string(center)], month: last, fresh: fresh)
            } catch {
                if fresh || Task.isCancelled { throw error }
                continue
            }
            guard case .array? = answer.object["shifts"] else { throw URLError(.cannotParseResponse) }
            for row in answer.object.records("shifts") {
                let day = row.text("day")
                if wanted.contains(String(day.prefix(7))) { byDay[day] = row }
            }
        }
        return Array(byDay.values)
    }

    func spending110(months: [String], fresh: Bool = false) async -> [String: [Record]] {
        guard let first = months.first, let last = months.last else { return [:] }
        if state.finance.flag("reports110"), !isDemo, months.count <= 60 {
            guard !Task.isCancelled,
                  let response = try? await readDetailed("getReportSpending110", args: [.string(first), .string(last)], useCache: !fresh).value,
                  case .array? = response.object["transactions"] else { return [:] }
            return ReportRevision110.monthly(response.object.records("transactions"), months: months)
        }
        var result: [String: [Record]] = [:]
        for month in months {
            if Task.isCancelled { break }
            let args: [JSONValue] = [.int(Int(month.prefix(4)) ?? 0), .int(Int(month.suffix(2)) ?? 0)]
            if let value = try? await reportRead("getFinanceData", args: args, month: month, fresh: fresh),
               case .array? = value.object["transactions"] { result[month] = value.object.records("transactions") }
        }
        return result
    }

    func reportRead(_ method: String, args: [JSONValue], month: String, fresh: Bool = false) async throws -> JSONValue {
        if fresh { return try await readDetailed(method, args: args, useCache: false).value }
        try Task.checkCancellation()
        if month < CivilDate.month(), state.pending.isEmpty,
           let local = await localCopy(method, args: args, maxAge: 3600) { return local }
        try Task.checkCancellation()
        return try await read(method, args: args)
    }

    func localCopy(_ method: String, args: [JSONValue], maxAge: TimeInterval? = nil) async -> JSONValue? {
        guard !isDemo, !needsSignIn, NativeOfflinePolicy.cacheable(method), let origin = server,
              let body = try? JSONEncoder().encode(args) else { return nil }
        let value = await readCache.snapshot(NativeReadCache.key(origin: origin.absoluteString, method: method, body: body), maxAge: maxAge)
        guard server == origin, !needsSignIn, !isDemo, !Task.isCancelled else { return nil }
        return value
    }

    private func requestWithRetry(_ method: String, args: [JSONValue], conditional: Bool) async throws -> (JSONValue, Data) {
        for attempt in 0...2 {
            do { return try await requestOnce(method, args: args, conditional: conditional) }
            catch {
                // IPA-107 (Nas 13/12, «Operazione non riuscita: annullato»): a request cancelled while its caller is still
                // running (not a cancelled task: the system dropped it) is sent again instead of reaching the screen.
                if (error as? URLError)?.code == .cancelled {
                    if Task.isCancelled { throw CancellationError() }
                    // RETRY-SAFE-108: a cancelled write may have reached the server; send it again only when that cannot duplicate it.
                    guard attempt < 2, NativeSyncPolicy.canRepeat(method: method, args: args) else { throw error }
                    try await Task.sleep(nanoseconds: 300_000_000)
                    continue
                }
                guard attempt == 0, NativeSyncPolicy.canRetry(method: method, error: error) else { throw error }
                try await Task.sleep(nanoseconds: 400_000_000)
            }
        }
        throw URLError(.unknown)
    }
    /// Read exactly the same recorded-intake contract as the web; never add Apple Health copies.
    func readCanonicalNutritionDay(day: String) async throws -> NativeCanonicalNutritionDay {
        let result: NativeCanonicalNutritionDay = try await canonicalRead("nutrition/day", query: [URLQueryItem(name: "day", value: day)])
        guard result.day == day, Set(result.nutrients.map(\.key)).count == result.nutrients.count else { throw URLError(.cannotParseResponse) }
        return result
    }
    func readCanonicalNutritionPeriod(from: String, to: String) async throws -> NativeCanonicalNutritionPeriod {
        let result: NativeCanonicalNutritionPeriod = try await canonicalRead("nutrition/period", query: [URLQueryItem(name: "from", value: from), URLQueryItem(name: "to", value: to)])
        guard result.from == from, result.to == to, !result.days.isEmpty,
              result.days.first?.day == from, result.days.last?.day == to,
              result.days.enumerated().allSatisfy({ $0.element.day == CivilDate.adding($0.offset, to: from) && $0.element.entries >= 0 }),
              result.daysWithEntries == result.days.filter({ $0.entries > 0 }).count else { throw URLError(.cannotParseResponse) }
        return result
    }
    func financeReport<T: NativeFinanceReport>(_ type: T.Type, query: [URLQueryItem]) async throws -> T {
        try await canonicalRead("finance/" + T.route, query: query)
    }
    private func canonicalRead<T: Decodable>(_ path: String, query: [URLQueryItem]) async throws -> T {
        guard !isDemo, let origin = server, !needsSignIn,
              var components = URLComponents(url: origin.appendingPathComponent("api/v2/" + path), resolvingAgainstBaseURL: false) else { throw URLError(.userAuthenticationRequired) }
        components.queryItems = query.isEmpty ? nil : query
        guard let url = components.url else { throw URLError(.badURL) }
        let connectionRevision = revision
        var request = URLRequest(url: url, cachePolicy: .reloadIgnoringLocalCacheData, timeoutInterval: 25)
        request.httpMethod = "GET"
        let (data, response) = try await session.data(for: request, delegate: NativePlanNoRedirect())
        try Task.checkCancellation()
        guard origin == server, connectionRevision == revision, !needsSignIn, let http = response as? HTTPURLResponse,
              http.url?.scheme == origin.scheme, http.url?.host == origin.host, http.url?.port == origin.port else { throw CancellationError() }
        if http.statusCode == 401 { needsSignIn = true; throw NativeRequestRejected(status: 401, message: NativeSyncPolicy.signInExpired) }
        guard http.statusCode == 200, http.mimeType == "application/json", http.value(forHTTPHeaderField: "X-LifeOS-Data-Source") == "shared" else { throw NativeServerUnavailable(status: http.statusCode) }
        let result = try JSONDecoder().decode(T.self, from: data)
        if let report = result as? any NativeScopedResponse {
            guard !report.clientScope.isEmpty,
                  report.clientScope == http.value(forHTTPHeaderField: "X-LifeOS-Verified-Scope") else {
                throw URLError(.cannotParseResponse)
            }
        }
        return result
    }

    /// Connected direct-plan payment only. The legacy attachment flow remains separate.
    func readPlanPaymentQuote(_ draft: NativePlanPaymentDraft) async throws -> NativePlanPaymentProof {
        guard !isDemo, let origin = server, !needsSignIn else { throw URLError(.userAuthenticationRequired) }
        let generation = revision
        let request = try NativePlanPaymentTransport.quoteRequest(draft, origin: origin)
        let (data, http) = try await planPaymentResponse(request, origin: origin, generation: generation)
        guard http.statusCode == 200 else { throw Message(text: "Anteprima pagamento non disponibile. Riprova.") }
        let quote = try JSONDecoder().decode(NativePlanPaymentQuote.self, from: data)
        try quote.validate(draft)
        return NativePlanPaymentProof(draft: draft, quote: quote, origin: origin.absoluteString, connectionRevision: generation)
    }

    /// Persist the exact request before its first send; no automatic retry or offline enqueue.
    func sendPlanPayment(_ proof: NativePlanPaymentProof, savingsCents: Int, budgetMonths: [String], requestID: String, reviewed: NativePlanPaymentIntent? = nil) async throws -> NativeCanonicalPlanResult {
        guard let origin = server, !isDemo, !needsSignIn, !busy, !syncing,
              state.pending.isEmpty, state.planPaymentIntent == nil,
              proof.origin == origin.absoluteString, proof.connectionRevision == revision else {
            throw Message(text: "Aggiorna l’anteprima o verifica il pagamento in sospeso prima di registrare.")
        }
        let exact = reviewed?.request.command.recoveryAllocations ?? reviewed?.request.command.billBudgetAllocations
        let intent = try NativePlanPaymentIntent(proof: proof, savingsCents: savingsCents, budgetMonths: budgetMonths, requestID: requestID, exact: exact)
        guard reviewed == nil || reviewed == intent else { throw Message(text: "Aggiorna la ripartizione.") }
        var next = state; next.planPaymentIntent = intent
        try save(next)
        return try await transmitPlanPayment(intent, verifyScope: false)
    }

    /// After an uncertain response or relaunch, repeat *only* the stored bytes/identity, explicitly.
    /// A paid fixed cycle may no longer be quotable; check scope independently, without recomputing allocation.
    func retryPlanPayment() async throws -> NativeCanonicalPlanResult {
        guard let intent = state.planPaymentIntent else { throw Message(text: "Nessun pagamento in sospeso.") }
        return try await transmitPlanPayment(intent, verifyScope: true)
    }

    /// The demo keeps its local calculations and publishes one local archive, never a server receipt.
    func recordDemoDirectPlanPayment(_ payload: Record, difference: NativeExpenseSplit, uncovered: Int) throws {
        guard isDemo else { throw Message(text: "Operazione riservata alla demo.") }
        var next = state
        try NativePlanDemo.recordDirect(payload, difference: difference, uncovered: uncovered, state: &next)
        next.refreshedAt = Date(); try save(next)
        operationReceipt = NativeOperationReceipt(.local)
    }

    /// Exact receipt is already confirmed; refresh views only (no sync/replay queue).
    func refreshAfterPlanPayment(_ receipt: NativeCanonicalPlanReceipt) async {
        guard !busy, !syncing, !isDemo, server != nil else { return }
        let generation = revision, month = financeMonth
        var financeConfirmed = false
        busy = true
        do { try await refresh(.finance); financeConfirmed = true } catch { }
        busy = false
        await loadFinancePlans()
        let paymentConfirmed = state.finance.record("plansV2").records("payments").contains {
            $0.text("id") == receipt.paymentId && $0.text("planId") == receipt.planId && $0.text("status") == "posted"
        }
        if financeConfirmed, paymentConfirmed, !Task.isCancelled, generation == revision, month == financeMonth, state.financeMonth == month,
           state.finance.record("plansV2").text("month") == month, plansError == nil {
            operationReceipt = NativeOperationReceipt(.updated)
            notice = "Pagamento registrato."
        } else {
            operationReceipt = NativeOperationReceipt(.refreshRequired)
            notice = "Pagamento confermato. Aggiorna i dati prima di altre operazioni."
        }
    }

    private func transmitPlanPayment(_ intent: NativePlanPaymentIntent, verifyScope: Bool) async throws -> NativeCanonicalPlanResult {
        guard let origin = server, !isDemo, !needsSignIn, !busy, !syncing, state.pending.isEmpty,
              state.planPaymentIntent == intent, intent.origin == origin.absoluteString else {
            throw Message(text: "Verifica il pagamento sul server originale prima di continuare.")
        }
        busy = true; defer { busy = false }
        operationReceipt = nil
        let generation = revision
        if verifyScope {
            let scopeRequest = try NativePlanPaymentTransport.scopeRequest(intent, origin: origin)
            let (data, http) = try await planPaymentResponse(scopeRequest, origin: origin, generation: generation)
            try NativePlanPaymentTransport.verifyScope(data, status: http.statusCode, expected: intent.scope)
        }
        try Task.checkCancellation()
        let request = try NativePlanPaymentTransport.paymentRequest(intent, origin: origin)
        let (data, http) = try await planPaymentResponse(request, origin: origin, generation: generation)
        let result = try NativePlanPaymentTransport.result(data, status: http.statusCode, intent: intent)
        var next = state; next.planPaymentIntent = nil
        try save(next)
        if case .applied = result {
            operationReceipt = NativeOperationReceipt(.refreshRequired)
            notice = "Pagamento registrato. Aggiorna i piani prima di ripetere altre operazioni."
        }
        return result
    }

    func flexibleDay() async throws -> NativeFlexibleDay {
        let response: NativeFlexibleDay = try await canonicalRead("habits/flexible", query: [])
        guard response.isValid else { throw URLError(.cannotParseResponse) }
        return response
    }

    func applyFlexibleHabit(_ command: Record, scope: String) async throws {
        let result = try await scopedCommand("habits/flexible", body: command, scope: scope)
        guard result.text("status") == "applied", result["id"] == command["id"] else {
            throw URLError(.cannotParseResponse)
        }
    }

    private func scopedCommand(_ path: String, body: Record, scope: String) async throws -> Record {
        guard let origin = server, !isDemo, !needsSignIn, !scope.isEmpty else { throw URLError(.userAuthenticationRequired) }
        var request = URLRequest(url: origin.appendingPathComponent("api/v2/" + path),
                                 cachePolicy: .reloadIgnoringLocalCacheData, timeoutInterval: 30)
        request.httpMethod = "POST"
        request.setValue(origin.absoluteString, forHTTPHeaderField: "Origin")
        request.setValue(scope, forHTTPHeaderField: "X-LifeOS-Scope")
        request.setValue("application/json", forHTTPHeaderField: "Content-Type")
        request.httpBody = try JSONEncoder().encode(body)
        let (data, http) = try await planPaymentResponse(request, origin: origin, generation: revision)
        guard http.statusCode == 200 else {
            throw NativeRequestRejected(status: http.statusCode, message: "Aggiorna i dati e verifica la modifica.")
        }
        guard http.value(forHTTPHeaderField: "X-LifeOS-Verified-Scope") == scope else { throw URLError(.cannotParseResponse) }
        return try JSONDecoder().decode(Record.self, from: data)
    }

    func prepareMeal(_ meal: NativeMealImport, date: Date) async throws -> NativeMealAttempt {
        guard let origin = server else { throw URLError(.userAuthenticationRequired) }
        let day = CivilDate.day(date)
        let proof: NativeMealScope = try await canonicalRead("nutrition/day", query: [URLQueryItem(name: "day", value: day)])
        guard proof.day == day else { throw URLError(.cannotParseResponse) }
        return NativeMealAttempt(body: meal.command(date: date, id: UUID()), scope: proof.clientScope, origin: origin)
    }

    func importMeal(_ attempt: NativeMealAttempt) async throws {
        guard attempt.origin == server else { throw URLError(.userAuthenticationRequired) }
        let receipt = try await scopedCommand("nutrition/day", body: attempt.body, scope: attempt.scope)
        guard receipt.text("status") == "applied", let id = UUID(uuidString: receipt.text("id")),
              id == UUID(uuidString: attempt.body.text("requestId")) else { throw URLError(.cannotParseResponse) }
        etags.removeAll()
    }

    func createFunding(_ body: Record, kind: NativeFundingKind, scope: String) async throws {
        let path = kind.isPlan ? "finance/plans" : "finance/movements/create"
        let receipt = try await scopedCommand(path, body: body, scope: scope)
        guard receipt.text("status") == "applied" else { throw URLError(.cannotParseResponse) }
        if kind.isPlan {
            guard receipt["planId"] == body["requestId"], receipt.integer("revision") > body.integer("expectedRevision")
            else { throw URLError(.cannotParseResponse) }
        } else {
            let ids = receipt["rowIds"]?.array.map { $0.number } ?? []
            guard ids.count == (kind == .transfer ? 2 : 1), Set(ids).count == ids.count,
                  ids.allSatisfy({ $0 > 0 && Int(exactly: $0) != nil }) else { throw URLError(.cannotParseResponse) }
        }
        etags.removeAll()
    }

    func sendCorrection(_ draft: Record, scope: String, previewToken: String?) async throws -> Record {
        let family = draft["expectedPaymentId"] != nil ? "fund/" : (draft["expectedBillId"] != nil ? "utility/" : "")
        let action = family + (previewToken == nil ? "preview" : "apply")
        var body = draft
        if let previewToken { body["previewToken"] = .string(previewToken) }
        let result = try await scopedCommand("finance/movements/correction/" + action, body: body, scope: scope)
        if previewToken == nil {
            guard result.text("clientScope") == scope, result.integer("version") == 1,
                  result.text("token").count == 64, result.text("token").allSatisfy({ $0.isHexDigit }),
                  result["nextAmountCents"] == draft["amountCents"] else { throw URLError(.cannotParseResponse) }
        } else {
            guard result.text("status") == "applied", result["row"] == draft["row"] else { throw URLError(.cannotParseResponse) }
            etags.removeAll()
        }
        return result
    }

    private func planPaymentResponse(_ request: URLRequest, origin: URL, generation: Int) async throws -> (Data, HTTPURLResponse) {
        let (data, response) = try await session.data(for: request, delegate: NativePlanNoRedirect())
        try Task.checkCancellation()
        guard server == origin, revision == generation, let http = response as? HTTPURLResponse,
              http.url?.scheme == origin.scheme, http.url?.host == origin.host, http.url?.port == origin.port,
              http.url?.path == request.url?.path else { throw CancellationError() }
        if http.statusCode == 401 { needsSignIn = true; throw NativeRequestRejected(status: 401, message: NativeSyncPolicy.signInExpired) }
        guard http.mimeType == "application/json", http.value(forHTTPHeaderField: "X-LifeOS-Data-Source") == "shared" else { throw URLError(.cannotParseResponse) }
        return (data, http)
    }

    private func requestOnce(_ method: String, args: [JSONValue], conditional: Bool) async throws -> (JSONValue, Data) {
        guard let server else { throw Message(text: "Collega prima Life OS nelle Impostazioni.") }
        var request = URLRequest(url: server.appendingPathComponent("api/" + method))
        request.httpMethod = "POST"; request.setValue(server.absoluteString, forHTTPHeaderField: "Origin")
        request.setValue("application/json", forHTTPHeaderField: "Content-Type")
        request.setValue("2", forHTTPHeaderField: "X-LifeOS-Plans-Version")
        request.httpBody = try JSONEncoder().encode(args)
        request.timeoutInterval = 40
        let etagKey = conditional && Self.etagMethods.contains(method) ? method + (String(data: request.httpBody ?? Data(), encoding: .utf8) ?? "") : nil
        if let etagKey, let tag = etags[etagKey], state.pending.isEmpty, !state.imported {
            request.setValue(tag, forHTTPHeaderField: "If-None-Match"); request.cachePolicy = .reloadIgnoringLocalCacheData
        }
        let generation = revision
        let (data, response) = try await session.data(for: request, delegate: NativePlanNoRedirect())
        guard self.server == server, generation == revision else { throw CancellationError() }
        guard let http = response as? HTTPURLResponse, http.url?.host == server.host, http.url?.scheme == server.scheme,
              http.url?.port == server.port else {
            throw Message(text: "Accedi a Life OS nelle Impostazioni.")
        }
        if http.value(forHTTPHeaderField: "X-LifeOS-Data-Source") == "shared" { sharedDatabase = true }
        if http.statusCode == 304, etagKey != nil { throw NativeNotModified() }
        guard (200..<300).contains(http.statusCode) else {
            if [429, 500, 502, 503, 504].contains(http.statusCode) { throw NativeServerUnavailable(status: http.statusCode) }
            if http.statusCode == 401 { needsSignIn = true; throw NativeRequestRejected(status: 401, message: NativeSyncPolicy.signInExpired) }
            if http.mimeType == "application/json", let value = try? JSONDecoder().decode(JSONValue.self, from: data),
               case .string(let message)? = value.object["error"], !message.isEmpty { throw NativeRequestRejected(status: http.statusCode, message: NativePlanRules.serverError(message, status: http.statusCode, method: method)) }
            let text = String(data: data, encoding: .utf8) ?? ""
            if http.mimeType == "text/html" { throw Message(text: "Accedi a Life OS nelle Impostazioni.") }
            throw NativeRequestRejected(status: http.statusCode, message: text.isEmpty ? "Operazione rifiutata (\(http.statusCode))." : NativePlanRules.serverError(text, status: http.statusCode, method: method))
        }
        guard http.mimeType == "application/json" else { throw Message(text: "Il server non ha restituito JSON. Verifica l’accesso a Life OS.") }
        // APP-LAG-2026-11-26: large answers (finance, Bloom) are decoded away from the main thread.
        // PERF-109: with JSONSerialization (see NativeFastJSON), not the throwing Codable path.
        let parsed = try await Task.detached(priority: .userInitiated) { try NativeFastJSON.parse(data) }.value
        guard self.server == server, generation == revision else { throw CancellationError() }
        if let etagKey { etags[etagKey] = http.value(forHTTPHeaderField: "ETag") }
        return (parsed, data)
    }
    private func fetchPart(_ method: String, args: [JSONValue], needed: Bool, otherMonth: Bool) async -> Result<(value: JSONValue, cached: Bool), Error>? {
        guard needed else { return nil }
        // OFFLINE-109: another month opened without network shows its last copy; the month on screen keeps its own.
        if otherMonth { etags = etags.filter { !$0.key.hasPrefix(method) } }
        do { return .success(try await readDetailed(method, args: args, useCache: otherMonth, conditional: !otherMonth)) }
        catch is NativeNotModified { return nil } // SYNC-ON-EVENTS: server says unchanged
        catch { return .failure(error) }
    }
    private func refresh(_ scope: NativeRefreshScope = .all) async throws {
        let version = revision, fm = financeMonth, cm = calendarMonth
        if scope.contains(.finance), fm != state.financeMonth {
            let args: [JSONValue] = [.int(Int(fm.prefix(4)) ?? 0), .int(Int(fm.suffix(2)) ?? 0)]
            if let cached = await localCopy("getFinanceOverview", args: args),
               version == revision, fm == financeMonth,
               (try? NativeValidation.financeResponse(cached)) != nil,
               case .array? = cached.object.record("extraPlan")["allocations"] {
                var value = cached.object, unused: Record = [:]
                for write in state.pending where !write.accepted && NativeOfflinePolicy.deferrable.contains(write.method) {
                    NativeOfflinePolicy.applyLocally(write, life: &unused, finance: &value)
                }
                preview = (fm, value)
            }
        }
        defer { preview = nil }
        let y = Int(fm.prefix(4)) ?? 2026, m = Int(fm.suffix(2)) ?? 1
        async let lifeResult = fetchPart("getLifeData", args: [.string(cm)], needed: scope.contains(.life), otherMonth: cm != state.calendarMonth)
        async let financeResult = fetchPart("getFinanceOverview", args: [.int(y), .int(m)], needed: scope.contains(.finance), otherMonth: fm != state.financeMonth)
        let (l, f) = await (lifeResult, financeResult)
        guard version == revision, fm == financeMonth, cm == calendarMonth else { throw CancellationError() }
        var next = state, failure: Error?, changed = false, financeChanged = false
        // A copy from the phone is shown but never dated as fresh, and the sync still reports the missing network.
        let offlineCopy = (try? l?.get().cached) == true || (try? f?.get().cached) == true
        if let l {
            do {
                let (answer, cached) = try l.get()
                let value = answer.object
                guard case .array? = value["tasks"] else { throw Message(text: "Elenco attività non compatibile.") }
                let legacy = next.life.records("health")
                var life = value
                if !legacy.isEmpty { life["health"] = .array(legacy.map(JSONValue.object)) }
                try replayPending(next.pending, life: &life)
                // APP-LAG-2026-11-26: identical data is not saved again nor redrawn.
                if life != next.life || next.calendarMonth != cm {
                    next.life = life; next.calendarMonth = cm; if !cached { next.lifeRefreshedAt = Date() }; changed = true
                } else if !cached, next.lifeRefreshedAt.map({ Date().timeIntervalSince($0) > 3600 || !Calendar.current.isDateInToday($0) }) ?? true {
                    next.lifeRefreshedAt = Date(); changed = true // the widget must not look stale (6 h)
                }
            } catch { failure = error }
        }
        if let f {
            do {
                let (answer, cached) = try f.get()
                var value = answer.object
                _ = try NativeValidation.financeResponse(.object(value))
                var unusedLife: Record = [:]
                for write in next.pending where !write.accepted && NativeOfflinePolicy.deferrable.contains(write.method) {
                    NativeOfflinePolicy.applyLocally(write, life: &unusedLife, finance: &value)
                }
                guard case .array? = value.record("extraPlan")["allocations"] else { throw Message(text: "Piano finanziario non compatibile.") }
                // Preserve cached charts for this month until the optional analysis refresh finishes.
                var merged = state.financeMonth == fm ? next.finance : [:]
                merged.merge(value) { _, new in new }
                if merged != next.finance || next.financeMonth != fm {
                    next.finance = merged; next.plan = value.record("extraPlan"); next.financeMonth = fm; next.financeRefreshedAt = cached ? nil : Date()
                    changed = true; financeChanged = true
                }
            } catch { failure = failure ?? error }
        }
        if next.imported && (l != nil || f != nil) && failure == nil { changed = true } // a fresh read replaces an imported file
        if changed { if !offlineCopy { next.refreshedAt = Date() }; next.imported = false; try save(next) }
        if financeChanged { financeGeneration += 1 }
        if let failure { throw failure }
        if offlineCopy { throw URLError(.notConnectedToInternet) }
    }
    /// Changes still on the phone, drawn over a copy of the server data (fresh or from the phone).
    private func replayPending(_ pending: [PendingWrite], life: inout Record) throws {
        var unusedFinance: Record = [:]
        for write in pending where write.method != "saveHealthEntry" {
            if LocalLifeMutation.supports(write.method) {
                if write.method != "saveActivity" || !write.accepted { try LocalLifeMutation.apply(write.method, write.payload, to: &life) }
            } else if !write.accepted, NativeOfflinePolicy.deferrable.contains(write.method) {
                NativeOfflinePolicy.applyLocally(write, life: &life, finance: &unusedFinance)
            }
        }
    }
    func loadFinancePlans() async {
        do { while plansBusy { try await Task.sleep(nanoseconds: 100_000_000) } }
        catch { return }
        guard !Task.isCancelled else { return }
        plansBusy = true; plansError = nil
        defer { plansBusy = false }
        let version = revision, month = financeMonth
        do {
            if isDemo {
                var next = state
                NativePlanDemo.project(month: month, state: &next)
                try save(next); return
            }
            guard server != nil else { throw Message(text: "Collega Life OS per creare e sincronizzare i piani.") }
            if month == state.financeMonth, state.finance["plansV2"] == nil,
               let local = await localCopy("getFinancePlans", args: [.string(month)]),
               version == revision, month == financeMonth, state.financeMonth == month,
               local.object.integer("version") == 2, local.object.text("month") == month,
               case .array? = local.object["plans"], case .array? = local.object["payments"] {
                var copy = state; copy.finance["plansV2"] = local; try save(copy)
            }
            let response = try await read("getFinancePlans", args: [.string(month)])
            try Task.checkCancellation()
            guard version == revision, month == financeMonth else { return }
            guard response.object.integer("version") == 2, response.object.text("month") == month,
                  case .array? = response.object["plans"], case .array? = response.object["payments"] else {
                throw Message(text: "Il server deve essere aggiornato al nuovo sistema Piani. I piani precedenti sono conservati.")
            }
            guard state.financeMonth == month else { return }
            var next = state; next.finance["plansV2"] = response; try save(next)
        } catch is CancellationError {} catch {
            guard version == revision, month == financeMonth else { return }
            plansError = "Piani non aggiornati. " + NativeFailure.message(error)
        }
    }
    func loadAnalysis() async {
        guard !isDemo, server != nil else { return }
        do { while analysisBusy { try await Task.sleep(nanoseconds: 100_000_000) } }
        catch { return }
        guard analysisGeneration != financeGeneration || state.financeMonth != financeMonth, !Task.isCancelled else { return }
        analysisBusy = true; defer { analysisBusy = false }
        do {
            while busy || syncing { try await Task.sleep(nanoseconds: 100_000_000) }
            let version = revision, generation = financeGeneration, month = financeMonth
            // Seed/classify categories in its own bounded request before analytics.
            _ = try await read("getFinanceCategoryOptions")
            try Task.checkCancellation()
            let (result, cached) = try await readDetailed("getFinanceData", args: [.int(Int(month.prefix(4)) ?? 2026), .int(Int(month.suffix(2)) ?? 1)])
            try Task.checkCancellation()
            guard version == revision, generation == financeGeneration, month == financeMonth else { return }
            _ = try NativeValidation.financeResponse(result)
            var next = state
            if cached && state.financeMonth == month {
                next.finance.merge(result.object) { current, _ in current }
            } else {
                let plans = state.financeMonth == month ? state.finance["plansV2"] : nil
                next.finance = result.object
                if let plans { next.finance["plansV2"] = plans }
            }
            next.financeMonth = month
            if !cached { next.financeRefreshedAt = Date() }
            try save(next)
            if !cached { analysisGeneration = generation }
        } catch is CancellationError {} catch {
            if (error as? URLError)?.code == .cancelled { return }
            if !NativeSyncPolicy.isTransient(error) { notice = "Analisi non aggiornata. Puoi riprovare dalla schermata Finanza." }
        }
    }
    var analysisIsCurrent: Bool { isDemo || (analysisGeneration == financeGeneration && state.financeMonth == financeMonth) }
    private func markForVerification(_ id: String, _ value: Bool) throws {
        var next = state
        guard let index = next.pending.firstIndex(where: { $0.id == id }) else { throw CancellationError() }
        next.pending[index].awaitingVerification = value
        try save(next)
    }
    func sync(automatic: Bool = false, writeTriggered: Bool = false, scope: NativeRefreshScope = .all) async {
        if isDemo { rollover(); return }
        guard server != nil, !busy, !syncing else { return }
        if automatic, !writeTriggered, Date().timeIntervalSince(lastAutomaticSync) < 25 { return }
        syncing = true; if error != nil { error = nil }; if !automatic || writeTriggered { setStatus("Sincronizzazione…") }; defer { syncing = false }
        var pendingScope = scope
        for write in transferablePending { pendingScope.formUnion(NativeSyncPolicy.scope(for: write.method)) }
        do {
            // The destination is persisted before writes. Stable UUIDs make a later retry safe.
            // No full read before sending: it doubled latency and prevented offline queues draining.
            try preserveLegacyMeasurements()
            var attempted = Set<String>()
            var blockedKeys = Set<String>()
            var writeFailure: Error?
            while let write = transferablePending.first(where: { !$0.accepted && !attempted.contains($0.id) }) {
                attempted.insert(write.id)
                let key = LocalLifeMutation.key(write)
                if blockedKeys.contains(key) { continue }
                pendingScope.formUnion(NativeSyncPolicy.scope(for: write.method))
                let args = write.args ?? [.object(write.payload)]
                let needsReceipt = !NativeSyncPolicy.canRepeat(method: write.method, args: args)
                if write.awaitingVerification == true {
                    blockedKeys.insert(key)
                    writeFailure = Message(text: "Invio da verificare in Impostazioni. Controlla il server prima di ripetere la modifica.")
                    continue
                }
                do {
                    if NativeLifeProof.supported(life),NativeLifeProof.protected.contains(write.method),!NativeLifeProof.valid(write.method,payload:write.payload,args:write.args) {
                        throw Message(text:"Modifica precedente senza revisione. Rivedila nelle modifiche in attesa.")
                    }
                    if write.method == "deleteMovement" {
                        guard args.count == 2,NativeLedgerProof.valid(args[1].object) else {
                            throw Message(text: "Eliminazione precedente senza revisione. Rivedi il movimento prima di riprovare.")
                        }
                        // Exact receipt permits retry after a lost response: no fresh
                        // read may substitute for or reject an already applied command.
                    }
                    if needsReceipt { try markForVerification(write.id, true) }
                    let result = try await read(write.method, args: args)
                    // OFFLINE-109: calls queued without network keep the confirmation rule they had when sent directly.
                    let accepted = write.method == "saveExtra" ? result.object.integer("row") > 0
                        : (NativeOfflinePolicy.deferrable.contains(write.method) || NativePersonalProof.versioned(write.method,args:write.args)) ? result != .bool(false) : result == .bool(true)
                    guard accepted else { throw Message(text: "Il server non ha confermato la modifica. La coda è conservata.") }
                    var next = state
                    if let index = next.pending.firstIndex(where: { $0.id == write.id }) { next.pending[index].accepted = true; next.pending[index].awaitingVerification = nil }
                    try save(next)
                } catch {
                    if needsReceipt && (NativeOfflinePolicy.notSent(error) || (error as? NativeRequestRejected)?.status == 401) {
                        try markForVerification(write.id, false)
                    }
                    writeFailure = writeFailure ?? error
                    blockedKeys.insert(key)
                    if NativeSyncPolicy.isTransient(error) || [401, 403].contains((error as? NativeRequestRejected)?.status ?? 0) { break }
                    // A rejected health/routine setter must not block financial writes.
                }
            }
            try await refresh(pendingScope)
            var next = state; next.pending.removeAll { $0.accepted && $0.method != "saveHealthEntry" }; try save(next)
            lastAutomaticSync = Date()
            // Bloom and personal foods: server first, device cache (BUILD93-REQUEST-2026-11-21).
            // Only the real app store (no injected test session) talks to the shared service.
            if publishesWidgets {
            let destination = state.endpoint
            NativeOnlineSync.shared.connect { [weak self] method, args in
                guard let self, let destination, self.state.endpoint == destination else { throw CancellationError() }
                if method.hasSuffix("FoodDiary") || method.hasSuffix("FoodDiaryEntry") {
                    try NativeFoodDiarySync.shared.bindDiary(endpoint: destination, account: Self.loginAccount)
                    return try await self.readDetailed(method, args: args, useCache: false).value
                }
                return try await self.read(method, args: args)
            }
            await NativeOnlineSync.shared.run()
            }
            if let writeFailure { throw writeFailure }
            setStatus(transferablePending.isEmpty ? "Aggiornato" : "Modifiche sul dispositivo · in attesa di invio"); notice = transferablePending.isEmpty ? nil : syncStatus
            if !transferablePending.isEmpty { scheduleSync() }
        } catch is CancellationError { lastAutomaticSync = Date(); setStatus("Aggiornamento sospeso") }
        catch let dropped as URLError where dropped.code == .cancelled { lastAutomaticSync = Date(); setStatus("Aggiornamento sospeso") } // IPA-107
        catch {
            lastAutomaticSync = Date()
            if NativeSyncPolicy.isTransient(error) {
                setStatus(state.pending.isEmpty ? "Dati salvati · riprovo al prossimo aggiornamento" : "Modifiche sul dispositivo · in attesa di rete")
                notice = syncStatus
            } else {
                setStatus("Accesso o verifica richiesta")
                if (error as? NativeRequestRejected)?.status == 401 { notice = error.localizedDescription }
                else if automatic { notice = NativeFailure.message(error) } else { self.error = NativeFailure.message(error) }
            }
        }
    }
    func perform(_ method: String, _ payload: Record = [:], args: [JSONValue]? = nil) async throws {
        error = nil
        var payload = payload
        if method == "setRoutineCheck" {
            let instant = Date()
            guard payload.text("day") == NativeHabitDay.day(instant, shifts: life.records("shifts")) else {
                throw Message(text: "Giornata cambiata. Riapri le abitudini.")
            }
            payload["habitAt"] = .number(instant.timeIntervalSince1970)
        }
        if method == "saveTask", isDemo || life.record("capabilities").integer("unifiedActivities") >= 1 {
            let old = tasks.first { $0.integer("id") == payload.integer("id") } ?? [:]
            var p = old.merging(payload) { _, value in value }
            p["uid"] = .string(old.text("activity_uid", fallback: payload.integer("id") == 0 ? UUID().uuidString : "task:" + String(payload.integer("id"))))
            p["source"] = .string("task"); p["sourceId"] = .int(max(0, payload.integer("id")))
            p["day"] = p["scheduled_date"]; p["start_time"] = p["scheduled_time"]
            p["completed"] = .bool(old.text("status") == "done"); p["statusIntent"] = .bool(false)
            if let proof=old["activity_revision"] {p["expectedToken"]=proof}
            try await perform("saveActivity", p); return
        }
        if method == "saveActivity" { try NativeActivityDraft.validate(payload) }
        if ["setTaskStatus", "setEventOccurrence"].contains(method), payload.integer("id") < 0 {
            if NativeLifeProof.supported(life) {throw Message(text:"Attendi la conferma della nuova attività prima di modificarla.")}
            let row = (tasks + events).first { $0.integer("id") == payload.integer("id") }
            guard var p = row else { throw Message(text: "Attività locale non trovata.") }
            p["uid"] = p["activity_uid"]; p["source"] = .string(method == "setTaskStatus" ? "task" : "event"); p["sourceId"] = .int(0)
            p["completed"] = .bool(payload.text("status") == "done"); p["statusIntent"] = .bool(true)
            p["taskStatus"] = .string(payload.text("status") == "open" ? "todo" : payload.text("status"))
            try await perform("saveActivity", p); return
        }
        if isDemo {
            var next = state
            if method == "saveActivity" {
                var p = payload
                p["localID"] = .int(-1 - ((next.life.records("tasks") + next.life.records("events")).map { abs($0.integer("id")) }.max() ?? 0))
                try NativeLocalActivity.apply(p, life: &next.life)
                let key = p.text("day").isEmpty ? "tasks" : "events"
                let sameKind = p.text("source") == (key == "tasks" ? "task" : "event")
                let positive = sameKind && p.integer("sourceId") > 0 ? p.integer("sourceId") : (next.life.records(key).map { $0.integer("id") }.filter { $0 > 0 }.max() ?? 0) + 1
                next.life[key] = .array(next.life.records(key).map { row in var row = row; if row.text("activity_uid") == p.text("uid") { row["id"] = .int(positive); row["pending"] = .bool(false) }; return .object(row) })
            } else if method == "recordUtilityPlanPayment" {
                try NativePlanDemo.apply("recordFinancePlanPayment", payload: payload, state: &next)
            } else if ["changeExpenseDestination", "changeUtilityBill", "saveUtilityBill"].contains(method) || method == "saveTransaction" && payload.integer("expenseRoutingVersion") == 1 {
                try NativeExpenseDemo.apply(method, payload: payload, state: &next)
            } else { try DemoActions.apply(method, payload, args: args, state: &next) }
            if ["editMovement", "deleteMovement"].contains(method) { NativeUtilityDemo.project(month: next.financeMonth, state: &next) }
            next.refreshedAt = Date(); try save(next)
            operationReceipt = NativeOperationReceipt(.local)
            return
        }
        payload = try NativeLifeProof.prepare(method,payload:payload,args:args,life:life)
        try NativeServerFeaturePolicy.validate(method, payload: payload, life: life)
        if method == "saveActivity" {
            guard server != nil else { throw Message(text: "Collega il server per sincronizzare le attività.") }
            guard life.record("capabilities").integer("unifiedActivities") >= 1 else { throw Message(text: "Il server deve essere aggiornato per conservare attività ed eventi unificati. I dati restano nell’editor.") }
            var next = state, p = payload
            let request = p.text("requestId",fallback:UUID().uuidString)
            if NativeLifeProof.supported(life),next.pending.contains(where:{$0.method=="saveActivity" && $0.payload.text("uid")==p.text("uid")}) {throw Message(text:"Attendi la conferma della modifica precedente a questa attività.")}
            p["requestId"] = .string(request)
            let lowest = (next.life.records("tasks") + next.life.records("events")).map { $0.integer("id") }.min() ?? 0
            p["localID"] = .int(min(-1, lowest - 1))
            try NativeLocalActivity.apply(p, life: &next.life)
            next.pending.append(PendingWrite(id: request, method: method, payload: p))
            try save(next)
            notice = "Salvato sul dispositivo · conferma del server in attesa"
            operationReceipt = NativeOperationReceipt(.queued)
            scheduleSync(); return
        }
        if LocalLifeMutation.supports(method) {
            guard server != nil else { throw Message(text: "Collega il server per sincronizzare le modifiche.") }
            var next = state
            let intent=PendingWrite(id:payload.text("requestId",fallback:UUID().uuidString),method:method,payload:payload)
            if NativeLifeProof.supported(life),NativeLifeProof.protected.contains(method),next.pending.contains(where:{LocalLifeMutation.key($0)==LocalLifeMutation.key(intent)}) {throw Message(text:"Attendi la conferma della modifica precedente.")}
            try LocalLifeMutation.apply(method, payload, to: &next.life)
            next.pending.append(intent)
            try save(next)
            notice = "Salvato sul dispositivo · sincronizzazione in attesa"
            operationReceipt = NativeOperationReceipt(.queued)
            scheduleSync()
            return
        }
        guard !busy else { throw Message(text: "Attendi la fine del salvataggio.") }
        if ["saveTransaction", "saveUtilityBill", "saveExtra"].contains(method) {
            guard server != nil else { throw Message(text: "Per nuovi movimenti collega Life OS oppure apri la demo.") }
            var p = payload
            let id = p.text("requestId", fallback: UUID().uuidString); p["requestId"] = .string(id)
            var next = state
            if !next.pending.contains(where: { $0.id == id }) { next.pending.append(PendingWrite(id: id, method: method, payload: p)) }
            try save(next)
            notice = "Salvato sul dispositivo."
            operationReceipt = NativeOperationReceipt(.queued)
            scheduleSync(); return
        }
        guard server != nil else { throw Message(text: "Questo snapshot è consultabile. Per modificare attività e calendario usa la demo o collega Life OS.") }
        // OFFLINE-109: without network the change waits on the phone instead of failing.
        if NativeNetworkMonitor.shared.offline, NativeOfflinePolicy.deferrable.contains(method) { try queueOffline(method, payload, args: args); return }
        while syncing { try await Task.sleep(nanoseconds: 50_000_000) }
        guard !busy else { throw Message(text: "Attendi la fine del salvataggio.") }
        busy = true; defer { busy = false }
        // Versioned life commands have exact receipts: retain intent before sending,
        // even online, so a lost response or process exit cannot lose the write.
        let versioned=(NativeLifeProof.supported(life)&&NativeLifeProof.protected.contains(method))||NativePersonalProof.versioned(method,args:args)
        let requestID=NativeLifeProof.positional.contains(method) ? (args?.last?.string ?? "") : payload.text("requestId")
        if versioned {
            var next=state
            let intent=PendingWrite(id:requestID,method:method,payload:payload,args:args)
            if let prior=next.pending.first(where:{$0.id==requestID}) {
                guard prior.method==method,prior.payload==payload,prior.args==args else{throw Message(text:"La modifica in attesa ha un contenuto diverso.")}
            } else {next.pending.append(intent);try save(next)}
        }
        let result: JSONValue
        do { result = try await read(method, args: args ?? [.object(payload)]) }
        catch let issue where NativeOfflinePolicy.notSent(issue) && NativeOfflinePolicy.deferrable.contains(method) {
            if versioned {
                var next=state
                if let intent=next.pending.first(where:{$0.id==requestID}) {NativeOfflinePolicy.applyLocally(intent,life:&next.life,finance:&next.finance);try save(next)}
                notice="Salvato sul dispositivo, in attesa di rete";operationReceipt=NativeOperationReceipt(.offline)
            } else {try queueOffline(method, payload, args: args)}
            return
        } catch {
            if versioned && NativeSyncPolicy.isTransient(error){scheduleSync()}
            throw error
        }
        guard result != .bool(false) else { throw Message(text: "Il server non ha confermato la modifica.") }
        if versioned {
            var next=state
            if let i=next.pending.firstIndex(where:{$0.id==requestID}) {next.pending[i].accepted=true;try save(next)}
        }
        do {
            try await refresh(NativeSyncPolicy.scope(for: method))
            if versioned {var next=state;next.pending.removeAll{$0.id==requestID&&$0.accepted};try save(next)}
            operationReceipt = NativeOperationReceipt(.updated)
        } catch {
            notice = "Operazione inviata. Aggiornamento non riuscito: sincronizza prima di ripetere l’azione."
            operationReceipt = NativeOperationReceipt(.refreshRequired)
        }
    }
    /// OFFLINE-109: keeps a change made without network, shows it where it is safe (see NativeOfflinePolicy), sends it later.
    func queueOffline(_ method: String, _ payload: Record, args: [JSONValue]?) throws {
        // A row created offline has no server id yet: changes to it wait for its first send.
        guard payload.integer("id") >= 0, (args?.first?.number ?? 0) >= 0 else { throw Message(text: "Attendi che la modifica precedente arrivi al server, poi riprova.") }
        var next = state
        let revisioned=(NativeLifeProof.supported(life)&&NativeLifeProof.protected.contains(method))||NativePersonalProof.versioned(method,args:args)
        let identity=revisioned ? (NativeLifeProof.positional.contains(method) ? (args?.last?.string ?? "") : payload.text("requestId")) : UUID().uuidString
        let write = PendingWrite(id: identity, method: method, payload: payload, args: args)
        if let prior=next.pending.first(where:{$0.id==identity}) {
            guard prior.method==method,prior.payload==payload,prior.args==args else{throw Message(text:"La modifica in attesa ha un contenuto diverso.")}
            notice="Modifica già in attesa di sincronizzazione";operationReceipt=NativeOperationReceipt(.offline);return
        }
        NativeOfflinePolicy.applyLocally(write, life: &next.life, finance: &next.finance)
        next.pending.append(write)
        try save(next)
        notice = "Salvato sul dispositivo · parte quando torna la rete"
        operationReceipt = NativeOperationReceipt(.offline)
        setStatus("Modifiche sul dispositivo · in attesa di rete")
    }
    func deleteVerified110(_ expected: Record) async throws {
        let row = MovementReview110.row(expected)
        guard row >= 2, !busy, !syncing, !isDemo, state.pending.isEmpty, !NativeNetworkMonitor.shared.offline else {
            throw Message(text: "Sincronizza e riprova con la rete disponibile.")
        }
        busy = true; defer { busy = false }
        let current = try await readDetailed("getMovement", args: [.int(row)], useCache: false).value.object
        guard current == expected else { throw Message(text: "Movimento cambiato. Aggiorna il registro.") }
        guard let proof=NativeLedgerProof.command(expected,requestID:UUID().uuidString) else {throw Message(text:"Manca la revisione del movimento. Aggiorna il registro.")}
        let result = try await read("deleteMovement", args: [.int(row),.object(proof)])
        guard MovementReview110.deletionConfirmed(result) else {
            throw Message(text: "Eliminazione non confermata. Verifica il registro.")
        }
        do { try await refresh(.finance) } catch { notice = "Movimento eliminato. Sincronizza il saldo." }
    }

    func logMovement(before: Record, after: Record, replacing: String = "") throws {
        var next = state
        let now = Date().timeIntervalSince1970
        next.changes110.removeAll { $0.amount("time") <= now - 30 * 86400 || $0.text("id") == replacing }
        next.changes110.insert(["id": .string(UUID().uuidString), "time": .number(now), "before": .object(before), "after": .object(after)], at: 0)
        try save(next)
    }
    func cancelPendingExpense(_ id: String) async throws {
        guard !busy, !syncing, let write = state.pending.first(where: { $0.id == id }), !write.accepted, write.payload.integer("expenseRoutingVersion") == 1 else { throw Message(text: "Attendi la sincronizzazione in corso.") }
        busy = true; defer { busy = false }
        let result = try await read("cancelExpenseRequest", args: [.object(["requestId": .string(id)])])
        guard result == .bool(true) else { throw Message(text: "Annullamento non confermato.") }
        var next = state
        next.pending.removeAll { $0.id == id }
        next.changes110.removeAll { $0.record("after").text("requestId") == id }
        try save(next)
        notice = "Invio annullato prima della registrazione. Puoi reinserire la spesa con la destinazione corretta."
    }
    private func preserveLegacyMeasurements() throws {
        var next = state
        var copied = Set<String>()
        for write in next.pending where write.method == "saveHealthEntry" {
            do {
                try LocalLifeMutation.apply(write.method, write.payload, to: &next.life)
                copied.insert(write.id)
            } catch { /* Keep malformed legacy payloads in the backup, never send them. */ }
        }
        guard !copied.isEmpty else { return }
        next.pending.removeAll { copied.contains($0.id) }
        try save(next)
    }
    private func scheduleSync() {
        guard automaticallySyncsWrites, syncTask == nil else { return }
        syncTask = Task { [weak self] in
            guard let self else { return }
            while self.syncing || self.busy {
                do { try await Task.sleep(nanoseconds: 50_000_000) } catch { self.syncTask = nil; return }
            }
            var scope: NativeRefreshScope = []
            for write in self.transferablePending { scope.formUnion(NativeSyncPolicy.scope(for: write.method)) }
            await self.sync(automatic: true, writeTriggered: true, scope: scope.isEmpty ? .all : scope)
            self.syncTask = nil
            // Writes may arrive during the final read. Drain only after a successful sync;
            // failures wait for foreground/reachability/manual retry instead of spinning.
            if self.syncStatus == "Modifiche sul dispositivo · in attesa di invio" { self.scheduleSync() }
        }
    }
    func discardLocalWrite(_ id: String) async throws {
        guard !busy, !syncing, let write = state.pending.first(where: { $0.id == id }),
              !write.accepted, LocalLifeMutation.supports(write.method) || NativeOfflinePolicy.deferrable.contains(write.method) else {
            throw Message(text: "Attendi la sincronizzazione. I movimenti finanziari non si annullano da qui.")
        }
        busy = true; defer { busy = false }
        // Read first: without a confirmed server snapshot we cannot safely undo locally.
        if NativeSyncPolicy.scope(for: write.method) == .finance {
            let month = financeMonth
            let args: [JSONValue] = [.int(Int(month.prefix(4)) ?? 0), .int(Int(month.suffix(2)) ?? 0)]
            let value = try await readDetailed("getFinanceOverview", args: args, useCache: false).value
            var data = try NativeValidation.financeResponse(value)
            guard month == financeMonth, case .array? = data.record("extraPlan")["allocations"] else { throw CancellationError() }
            var next = state, unused: Record = [:]
            next.pending.removeAll { $0.id == id }
            for item in next.pending where !item.accepted && NativeOfflinePolicy.deferrable.contains(item.method) {
                NativeOfflinePolicy.applyLocally(item, life: &unused, finance: &data)
            }
            next.finance = data; next.financeMonth = month; next.financeRefreshedAt = Date()
            next.plan = data.record("extraPlan")
            try save(next); financeGeneration += 1
            return
        }
        let fresh = try await readDetailed("getLifeData", args: [.string(calendarMonth)], useCache: false).value.object
        guard case .array? = fresh["tasks"] else { throw Message(text: "Risposta server non compatibile.") }
        var next = state; next.pending.removeAll { $0.id == id }; next.life = fresh
        if let legacy = state.life["health"] { next.life["health"] = legacy }
        try replayPending(next.pending, life: &next.life)
        try save(next)
        notice = "Modifica locale rimossa. Dati del server ripristinati."
    }
    func run(_ method: String, _ payload: Record = [:], args: [JSONValue]? = nil) async {
        do { try await perform(method, payload, args: args) }
        catch is CancellationError { return }
        catch { self.error = NativeFailure.message(error, writing: true) }
    }
    func shift(_ day: String) -> ShiftKind? {
        if derivedShifts == nil {
            // The first row for a day wins, as in the previous linear search.
            var index: [String: String] = [:]
            for row in life.records("shifts") where index[row.text("day")] == nil { index[row.text("day")] = row.text("kind") }
            derivedShifts = index
        }
        return derivedShifts?[day].flatMap { ShiftKind(rawValue: $0) }
    }
    func changeMonth(_ delta: Int, finance: Bool) async {
        guard !busy, !syncing else { return }
        if finance {
            let next = String(CivilDate.adding(delta, to: financeMonth + "-01", component: .month).prefix(7))
            guard next >= "2024-01", next <= "2035-12" else { return }
            financeMonth = next
        }
        else { calendarMonth = String(CivilDate.adding(delta, to: calendarMonth + "-01", component: .month).prefix(7)) }
        revision += 1
        if isDemo {
            var next = state; next.financeMonth = financeMonth; next.calendarMonth = calendarMonth
            do { try save(next) } catch { self.error = NativeFailure.message(error) }
            return
        }
        await sync(scope: finance ? .finance : .life)
        // Keep the requested month on failure; never trap navigation at the last
        // successful snapshot or show its balances under a different month.
    }
    func expandedEvents(low: String, high: String, source: [Record]) -> [Record] {
        source.flatMap { event -> [Record] in
            CivilDate.occurrenceDays(start: event.text("day"), frequency: event.text("frequency"), until: event.text("until_day"), low: low, high: high).compactMap { day in
                var e = event; e["series_day"] = event["day"]; e["day"] = .string(day)
                let key = "\(event.integer("id")):\(day)"
                let status = life.record("occurrences").text(key, fallback: "open")
                if status == "skipped" { return nil }
                e["occurrence_status"] = .string(status); return NativeActivityCatalog.calendarRecord(e)
            }
        }.sorted { ($0.text("day"), $0.text("start_time")) < ($1.text("day"), $1.text("start_time")) }
    }
    func loadWeather() async {
        guard !weatherBusy else { return }
        if let date = weatherDate, Date().timeIntervalSince(date) < 900 { return }
        if isDemo {
            weatherDetails = NativeWeather(temperature: 18, low: 12, high: 22, code: 0, change: "Nuvoloso dalle 18:00 · Demo")
            weatherDate = Date(); weather = "18° · Demo"; return
        }
        weatherBusy = true; defer { weatherBusy = false }
        guard let url = URL(string: "https://api.open-meteo.com/v1/forecast?latitude=43.72&longitude=10.95&current=temperature_2m,weather_code&daily=temperature_2m_max,temperature_2m_min&hourly=weather_code&forecast_days=2&timezone=Europe%2FRome") else { return }
        do {
            var request = URLRequest(url: url); request.timeoutInterval = 12
            let (data, response) = try await URLSession.shared.data(for: request)
            guard (response as? HTTPURLResponse)?.statusCode == 200,
                  let parsed = NativeWeather.parse(try JSONDecoder().decode(JSONValue.self, from: data).object) else { throw URLError(.badServerResponse) }
            weatherDetails = parsed; weatherDate = Date(); weather = "\(Int(parsed.temperature.rounded()))°"
        } catch { weather = "Meteo non disponibile" }
    }
}

/// The server answered 304 to a conditional read: the cached copy is current.
struct NativeNotModified: Error {}

enum ReportRevision110 {
    static func key(_ stamp: Record, method: String, args: [JSONValue], origin: String) -> String? {
        let area = method == "getBloom" ? "bloom" : "food"
        guard !stamp.text("scope").isEmpty, !stamp.text("day").isEmpty, stamp.integer(area) > 0,
              let body = try? JSONEncoder().encode(args) else { return nil }
        let name = [method, stamp.text("scope"), stamp.text("day"), String(stamp.integer(area))].joined(separator: "|")
        return NativeReadCache.key(origin: origin, method: name, body: body)
    }
    static func monthly(_ rows: [Record], months: [String]) -> [String: [Record]] {
        var result: [String: [Record]] = [:]
        for month in months { result[month] = [] }
        for row in rows { result[String(row.text("date").prefix(7))]?.append(row) }
        return result
    }
}
