import CryptoKit
import Foundation
import Network

/// OFFLINE-109 (Nas 14/12, punto 18): the app works without network. Reads fall back to the last copy received,
/// changes wait on the phone and leave as soon as the network is back.
enum NativeOfflinePolicy {
    /// The request never left the phone: queuing it cannot create a second copy on the server.
    static func notSent(_ error: Error) -> Bool {
        guard let error = error as? URLError else { return false }
        return [.notConnectedToInternet, .cannotFindHost, .dnsLookupFailed, .cannotConnectToHost, .dataNotAllowed, .internationalRoamingOff].contains(error.code)
    }
    /// No answer from the server (no network, server down): the cached copy is better than an error.
    static func unreachable(_ error: Error) -> Bool {
        if let issue = error as? NativeServerUnavailable { return [502, 503, 504].contains(issue.status) }
        guard let error = error as? URLError else { return false }
        return notSent(error) || [.timedOut, .networkConnectionLost, .secureConnectionFailed].contains(error.code)
    }
    /// Reads kept on the phone for offline use. Status checks are left out: an old answer there would be wrong.
    static func cacheable(_ method: String) -> Bool {
        guard method.hasPrefix("get") || method.hasPrefix("list") || method == "healthSyncSummary" else { return false }
        return !["getFoodDiaryRecoveryRows", "getMovementIdentity110", "getRevisions110", "getExpenseRequestStatus", "getShiftCalendar", "getExpenseRouting"].contains(method)
    }
    /// Changes that used to need the network and now wait on the phone when it is missing.
    static let deferrable: Set<String> = ["deleteTask", "deleteEvent", "deleteRoutine", "saveRoutine", "reorderTasks", "reorderCategories",
        "renameCategory", "addCategory", "deleteCategory", "splitEventSeries", "deleteMovement", "changeExpenseDestination", "saveFinancePlan",
        "editFinancePlan", "renameFinancePlan", "setFinanceFundEnd", "resumeFinancePlanPayment", "deleteFinancePlanPayment", "applyEventOps"]
    /// Of those, the ones shown at once on the phone. Creations are not: a local id could point at another row on the server.
    private static let shownLocally: Set<String> = ["deleteTask", "deleteEvent", "deleteRoutine", "reorderTasks", "reorderCategories", "renameCategory", "deleteCategory"]
    static func applyLocally(_ write: PendingWrite, life: inout Record, finance: inout Record) {
        if write.method == "deleteMovement", let row = write.args?.first?.number {
            finance["transactions"] = .array(finance.records("transactions").filter { $0.amount("row") != row }.map(JSONValue.object))
            return
        }
        guard shownLocally.contains(write.method) || (write.method == "saveRoutine" && write.payload.integer("id") > 0) else { return }
        var scratch = NativeArchive(life: life)
        guard (try? DemoActions.apply(write.method, write.payload, args: write.args, state: &scratch)) != nil else { return }
        if write.method == "deleteEvent", let id = write.args?.first?.number {
            for key in ["upcomingEvents", "activityEvents"] { scratch.life[key] = .array(scratch.life.records(key).filter { $0.amount("id") != id }.map(JSONValue.object)) }
        }
        life = scratch.life
    }
    static func title(_ write: PendingWrite) -> String? {
        switch write.method {
        case "deleteTask": return "Attività eliminata"
        case "deleteEvent": return "Evento eliminato"
        case "deleteRoutine": return "Abitudine eliminata"
        case "saveRoutine": return "Abitudine " + write.payload.text("title")
        case "reorderTasks", "reorderCategories": return "Nuovo ordine"
        case "renameCategory", "addCategory": return "Categoria " + write.payload.text("label")
        case "deleteCategory": return "Categoria eliminata"
        case "splitEventSeries": return "Evento " + write.payload.text("title")
        case "deleteMovement": return "Movimento eliminato"
        case "changeExpenseDestination": return "Destinazione spesa"
        case "saveFinancePlan", "editFinancePlan", "renameFinancePlan", "setFinanceFundEnd": return "Piano finanziario"
        case "resumeFinancePlanPayment", "deleteFinancePlanPayment": return "Pagamento del piano"
        case "applyEventOps": return "Evento personale"
        default: return nil
        }
    }
}

