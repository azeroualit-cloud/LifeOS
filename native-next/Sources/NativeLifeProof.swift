import Foundation

/// Revision-aware activity intents use the snapshot already visible to the user.
/// No network read is allowed to upgrade a stale editor's base token.
enum NativeLifeProof {
    static let protected: Set<String> = ["saveActivity","saveTask","setTaskStatus","setEventOccurrence","paintShift","setRoutineCheck","saveRoutine","deleteRoutine","deleteTask","deleteEvent","splitEventSeries","reorderTasks","addCategory","renameCategory","deleteCategory","reorderCategories","deleteCompletedTasks"]
    static let positional: Set<String> = ["deleteRoutine","deleteTask","deleteEvent"]
    static func supported(_ life:Record)->Bool { life.record("capabilities").integer("activityRevisions") >= 1 }
    static func token(_ value:String)->Bool { value.count==64 && value.allSatisfy{$0.isHexDigit} }
    static func deleteArgs(_ id:Int,token value:String,requestID:String=UUID().uuidString)->[JSONValue] {
        token(value) ? [.int(id),.string(value),.string(requestID)] : [.int(id)]
    }
    static func valid(_ method:String,payload:Record,args:[JSONValue]?) -> Bool {
        if !protected.contains(method){return true}
        if positional.contains(method){return args?.count==3 && token(args?[1].string ?? "") && !(args?[2].string ?? "").isEmpty}
        guard !payload.text("requestId").isEmpty else{return false}
        if method=="saveActivity"&&payload.integer("sourceId")==0{return true}
        if ["saveTask","saveRoutine"].contains(method)&&payload.integer("id")==0{return true}
        if method=="deleteCompletedTasks" {return !payload.records("items").isEmpty && payload.records("items").allSatisfy{token($0.text("expectedToken"))}}
        return token(payload.text("expectedToken"))
    }
    static func prepare(_ method:String,payload original:Record,args:[JSONValue]?,life:Record,requestID:String=UUID().uuidString)throws->Record {
        guard supported(life),protected.contains(method) else{return original}
        var payload=original
        if positional.contains(method){guard valid(method,payload:payload,args:args) else{throw Message(text:"Riapri l'elemento dopo aver sincronizzato: manca la revisione." )};return payload}
        if payload.text("requestId").isEmpty {payload["requestId"] = .string(requestID)}
        if payload["expectedToken"] == nil, !["saveActivity","saveTask","saveRoutine","splitEventSeries","renameCategory","deleteCategory"].contains(method) {
            let id=payload.integer("id"),day=payload.text("day")
            var base=""
            switch method {
            case "setTaskStatus": base=life.records("tasks").first{$0.integer("id")==id}?.text("activity_revision") ?? ""
            case "setEventOccurrence": base=(life.records("events")+life.records("activityEvents")+life.records("upcomingEvents")).first{$0.integer("id")==id && $0.text("day")==day}?.text("occurrence_revision") ?? ""
            case "paintShift":base=life.record("shiftTokens").text(day)
            case "setRoutineCheck": if day==life.text("habitDay"){base=life.records("routines").first{$0.integer("id")==id}?.text("habit_revision") ?? ""}
            case "reorderTasks":base=life.record("taskOrderTokens").text(payload.text("category"))
            case "addCategory","reorderCategories":base=life.text("categoryToken")
            default:break
            }
            if !base.isEmpty{payload["expectedToken"] = .string(base)}
        }
        guard valid(method,payload:payload,args:args) else{throw Message(text:"Riapri l'elemento dopo aver sincronizzato: manca la revisione.")}
        return payload
    }
}
