import Foundation

@MainActor extension NativeOnlineSync {
    // MARK: Bloom

    private nonisolated static var appleEpoch: Double { 978_307_200.0 }
    nonisolated static func unix(_ reference: Double) -> Double { reference > 1.5e9 ? reference : reference + appleEpoch }
    nonisolated static func reference(_ unix: Double) -> Double { unix > 1.5e9 ? unix - appleEpoch : unix }

    /// Local note → server payload. Attachment bytes stay on the device.
    nonisolated static func payload(_ item: Record) -> Record {
        var out = item
        out.removeValue(forKey: "data")
        out.removeValue(forKey: "lifeosServerToken")
        if case .array(let files)? = item["noteFiles"] {
            out["noteFiles"] = .array(files.map { file in var f = file.object; f.removeValue(forKey: "data"); return .object(f) })
        }
        for key in ["modifiedAt", "trashedAt", "createdAt", "capturedAt"] {
            if let v = item[key], case .number(let n) = v { out[key] = .number(unix(n)) }
        }
        return out
    }

    /// Server note → local note, keeping the attachments this device already has.
    nonisolated static func note(_ row: Record, local: Record?) -> Record {
        var out = row.record("app")
        out.removeValue(forKey: "noteFiles") // file bytes exist only where they were attached
        for (key, value) in local ?? [:] where ["data", "lifeosFileSHA256", "lifeosFileBytes", "noteFiles", "fileName", "contentType"].contains(key) { out[key] = value }
        out["id"] = .string(row.text("id"))
        if !row.text("token").isEmpty { out["lifeosServerToken"] = .string(row.text("token")) }
        let kind = row.text("kind")
        out["kind"] = .string(["text", "link", "image", "file"].contains(kind) ? kind : (row.text("url").isEmpty ? "text" : "link"))
        out["title"] = .string(row.text("title"))
        out["urlString"] = .string(row.text("url"))
        out["notes"] = .string(row.text("notes"))
        let tags = row["tags"]?.array ?? []
        out["tagIDs"] = .array(tags)
        if out.text("collectionID").isEmpty || !tags.contains(.string(out.text("collectionID"))) { out["collectionID"] = tags.first ?? .null }
        out["place"] = row["place"].flatMap { $0 == .null ? nil : $0 } ?? .null
        out["archived"] = .bool(row.flag("archived"))
        out["trashedAt"] = row["trashedAt"].flatMap { $0 == .null ? nil : .number(reference($0.number)) } ?? .null
        out["modifiedAt"] = .number(reference(row.amount("modifiedAt")))
        for key in ["createdAt", "capturedAt"] { if let v = out[key], case .number(let n) = v { out[key] = .number(reference(n)) } }
        // A note created elsewhere whose file is not on this device is shown as a note.
        if ["image", "file"].contains(out.text("kind")), out.text("lifeosFileSHA256").isEmpty, out["data"] == nil {
            out["kind"] = .string(out.text("urlString").isEmpty ? "text" : "link")
        }
        // Shape the app validates: text only on text notes, a capture date on every note.
        if out.text("kind") == "text" {
            out["text"] = .string(row.text("body"))
            if out.text("text").trimmingCharacters(in: .whitespacesAndNewlines).isEmpty && out.text("title").isEmpty { out["title"] = .string("Nota") }
        } else {
            out["text"] = .null
            if !row.text("body").isEmpty && out.text("notes").isEmpty { out["notes"] = .string(row.text("body")) }
        }
        if out["capturedAt"] == nil || out["capturedAt"] == .null { out["capturedAt"] = out["createdAt"] ?? out["modifiedAt"] ?? .number(0) }
        return out
    }

