import Foundation
import LocalAuthentication

extension NativePrivateLog {
    /// Add / update / remove by id. `current` is only used by the demo and by an older Worker that lacks applyEventOps.
    static func apply(_ store: NativeStore, _ ops: [Record], current: [Record]) async throws -> (entries: [Record], modified: Double) {
        if store.isDemo { return (applyLocally(ops, to: current), 0) }
        if NativeLifeProof.supported(store.life) || current.contains(where:{NativeLifeProof.token($0.text(NativePersonalProof.field))}) {
            let args=try NativePersonalProof.eventArgs(ops,current:current)
            try await store.perform("applyEventOps",args[1].object,args:args)
            if NativeNetworkMonitor.shared.offline {return (applyLocally(ops,to:current).map(NativePersonalProof.clean),0)}
            return try await read(store)
        }
        let args: [JSONValue] = [.array(ops.map(JSONValue.object))]
        // OFFLINE-109: operations by id can wait on the phone: they are sent as they are when the network is back.
        if NativeNetworkMonitor.shared.offline { try store.queueOffline("applyEventOps", [:], args: args); return (applyLocally(ops, to: current), 0) }
        do {
            let r = try await store.read("applyEventOps", args: args).object
            return (NativePersonalProof.entries(r), r.amount("modified"))
        } catch {
            if NativeOfflinePolicy.notSent(error) { try store.queueOffline("applyEventOps", [:], args: args); return (applyLocally(ops, to: current), 0) }
            let text = error.localizedDescription.lowercased()
            guard NativePrivateLog.isMissingOperation(text) else { throw error }
            // Older Worker: whole-document save, but now the outcome is checked.
            let fresh = try await read(store)
            let list = applyLocally(ops, to: fresh.entries)
            let when = max(Date().timeIntervalSince1970 * 1000, fresh.modified + 1)
            let r = try await store.read("saveSettings", args: [.string("private-log"), .object(["entries": .array(list.map(JSONValue.object))]), .number(when)]).object
            if r["saved"] != nil, !r.flag("saved") { throw NativeEventTypesError(errorDescription: "Non salvato: i dati erano cambiati altrove. Riprova.") }
            return (list, r.amount("modified"))
        }
    }
    /// IPA-102 (Nas 7/12, «Operazione non riuscita» adding a personal event): the app's Worker (lifeos-native-test) is older than
    /// applyEventOps and answers «Operazione non disponibile.» for unknown operations. Treat that like «sconosciuta» and fall back.
    nonisolated static func isMissingOperation(_ lowercased: String) -> Bool {
        lowercased.contains("sconosciut") || lowercased.contains("unknown") || lowercased.contains("non disponibile")
    }
    static func applyLocally(_ ops: [Record], to list: [Record]) -> [Record] {
        var out = list
        for op in ops {
            let kind = op.text("op"), id = op.text("id", fallback: op.record("entry").text("id"))
            let index = out.firstIndex { $0.text("id") == id }
            switch kind {
            case "add": if let index { out[index] = op.record("entry") } else { out.append(op.record("entry")) }
            case "update":
                guard let index else { continue }
                for (key, value) in op.record("patch") { if value == .null { out[index][key] = nil } else { out[index][key] = value } }
            case "remove": if let index { out.remove(at: index) }
            default: break
            }
        }
        return out
    }
}

extension NativeEventTypes {
    /// upsertType / removeType / addPeople / renamePerson (the Worker archives a type that has events instead of deleting it).
    static func applyTypes(_ store: NativeStore, _ ops: [Record], current: NativeEventTypesDoc) async throws -> (doc: NativeEventTypesDoc, modified: Double) {
        if store.isDemo { return (current, 0) }
        if NativeLifeProof.supported(store.life)||NativeLifeProof.token(current.revision){
            guard !NativeNetworkMonitor.shared.offline else{throw Message(text:"Collegati alla rete per modificare i tipi personali.")}
            let args=try NativePersonalProof.typeArgs(ops,token:current.revision)
            try await store.perform("applyTypeOps",args[1].object,args:args)
            return try await read(store)
        }
        do {
            let r = try await store.read("applyTypeOps", args: [.array(ops.map(JSONValue.object))]).object
            return (NativeEventTypesDoc(r.record("doc")), r.amount("modified"))
        } catch {
            guard NativePrivateLog.isMissingOperation(error.localizedDescription.lowercased()) else { throw error }
            // Older Worker: save the edited document whole, on top of the latest revision.
            let fresh = try await read(store)
            return try await save(store, current, after: fresh.modified)
        }
    }
}

/// Face ID / code, shared by the day sheet.
@MainActor enum NativePersonalLock {
    static func unlock(isDemo: Bool, _ done: @escaping (Bool) -> Void) {
        // Demo data has nothing private; the tour must not stop on the passcode screen.
        if isDemo { done(true); return }
        let context = LAContext()
        var error: NSError?
        guard context.canEvaluatePolicy(.deviceOwnerAuthentication, error: &error) else { done(true); return }
        context.evaluatePolicy(.deviceOwnerAuthentication, localizedReason: "Mostra nomi e dettagli degli eventi personali") { ok, _ in
            Task { @MainActor in done(ok) }
        }
    }
}
