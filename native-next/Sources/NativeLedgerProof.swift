import Foundation

/// A ledger draft must retain the exact dataset/catalog revision that the
/// server returned. Never promote a fresh read into permission for a stale edit.
enum NativeLedgerProof {
    static func command(_ expected:Record, requestID:String) -> Record? {
        let token=expected.text("ledgerToken")
        guard token.count==64,token.allSatisfy({$0.isHexDigit}),
              case .number(let rev)?=expected["catalogRevision"],rev.isFinite,rev>=0,rev.rounded()==rev,rev<Double(Int.max),
              !requestID.isEmpty else {return nil}
        return ["requestId":.string(requestID),"expectedToken":.string(token),"expectedRevision":.number(rev)]
    }
    static func valid(_ proof:Record) -> Bool {
        let token=proof.text("expectedToken")
        guard token.count==64,token.allSatisfy({$0.isHexDigit}),
              case .number(let rev)?=proof["expectedRevision"],rev.isFinite,rev>=0,rev.rounded()==rev else{return false}
        return !proof.text("requestId").isEmpty
    }
}