    func syncBloom(_ read: Reader) async throws {
        var archive = bloom.archive
        if archive.lifeosTransferred93 != true {
            let initialItems = Dictionary(archive.items.map{($0.text("id"),$0)},uniquingKeysWith:{a,_ in a})
            let initialCollections = Dictionary(archive.collections.map{($0.text("id"),$0)},uniquingKeysWith:{a,_ in a})
            let collections = archive.collections.map(JSONValue.object)
            let items = archive.items.map { JSONValue.object(Self.payload($0)) }
            var first = true
            for start in stride(from: 0, to: max(items.count, 1), by: 60) {
                let chunk = Array(items[min(start, items.count)..<min(items.count, start + 60)])
                let batch: Record = ["collections": .array(first ? Array(collections.prefix(300)) : []), "items": .array(chunk)]
                first = false
                if chunk.isEmpty && collections.isEmpty { break }
                _ = try await read("importBloom", [.object(batch)])
            }
            for extra in stride(from: 300, to: collections.count, by: 300) {
                _ = try await read("importBloom", [.object(["collections": .array(Array(collections[extra..<min(collections.count, extra + 300)])), "items": .array([])])])
            }
            archive = bloom.archive
            archive.lifeosTransferred93 = true
            archive.lifeosPendingItems = (archive.lifeosPendingItems ?? []).filter { id in
                archive.items.first(where:{$0.text("id")==id}) != initialItems[id]
            }
            archive.lifeosPendingCollections = (archive.lifeosPendingCollections ?? []).filter { id in
                archive.collections.first(where:{$0.text("id")==id}) != initialCollections[id]
            }
            // Deletions or edits made while the import was awaiting the network
            // remain pending. A completed import never clears an unrelated draft.
            try bloom.applyServer(archive)
        }
        if bloom.archive.lifeosRevisioned == nil {
            try await readBloom(read)
            lastBloomRead = Date()
        }
        let current = bloom.archive
        let hadChanges = [current.lifeosPendingItems, current.lifeosDeletedItems, current.lifeosPendingCollections, current.lifeosDeletedCollections]
            .contains { !($0 ?? []).isEmpty }
        try await sendBloomChanges(read)
        guard hadChanges || Date().timeIntervalSince(lastBloomRead) >= bloomReadInterval else { return }
        try await readBloom(read)
        lastBloomRead = Date()
    }

