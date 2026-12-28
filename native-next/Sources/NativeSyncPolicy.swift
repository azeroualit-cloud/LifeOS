import Foundation

struct NativeRefreshScope: OptionSet {
    let rawValue: Int
    static let life = NativeRefreshScope(rawValue: 1)
    static let finance = NativeRefreshScope(rawValue: 2)
    static let all: NativeRefreshScope = [.life, .finance]
}
enum NativeSyncPolicy {
    static func scope(for method: String) -> NativeRefreshScope {
        let life: Set<String> = ["applyEventOps", "applyTypeOps", "splitEventSeries", "saveActivity", "saveHealthEntry","setRoutineCheck", "saveRoutine", "deleteRoutine", "paintShift", "saveTask", "setTaskStatus", "deleteTask", "deleteCompletedTasks", "reorderTasks", "addCategory", "renameCategory", "deleteCategory", "reorderCategories", "saveEvent", "splitEventSeries", "setEventOccurrence", "deleteEvent"]
        return life.contains(method) ? .life : .finance
    }
    static func isTransient(_ error: Error) -> Bool {
        if let issue = error as? NativeServerUnavailable { return [502, 503, 504].contains(issue.status) }
        guard let error = error as? URLError else { return false }
        return [.timedOut, .networkConnectionLost, .notConnectedToInternet, .cannotConnectToHost, .cannotFindHost, .dnsLookupFailed].contains(error.code)
    }
    static let signInExpired = "Accesso scaduto: inserisci di nuovo la password. Le modifiche restano sul telefono."
    /// RETRY-SAFE-108 (revisione 13/12): methods that can be sent twice with the same arguments without a second effect:
    /// reads, writes keyed by a request id or by stable ids, and settings saved with their modification time.
    static let repeatableWrites: Set<String> = ["saveSettings", "importHealthSamples", "deleteHealthSamples", "importFoods", "importFoodDiary",
        "importBloom", "saveBloomItem", "saveBloomCollection", "saveFood", "saveFoodDiaryEntry", "deleteFood", "deleteFoodDiaryEntry",
        "deleteBloomItem", "deleteBloomCollection", "trashBloomItem", "applyEventOps", "applyTypeOps", "setRoutineCheck", "paintShift",
        "addAlertLog"]
    static func canRepeat(method: String, args: [JSONValue]) -> Bool {
        if NativePersonalProof.versioned(method,args:args){return true}
        if NativeLifeProof.positional.contains(method) {return NativeLifeProof.valid(method,payload:[:],args:args)}
        if method == "deleteMovement" { return args.count == 2 && NativeLedgerProof.valid(args[1].object) }
        if method == "editMovement" { return args.count == 1 && NativeLedgerProof.valid(args[0].object) }
        if method.hasPrefix("get") || method.hasPrefix("list") || method == "healthSyncSummary" || repeatableWrites.contains(method) { return true }
        // Queued writes (movements, activities) carry a requestId the server uses to drop a second copy.
        if case .object(let payload)? = args.first, !payload.text("requestId").isEmpty { return true }
        return false
    }
    static func canRetry(method: String, error: Error) -> Bool {
        if method.hasPrefix("get"), let issue = error as? NativeServerUnavailable { return [502, 503, 504].contains(issue.status) }
        guard method.hasPrefix("get"), let error = error as? URLError else { return false }
        return [.timedOut, .networkConnectionLost, .cannotConnectToHost].contains(error.code)
    }
}
struct NativeServerUnavailable: LocalizedError {
    let status: Int
    var errorDescription: String? { "Il server è momentaneamente occupato. I dati sul dispositivo sono conservati." }
}

struct NativeRequestRejected: LocalizedError {
    let status: Int
    let message: String
    var errorDescription: String? { message }
}
