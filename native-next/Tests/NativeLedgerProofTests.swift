import XCTest
@testable import LifeOSProbe
final class NativeLedgerProofTests: XCTestCase {
    func testNativeProofRequiresExactServerTokenAndCatalogRevision() {
        let token=String(repeating:"a",count:64)
        XCTAssertNil(NativeLedgerProof.command(["row":.int(7)],requestID:"request-1"))
        let proof=NativeLedgerProof.command(["ledgerToken":.string(token),"catalogRevision":.int(4)],requestID:"request-1")
        XCTAssertEqual(proof?["expectedToken"],.string(token));XCTAssertEqual(proof?["expectedRevision"],.int(4))
        XCTAssertTrue(NativeLedgerProof.valid(proof ?? [:]))
        XCTAssertFalse(NativeLedgerProof.valid(["expectedToken":.string(token),"expectedRevision":.number(4.5),"requestId":.string("request-1")]))
    }
    func testCatalogResolvesTypedAliasesAndDoesNotOfferArchivedCategories() {
        let expense=NativeFinanceCategoryDoc.Identity(id:"expense",groupId:"active",name:"Altro",kind:"expense",archived:false,legacyKeys:["Old"],aliases:[])
        let transfer=NativeFinanceCategoryDoc.Identity(id:"transfer",groupId:"active",name:"Trasferimento",kind:"transfer",archived:false,legacyKeys:["Altro"],aliases:[])
        let hidden=NativeFinanceCategoryDoc.Identity(id:"hidden",groupId:"archived",name:"Storico",kind:"expense",archived:false,legacyKeys:[],aliases:[])
        let doc=NativeFinanceCategoryDoc(groups:[],income:[],catalogVersion:2,catalogRevision:3,catalogGroups:[.init(id:"active",name:"Active",archived:false),.init(id:"archived",name:"Archived",archived:true)],categories:[expense,transfer,hidden])
        XCTAssertEqual(doc.resolve("Altro",kind:NativeFinanceCategoryDoc.kinds("Trasferimento"))?.id,"transfer")
        XCTAssertEqual(doc.resolve("Old",kind:NativeFinanceCategoryDoc.kinds("Spesa"))?.id,"expense")
        XCTAssertEqual(doc.choices(type:"Spesa"),["Altro"])
        XCTAssertEqual(doc.choices(type:"Trasferimento"),["Trasferimento"])
        XCTAssertTrue(doc.choices(type:"Entrata").isEmpty)
    }
}