    private func sendBloomChanges(_ read: Reader) async throws {
        let snapshot = bloom.archive
        var modified = snapshot.lifeosServerModified ?? [:]
        var tokens = snapshot.lifeosServerTokens ?? [:], collectionTokens = snapshot.lifeosCollectionTokens ?? [:]
        var deleteRequests = snapshot.lifeosCollectionDeleteRequests ?? [:]
        var conflicts = snapshot.lifeosConflictingItems ?? [:]
        var collectionConflicts = snapshot.lifeosConflictingCollections ?? [:]
        var failedItems = Set<String>(), failedDeletes = Set<String>(), failedCollections = Set<String>(), failedCollectionDeletes = Set<String>()
        // A refused or failed change stays pending and is shown; it is never dropped silently.
        var refusal: String?, unsent = false
        func attempt(_ body: () async throws -> Void, failed: () -> Void) async throws {
            do { try await body() }
            catch let error as NativeRequestRejected where !error.message.contains("Operazione non disponibile") { refusal = refusal ?? error.message; failed() }
            catch let error as NativeRequestRejected { throw error }
            catch { unsent = true; failed() }
        }
        for id in snapshot.lifeosPendingCollections ?? [] {
            if collectionConflicts[id] != nil { failedCollections.insert(id);continue }
            guard let c = snapshot.collections.first(where: { $0.text("id") == id }) else { continue }
            try await attempt({
                let args: [JSONValue] = [.object(c)] + (collectionTokens[id].map { [.string($0)] } ?? [])
                let answer = try await read("saveBloomCollection", args).object
                if !answer.text("token").isEmpty { collectionTokens[id] = answer.text("token") }
            }, failed: { failedCollections.insert(id) })
        }
        for id in snapshot.lifeosPendingItems ?? [] {
            if conflicts[id] != nil {failedItems.insert(id);continue}
            guard let item = snapshot.items.first(where: { $0.text("id") == id }) else { continue }
            var body = Self.payload(item)
            if let token = tokens[id] { body["expectToken"] = .string(token) }
            else if snapshot.lifeosRevisioned != true, let known = modified[id] { body["expectModifiedAt"] = .number(known) }
            try await attempt({
                let result = try await read("saveBloomItem", [.object(body)]).object
                if result.flag("conflict") {
                    let current = result.record("current")
                    conflicts[id] = current
                    failedItems.insert(id)
                    return
                }
                guard result.amount("modifiedAt") > 0 else { failedItems.insert(id); return }
                modified[id] = result.amount("modifiedAt")
                if !result.text("token").isEmpty { tokens[id] = result.text("token") }
                conflicts[id] = nil
            }, failed: { failedItems.insert(id) })
        }
        for id in snapshot.lifeosDeletedItems ?? [] {
            if conflicts[id] != nil {failedDeletes.insert(id);continue}
            try await attempt({
                do {
                    var args: [JSONValue] = [.string(id), .bool(true)]
                    if let token = tokens[id] { args.append(.string(token)) }
                    let trashed = try await read("trashBloomItem", args).object
                    if !trashed.text("token").isEmpty { tokens[id] = trashed.text("token") }
                    if trashed.amount("modifiedAt") > 0 { modified[id] = trashed.amount("modifiedAt") }
                    let deletion: [JSONValue] = [.string(id)] + (tokens[id].map { [.string($0)] } ?? [])
                    let result = try await read("deleteBloomItem", deletion).object
                    guard result.flag("ok") else { failedDeletes.insert(id); return }
                    modified.removeValue(forKey: id); tokens.removeValue(forKey: id); conflicts[id] = nil
                } catch let error as NativeRequestRejected {
                    if error.status == 409, let current = try? await read("getBloomItem", [.string(id)]).object {
                        conflicts[id] = current
                    }
                    throw error
                }
            }, failed: { failedDeletes.insert(id) })
        }
        for id in snapshot.lifeosDeletedCollections ?? [] {
            if collectionConflicts[id] != nil {failedCollectionDeletes.insert(id);continue}
            try await attempt({
                let request = deleteRequests[id] ?? UUID().uuidString
                if deleteRequests[id] == nil {
                    deleteRequests[id] = request
                    var durable = bloom.archive
                    durable.lifeosCollectionDeleteRequests = (durable.lifeosCollectionDeleteRequests ?? [:]).merging(deleteRequests){old,_ in old}
                    try bloom.applyServer(durable)
                }
                var args: [JSONValue] = [.string(id)]
                if let token = collectionTokens[id] { args.append(.string(token)); args.append(.string(request)) }
                let answer = try await read("deleteBloomCollection", args).object
                guard answer.flag("ok") else { failedCollectionDeletes.insert(id);return }
                collectionTokens.removeValue(forKey:id);deleteRequests.removeValue(forKey:id)
            }, failed: { failedCollectionDeletes.insert(id) })
        }
        var next = bloom.archive
        // Keep only what failed, plus anything changed while sending.
        func keep(_ current: [String]?, _ sent: [String]?, _ failed: Set<String>) -> [String] {
            let sentSet = Set(sent ?? [])
            return (current ?? []).filter { !sentSet.contains($0) || failed.contains($0) }
        }
        let changedWhileSending = Set(next.items.filter { item in snapshot.items.first { $0.text("id") == item.text("id") } != item }.map { $0.text("id") })
        next.lifeosPendingItems = keep(next.lifeosPendingItems, snapshot.lifeosPendingItems, failedItems.union(changedWhileSending))
        next.lifeosDeletedItems = keep(next.lifeosDeletedItems, snapshot.lifeosDeletedItems, failedDeletes)
        next.lifeosPendingCollections = keep(next.lifeosPendingCollections, snapshot.lifeosPendingCollections, failedCollections)
        next.lifeosDeletedCollections = keep(next.lifeosDeletedCollections, snapshot.lifeosDeletedCollections, failedCollectionDeletes)
        // A conflicting edit remains the exact local draft. Never resend without
        // its original revision and never replace it with a newer server row.
        next.lifeosConflictingItems = conflicts
        next.lifeosConflictingCollections = collectionConflicts
        // New local drafts made during an await were never part of this sending pass.
        for id in Set(next.lifeosPendingItems ?? []).union(next.lifeosDeletedItems ?? []) where !(snapshot.lifeosPendingItems ?? []).contains(id) && !(snapshot.lifeosDeletedItems ?? []).contains(id) {
            tokens[id]=next.lifeosServerTokens?[id];modified[id]=next.lifeosServerModified?[id]
        }
        for id in Set(next.lifeosPendingCollections ?? []).union(next.lifeosDeletedCollections ?? []) where !(snapshot.lifeosPendingCollections ?? []).contains(id) && !(snapshot.lifeosDeletedCollections ?? []).contains(id) {
            collectionTokens[id]=next.lifeosCollectionTokens?[id];deleteRequests[id]=next.lifeosCollectionDeleteRequests?[id]
        }
        next.lifeosServerModified = modified
        next.lifeosServerTokens = tokens
        next.lifeosCollectionTokens = collectionTokens
        next.lifeosCollectionDeleteRequests = deleteRequests
        next.items = next.items.map { item in
            var value = item
            let id = item.text("id")
            if !failedItems.contains(id), let token = tokens[id] { value["lifeosServerToken"] = .string(token) }
            return value
        }
        try bloom.applyServer(next)
        if !conflicts.isEmpty || !collectionConflicts.isEmpty { setBloomProblem("Una modifica locale e in conflitto con il sito. La bozza resta salvata.")}
        else if let refusal { setBloomProblem("Il server ha rifiutato una modifica: " + refusal)}
        else if unsent { setBloomProblem("Alcune modifiche non sono ancora partite, riprovo.")}
        else { setBloomProblem(nil)}
    }

