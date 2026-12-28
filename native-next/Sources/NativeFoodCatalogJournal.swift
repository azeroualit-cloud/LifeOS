import Foundation

@MainActor final class NativeFoodCatalogJournal {
    struct Change: Codable, Equatable {
        var id: String
        var delete: Bool
        var baseToken: String?
        var payload: JSONValue?
        var existed: Bool?
        var generation: UUID?
    }
    private struct Remote {
        var food: NativeGenericFood?
        var token: String?
    }
    private let defaults: UserDefaults
    private var conflicts: [String: Remote] = [:]
    private static let tokensKey = "lifeos-food-revisions-v2"
    private static let probeKey = "lifeos-food-revision-probe-v2"
    private static let versionKey = "lifeos-food-revision-capable-v2"
    private static let checkedKey = "lifeos-online-foods-checked-95"
    private var changes: [Change] {
        get { defaults.data(forKey: NativeOnlineSync.foodsPendingKey).flatMap { try? JSONDecoder().decode([Change].self,from:$0) } ?? [] }
        set { defaults.set(try? JSONEncoder().encode(newValue),forKey:NativeOnlineSync.foodsPendingKey) }
    }
    private var tokens: [String:String] {
        get { defaults.dictionary(forKey:Self.tokensKey) as? [String:String] ?? [:] }
        set { defaults.set(newValue,forKey:Self.tokensKey) }
    }
    var problem: String? { !conflicts.isEmpty ? "Modifiche in conflitto con il sito." : changes.isEmpty ? nil : "Alimenti in attesa di sincronizzazione." }
    var conflictIDs: [String] { conflicts.keys.sorted() }
    init(defaults:UserDefaults) { self.defaults=defaults }
    func revision(_ id:String) -> String? { tokens[id] }
    private func local() -> [NativeGenericFood] {
        defaults.data(forKey:NativeOnlineSync.foodsKey).flatMap { try? JSONDecoder().decode([NativeGenericFood].self,from:$0) } ?? []
    }
    private func json(_ food:NativeGenericFood) -> JSONValue? {
        guard let data=try? JSONEncoder().encode(food) else{return nil}
        return try? JSONDecoder().decode(JSONValue.self,from:data)
    }
    func exportedFoods() throws -> [JSONValue] {
        try local().map { try JSONDecoder().decode(JSONValue.self,from:JSONEncoder().encode($0)) }
    }
    private func writeLocal(_ foods:[NativeGenericFood]) {
        defaults.set(try? JSONEncoder().encode(foods),forKey:NativeOnlineSync.foodsKey)
    }
    private func add(_ id:String, delete:Bool, food:NativeGenericFood?, existed:Bool, override: [String:String?], to pending:inout [Change]) {
        let prior=pending.first { $0.id==id }
        let base=override.keys.contains(id) ? override[id] ?? nil : tokens[id]
        let payload=food.flatMap(json)
        pending.removeAll { $0.id==id }
        pending.append(.init(id:id,delete:delete,baseToken:prior != nil ? prior?.baseToken : base,
                             payload:payload,existed:delete ? true : (prior?.existed ?? existed),generation:UUID()))
    }
    func edited(old:[NativeGenericFood],new:[NativeGenericFood],basedOn:[String:String?]=[:]) {
        let before=Dictionary(old.compactMap{ food in json(food).map{(food.id,$0)} },uniquingKeysWith:{a,_ in a})
        let after=Set(new.map(\.id))
        var pending=changes
        for food in new where before[food.id] != json(food) {
            add(food.id,delete:false,food:food,existed:before.keys.contains(food.id),override:basedOn,to:&pending)
        }
        for id in before.keys where !after.contains(id) {
            // A create may have reached the server despite a lost response.
            // Keep delete intent until an authoritative read confirms absence.
            add(id,delete:true,food:nil,existed:true,override:basedOn,to:&pending)
        }
        changes=pending
    }
    private func remove(_ operation:Change) {
        changes=changes.filter { $0.id != operation.id || $0.generation != operation.generation }
    }
    private func refreshLegacyOperations() {
        var current=changes
        let byID=Dictionary(local().map{($0.id,$0)},uniquingKeysWith:{a,_ in a})
        for i in current.indices where current[i].generation==nil {
            current[i].generation=UUID()
            current[i].existed=true // Legacy drafts have no evidence of an absent remote record.
            if !current[i].delete,let food=byID[current[i].id] {current[i].payload=json(food)}
        }
        changes=current
    }
    private func restoreDrafts() {
        let pending=changes
        guard !pending.isEmpty else{return}
        var foods=local()
        for change in pending {
            if change.delete { foods.removeAll{$0.id==change.id};continue }
            if let payload=change.payload,let data=try? JSONEncoder().encode(payload),
               let food=try? JSONDecoder().decode(NativeGenericFood.self,from:data) {
                if let index=foods.firstIndex(where:{$0.id==change.id}){foods[index]=food}else{foods.append(food)}
            }
        }
        writeLocal(foods)
    }
    func sync(_ read:NativeOnlineSync.Reader) async throws {
        refreshLegacyOperations()
        restoreDrafts()
        if !defaults.bool(forKey:NativeOnlineSync.foodsTransferredKey) {
            let response=try await read("listFoods",[]).object
            let existing=Dictionary(response.records("foods").map{($0.text("id"),$0)},uniquingKeysWith:{a,_ in a})
            // Never upload a whole preexisting catalog over the server's copy.
            let missing=local().filter{existing[$0.id]==nil}
            var discovered:[Change]=[]
            for start in stride(from:0,to:missing.count,by:200) {
                let group=missing[start..<min(missing.count,start+200)]
                let chunk=group.compactMap(json)
                guard !chunk.isEmpty else {continue}
                do { _=try await read("importFoods",[.array(chunk)]) }
                catch {
                    for food in group where !changes.contains(where:{$0.id==food.id}) {
                        add(food.id,delete:false,food:food,existed:false,override:[:],to:&discovered)
                    }
                }
            }
            for food in local() {
                if let row=existing[food.id],let remote=NativeOnlineSync.food(row),json(food) != json(remote),
                   !changes.contains(where:{$0.id==food.id}) {
                    add(food.id,delete:false,food:food,existed:true,override:[food.id:nil],to:&discovered)
                }
            }
            let current=changes
            changes=current+discovered.filter{candidate in !current.contains(where:{$0.id==candidate.id})}
            defaults.set(true,forKey:NativeOnlineSync.foodsTransferredKey)
        }
        let stamp=defaults.string(forKey:NativeOnlineSync.foodsStampKey)
        let checked=defaults.double(forKey:Self.checkedKey)
        let now=Date().timeIntervalSince1970
        let probe = !defaults.bool(forKey:Self.probeKey)
        let hadPending = !changes.isEmpty
        guard probe || hadPending || stamp==nil || now-checked>=NativeOnlineSync.foodsCheckInterval else{return}
        let full = probe || hadPending
        let value:JSONValue
        do { value=try await read("listFoodChanges",[full ? .null : stamp.map(JSONValue.string) ?? .null]) }
        catch let error as NativeRequestRejected where error.message.contains("Operazione non disponibile") {
            let all=try await read("listFoods",[])
            value = .object(["full":.bool(true),"foods":all.object["foods"] ?? .array([])])
        }
        let remote=value.object
        let versioned=remote.flag("revisioned")
        if versioned && !remote.flag("full") && !defaults.bool(forKey:Self.versionKey) {
            // A newly upgraded server must deliver all base revisions once.
            defaults.set(false,forKey:Self.probeKey)
            return
        }
        defaults.set(true,forKey:Self.probeKey)
        defaults.set(versioned,forKey:Self.versionKey)
        defaults.set(now,forKey:Self.checkedKey)
        let rows=Dictionary(remote.records("foods").map{($0.text("id"),$0)},uniquingKeysWith:{a,_ in a})
        var known=remote.flag("full") ? [:] : tokens
        for (id,row) in rows where !row.text("token").isEmpty {known[id]=row.text("token")}
        for id in (remote["deleted"]?.array ?? []).map(\.string) {known.removeValue(forKey:id)}
        tokens=known
        var confirmedIDs=Set<String>()
        for operation in changes {
            let row=rows[operation.id], remoteFood=row.flatMap(NativeOnlineSync.food)
            let currentToken=known[operation.id]
            if operation.delete && row==nil && remote.flag("full") {
                remove(operation);conflicts[operation.id]=nil;confirmedIDs.insert(operation.id);continue
            }
            if !operation.delete,let food=remoteFood,json(food)==operation.payload {
                remove(operation);conflicts[operation.id]=nil;confirmedIDs.insert(operation.id);continue
            }
            guard versioned else {continue}
            // Missing source revision is never silently replaced by the latest read.
            if operation.existed != false && (operation.baseToken==nil || operation.baseToken != currentToken) ||
                operation.existed==false && currentToken != nil {
                conflicts[operation.id] = .init(food:remoteFood,token:currentToken);continue
            }
            do {
                let result:JSONValue
                if operation.delete {result=try await read("deleteFood",[.string(operation.id),operation.baseToken.map(JSONValue.string) ?? .null])}
                else if let payload=operation.payload {result=try await read("saveFood",[payload,operation.baseToken.map(JSONValue.string) ?? .null])}
                else {continue}
                guard (operation.delete ? result.object.flag("ok") : result.object.flag("saved")) else {continue}
                var updatedTokens=tokens
                if operation.delete {updatedTokens.removeValue(forKey:operation.id)}
                else if !result.object.text("token").isEmpty {updatedTokens[operation.id]=result.object.text("token")}
                tokens=updatedTokens
                // A later edit made while this request was in flight is still pending.
                if changes.contains(where:{$0.id==operation.id && $0.generation != operation.generation}) {continue}
                remove(operation);conflicts[operation.id]=nil;confirmedIDs.insert(operation.id)
                // The old delta predates the confirmed edit: do not merge it over the draft.
                defaults.removeObject(forKey:Self.checkedKey)
            }catch let error as NativeRequestRejected {
                if error.status == 409 { conflicts[operation.id] = .init(food:remoteFood,token:currentToken) }
                // Refused changes retain the exact payload and original base revision.
                continue
            }catch{ continue }
        }
        let unsent=Set(changes.map(\.id))
        if let merged=NativeOnlineSync.merge(local:local(),changes:remote,keeping:unsent.union(confirmedIDs)){writeLocal(merged)}
        let next=remote.text("stamp");if !next.isEmpty {defaults.set(next,forKey:NativeOnlineSync.foodsStampKey)}
    }
    func resolve(id:String,keepLocal:Bool) {
        guard let remote=conflicts[id],let operation=changes.first(where:{$0.id==id}) else{return}
        var foods=local().filter{$0.id != id}
        var pending=changes.filter{$0.id != id}
        if keepLocal {
            if let token=remote.token {
                var next=operation;next.baseToken=token;next.existed=true;next.generation=UUID()
                pending.append(next)
                if !operation.delete,let food=local().first(where:{$0.id==id}) {foods.append(food)}
            } else if !operation.delete,let food=local().first(where:{$0.id==id}) {
                // A tombstone cannot be resurrected; a deliberate copy gets a new identity.
                let copy=food.personalCopy()
                foods.append(copy);add(copy.id,delete:false,food:copy,existed:false,override:[:],to:&pending)
            }
        } else if let food=remote.food {foods.append(food)}
        changes=pending;writeLocal(foods);conflicts[id]=nil
        defaults.removeObject(forKey:Self.checkedKey)
    }
}
