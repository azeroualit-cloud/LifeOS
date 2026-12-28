import Foundation

/// The private log is read as one revisioned document. Never manufacture a
/// fresh base for edits, or keep a revision on an optimistic local projection.
enum NativePersonalProof {
    static let field="lifeosPrivateRevision"
    static func entries(_ response:Record)->[Record] {
        let token=response.text("token")
        return response.record("doc").records("entries").map{entry in var row=entry;row[field]=NativeLifeProof.token(token) ? .string(token):nil;return row}
    }
    static func clean(_ row:Record)->Record { var value=row;value[field]=nil;return value }
    static func eventArgs(_ ops:[Record],current:[Record],requestID:String=UUID().uuidString)throws->[JSONValue] {
        var tokens=Set<String>(),commands:[Record]=[]
        for op in ops {
            var command=op
            if op.text("op") == "add" {command["entry"] = .object(clean(op.record("entry")))}
            else {
                let base=op["baseToken"] != nil ? op.text("baseToken") : (current.first{$0.text("id")==op.text("id")}?.text(field) ?? "")
                guard NativeLifeProof.token(base) else{throw Message(text:"Riapri l'evento dopo la sincronizzazione: manca la revisione.")}
                tokens.insert(base)
            }
            command["baseToken"]=nil;commands.append(command)
        }
        guard tokens.count<=1 else{throw Message(text:"Gli eventi provengono da revisioni diverse. Aggiorna il registro.")}
        var proof:Record=["requestId":.string(requestID)];if let token=tokens.first{proof["expectedToken"] = .string(token)}
        return [.array(commands.map(JSONValue.object)),.object(proof)]
    }
    static func typeArgs(_ ops:[Record],token:String,requestID:String=UUID().uuidString)throws->[JSONValue] {
        let additive=ops.allSatisfy{$0.text("op")=="addPeople"}
        guard additive||NativeLifeProof.token(token) else{throw Message(text:"Riapri i tipi personali dopo la sincronizzazione.")}
        var proof:Record=["requestId":.string(requestID)];if !additive{proof["expectedTypeToken"] = .string(token)}
        return [.array(ops.map(JSONValue.object)),.object(proof)]
    }
    static func versioned(_ method:String,args:[JSONValue]?)->Bool {
        guard ["applyEventOps","applyTypeOps"].contains(method),let args,args.count==2,!args[1].object.text("requestId").isEmpty else{return false}
        let ops=args[0].array.map(\.object),proof=args[1].object
        guard !ops.isEmpty else{return false}
        if method=="applyEventOps"{return ops.allSatisfy{$0.text("op")=="add"}||NativeLifeProof.token(proof.text("expectedToken"))}
        return ops.allSatisfy{$0.text("op")=="addPeople"}||NativeLifeProof.token(proof.text("expectedTypeToken"))
    }
}