    private func readBloom(_ read: Reader) async throws {
        let value = try await read("getBloom", []).object
        let start = bloom.archive
        let pending = Set(start.lifeosPendingItems ?? []).union(start.lifeosDeletedItems ?? [])
        let pendingCollections = Set(start.lifeosPendingCollections ?? []).union(start.lifeosDeletedCollections ?? [])
        var modified = start.lifeosServerModified ?? [:]
        var tokens = start.lifeosServerTokens ?? [:], collectionTokens = start.lifeosCollectionTokens ?? [:]
        let local = Dictionary(start.items.map { ($0.text("id"), $0) }, uniquingKeysWith: { a, _ in a })
        var items: [Record] = []
        for row in value.records("items") {
            let id = row.text("id")
            guard !id.isEmpty else { continue }
            if pending.contains(id) { if let mine = local[id] { items.append(mine) }; continue }
            let stamp = row.amount("modifiedAt")
            if let mine = local[id], modified[id] == stamp, tokens[id] == (row.text("token").isEmpty ? nil : row.text("token")) {
                items.append(mine); continue
            }
            var full = row
            if row.integer("bodyLength") > 300 || row.text("notes").count >= 300 {
                guard let detail = try? await read("getBloomItem", [.string(id)]).object else {
                    if let mine = local[id] { items.append(mine) }
                    continue
                }
                full = detail
            }
            items.append(Self.note(full, local: local[id]))
            modified[id] = full.amount("modifiedAt")
            if !full.text("token").isEmpty { tokens[id] = full.text("token") }
        }
        // The awaits above let the user keep editing: whatever changed on the phone in the meantime
        // is taken from the archive as it is now, never overwritten by the older snapshot.
        var next = bloom.archive
        let latestDeleted = Set(next.lifeosDeletedItems ?? [])
        let latestPending = Set(next.lifeosPendingItems ?? []).union(latestDeleted)
        let latestByID = Dictionary(next.items.map { ($0.text("id"), $0) }, uniquingKeysWith: { a, _ in a })
        items = items.compactMap { item in
            let id = item.text("id")
            if latestDeleted.contains(id) { return nil }
            if latestPending.contains(id), let mine = latestByID[id] { return mine }
            return item
        }
        // Notes still waiting to be sent stay; anything else missing was removed on the site.
        for id in latestPending where !items.contains(where: { $0.text("id") == id }) { if let mine = latestByID[id], !latestDeleted.contains(id) { items.append(mine) } }
        let latestDeletedCollections = Set(next.lifeosDeletedCollections ?? [])
        let latestPendingCollections = Set(next.lifeosPendingCollections ?? []).union(latestDeletedCollections).union(pendingCollections)
        var collectionConflicts = next.lifeosConflictingCollections ?? [:]
        let collectionRows = value.records("collections")
        if value.flag("revisioned") {
            let byID = Dictionary(collectionRows.map{($0.text("id"),$0)},uniquingKeysWith:{a,_ in a})
            for id in latestPendingCollections {
                if let current = byID[id], current.text("token") != (next.lifeosCollectionTokens?[id] ?? "") {
                    collectionConflicts[id]=current
                } else if byID[id] == nil && next.lifeosCollectionTokens?[id] != nil {
                    if latestDeletedCollections.contains(id) {
                        next.lifeosDeletedCollections?.removeAll{$0==id}
                        collectionConflicts.removeValue(forKey:id)
                        collectionTokens.removeValue(forKey:id)
                    } else { collectionConflicts[id] = ["id":.string(id),"deleted":.bool(true)] }
                }
            }
        }
        next.lifeosConflictingCollections=collectionConflicts
        var collections = collectionRows.map { row -> Record in
            if !latestPendingCollections.contains(row.text("id")), !row.text("token").isEmpty { collectionTokens[row.text("id")] = row.text("token") }
            var c = row.record("doc"); c["id"] = .string(row.text("id")); c["name"] = .string(row.text("name"))
            if case .number(let created)? = c["createdAt"] { c["createdAt"] = .number(Self.reference(created)) } else { c["createdAt"] = .number(0) }
            c.removeValue(forKey: "modifiedAt")
            return c
        }.filter { !latestPendingCollections.contains($0.text("id")) }
        collections += next.collections.filter { latestPendingCollections.contains($0.text("id")) && !latestDeletedCollections.contains($0.text("id")) }
        let serverIDs = Set(value.records("items").map { $0.text("id") })
        for id in modified.keys where !serverIDs.contains(id) && !latestPending.contains(id) { modified.removeValue(forKey: id); tokens.removeValue(forKey:id) }
        // Every await above can coincide with a local edit; keep its frozen revision.
        for id in latestPending { tokens[id] = next.lifeosServerTokens?[id]; modified[id] = next.lifeosServerModified?[id] }
        for id in latestPendingCollections { collectionTokens[id] = next.lifeosCollectionTokens?[id] }
        next.items = items; next.collections = collections; next.lifeosServerModified = modified
        next.lifeosServerTokens = tokens; next.lifeosCollectionTokens = collectionTokens; next.lifeosRevisioned = value.flag("revisioned")
        try bloom.applyServer(next)
        if !collectionConflicts.isEmpty { setBloomProblem("Categorie Bloom in conflitto con il sito. Le modifiche locali sono conservate.") }
    }