/// OFFLINE-109: last answer of each read, as received (raw bytes), one file per method and arguments.
final class NativeReadCache: @unchecked Sendable {
    private let folder: URL
    private let queue = DispatchQueue(label: "lifeos.read-cache", qos: .utility)
    private static let limit = 120
    init(folder: URL) {
        self.folder = folder
        try? FileManager.default.createDirectory(at: folder, withIntermediateDirectories: true)
    }
    static func key(origin: String, method: String, body: Data) -> String {
        var hash = SHA256()
        hash.update(data: Data((origin + "|" + method + "|").utf8)); hash.update(data: body)
        return hash.finalize().map { String(format: "%02x", $0) }.joined()
    }
    private func file(_ key: String) -> URL { folder.appendingPathComponent(key + ".json") }
    func store(_ data: Data, key: String) {
        let target = file(key), directory = self.folder
        queue.async {
            try? data.write(to: target, options: [.atomic, .completeFileProtectionUntilFirstUserAuthentication])
            let keys: [URLResourceKey] = [.contentModificationDateKey]
            guard let files = try? FileManager.default.contentsOfDirectory(at: directory, includingPropertiesForKeys: keys), files.count > Self.limit else { return }
            let dated = files.map { ($0, (try? $0.resourceValues(forKeys: Set(keys)).contentModificationDate) ?? .distantPast) }
            for (old, _) in dated.sorted(by: { $0.1 < $1.1 }).prefix(files.count - Self.limit) { try? FileManager.default.removeItem(at: old) }
        }
    }
    func value(_ key: String) -> JSONValue? {
        queue.sync {} // a store still waiting is written first
        guard let data = try? Data(contentsOf: file(key)) else { return nil }
        return try? NativeFastJSON.parse(data)
    }
    func snapshot(_ key: String, maxAge: TimeInterval? = nil) async -> JSONValue? {
        let target = file(key)
        return await withCheckedContinuation { result in
            queue.async {
                if let maxAge {
                    guard let modified = try? target.resourceValues(forKeys: [.contentModificationDateKey]).contentModificationDate,
                          (0...maxAge).contains(-modified.timeIntervalSinceNow) else { result.resume(returning: nil); return }
                }
                let value = (try? Data(contentsOf: target)).flatMap { try? NativeFastJSON.parse($0) }
                result.resume(returning: value)
            }
        }
    }
    func clear() {
        let directory = self.folder
        queue.async {
            for file in (try? FileManager.default.contentsOfDirectory(at: directory, includingPropertiesForKeys: nil)) ?? [] { try? FileManager.default.removeItem(at: file) }
        }
    }
}

/// OFFLINE-109: knows whether the phone has a network path and calls back once when it comes back.
final class NativeNetworkMonitor: @unchecked Sendable {
    static let shared = NativeNetworkMonitor()
    private let monitor = NWPathMonitor()
    private let lock = NSLock()
    private var satisfied = true
    private var started = false
    var offline: Bool { lock.lock(); defer { lock.unlock() }; return !satisfied }
    func start(onReconnect: @escaping @Sendable () -> Void) {
        lock.lock(); defer { lock.unlock() }
        guard !started else { return }
        started = true
        monitor.pathUpdateHandler = { [weak self] path in
            guard let self else { return }
            self.lock.lock(); let was = self.satisfied; self.satisfied = path.status == .satisfied; let now = self.satisfied; self.lock.unlock()
            if now && !was { onReconnect() }
        }
        monitor.start(queue: DispatchQueue(label: "lifeos.network-monitor", qos: .utility))
    }
}

/// A lost response is not proof that the server discarded a change.
enum NativeFailure {
    static func uncertain(_ error: Error) -> Bool {
        if error is NativeServerUnavailable || error is DecodingError { return true }
        guard let url = error as? URLError else { return false }
        return [.networkConnectionLost, .timedOut, .badServerResponse, .cannotParseResponse].contains(url.code)
    }

    static func message(_ error: Error, writing: Bool = false) -> String {
        if writing && uncertain(error) {
            return "Conferma non ricevuta. Sincronizza e controlla la modifica prima di ripeterla."
        }
        if NativeOfflinePolicy.notSent(error) {
            return writing ? "Modifica non inviata. Controlla la connessione e riprova." : "Connessione assente. Controlla la rete e aggiorna."
        }
        if error is DecodingError { return "Dati non leggibili. Controlla la sincronizzazione prima di apportare modifiche." }
        if let file = error as? CocoaError {
            switch file.code {
            case .fileWriteOutOfSpace: return "Spazio insufficiente. Libera spazio su iPhone e riprova."
            case .fileReadNoPermission, .fileWriteNoPermission: return "Archivio non accessibile. Sblocca iPhone e verifica i permessi."
            default: break
            }
        }
        return error.localizedDescription
    }
}