    func resolveBloomConflict(id: String, keepLocal: Bool) {
        var next = bloom.archive
        guard let current = next.lifeosConflictingItems?[id] else { return }
        let local = next.items.first { $0.text("id") == id }
        next.lifeosConflictingItems?.removeValue(forKey:id)
        var pending=Set(next.lifeosPendingItems ?? []), deletes=Set(next.lifeosDeletedItems ?? [])
        var tokens=next.lifeosServerTokens ?? [:], modified=next.lifeosServerModified ?? [:]
        if keepLocal && deletes.contains(id) {
            if current.flag("deleted") { deletes.remove(id); tokens.removeValue(forKey:id); modified.removeValue(forKey:id) }
            else if !current.text("token").isEmpty { tokens[id]=current.text("token");modified[id]=current.amount("modifiedAt") }
        } else if keepLocal, var copy=local {
            if current.flag("deleted") {
                next.items.removeAll { $0.text("id")==id }; pending.remove(id)
                let fresh=UUID().uuidString
                copy["id"] = .string(fresh); copy.removeValue(forKey:"lifeosServerToken")
                next.items.append(copy); pending.insert(fresh)
                tokens.removeValue(forKey:id);modified.removeValue(forKey:id)
            } else {
                if !current.text("token").isEmpty { tokens[id]=current.text("token"); copy["lifeosServerToken"] = .string(current.text("token")) }
                modified[id]=current.amount("modifiedAt")
                next.items.removeAll { $0.text("id")==id };next.items.append(copy);pending.insert(id)
            }
        } else {
            next.items.removeAll { $0.text("id")==id };pending.remove(id);deletes.remove(id)
            if !current.flag("deleted") {
                next.items.append(Self.note(current,local:local))
                if !current.text("token").isEmpty {tokens[id]=current.text("token")}
                modified[id]=current.amount("modifiedAt")
            }else{ tokens.removeValue(forKey:id); modified.removeValue(forKey:id) }
        }
        next.lifeosPendingItems=pending.sorted();next.lifeosDeletedItems=deletes.sorted();next.lifeosServerTokens=tokens;next.lifeosServerModified=modified
        do {try bloom.applyServer(next);setBloomProblem(nil);soon()}
        catch {setBloomProblem(NativeFailure.message(error))}
    }
    func resolveBloomCollectionConflict(id:String,keepLocal:Bool) {
        var next=bloom.archive
        guard let current=next.lifeosConflictingCollections?[id] else{return}
        next.lifeosConflictingCollections?.removeValue(forKey:id)
        var pending=Set(next.lifeosPendingCollections ?? []),deletes=Set(next.lifeosDeletedCollections ?? [])
        var tokens=next.lifeosCollectionTokens ?? [:]
        let local=next.collections.first{$0.text("id")==id}
        if keepLocal {
            if !current.text("token").isEmpty {tokens[id]=current.text("token")}
            else if current.flag("deleted") {
                tokens.removeValue(forKey:id);pending.remove(id);deletes.remove(id)
                if var local {
                    next.collections.removeAll{$0.text("id")==id}
                    let fresh=UUID().uuidString;local["id"] = .string(fresh)
                    next.collections.append(local);pending.insert(fresh)
                }
            }
        } else {
            pending.remove(id);deletes.remove(id);next.collections.removeAll{$0.text("id")==id}
            if !current.flag("deleted") {
                var value=current.record("doc"); value["id"] = .string(id);value["name"] = .string(current.text("name"))
                if case .number(let created)?=value["createdAt"] {value["createdAt"] = .number(Self.reference(created))}
                next.collections.append(value);tokens[id]=current.text("token")
            }else{tokens.removeValue(forKey:id)}
        }
        next.lifeosPendingCollections=pending.sorted();next.lifeosDeletedCollections=deletes.sorted();next.lifeosCollectionTokens=tokens
        do {try bloom.applyServer(next);setBloomProblem(nil);soon()}
        catch {setBloomProblem(NativeFailure.message(error))}
    }
}
