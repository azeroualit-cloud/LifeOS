import XCTest
@testable import LifeOSProbe

final class NativePersonalProofTests:XCTestCase {
    private let a=String(repeating:"a",count:64),b=String(repeating:"b",count:64)
    func testPersonalEditorKeepsOriginalDocumentBaseInsteadOfRefreshingIt()throws{
        let current:Record=["id":.string("event-id"),NativePersonalProof.field:.string(b)]
        let edit:Record=["op":.string("update"),"id":.string("event-id"),"baseToken":.string(a),"patch":.object(["note":.string("Local")])]
        let args=try NativePersonalProof.eventArgs([edit],current:[current],requestID:"personal-request")
        XCTAssertEqual(args[1].object.text("expectedToken"),a);XCTAssertNil(args[0].array.first?.object["baseToken"])
        XCTAssertTrue(NativePersonalProof.versioned("applyEventOps",args:args))
        var missing=edit;missing["baseToken"] = .string("")
        XCTAssertThrowsError(try NativePersonalProof.eventArgs([missing],current:[current]))
    }
    func testOptimisticRowsHaveNoAuthorityAndAddNeverStoresInternalToken()throws{
        let root:Record=["doc":.object(["entries":.array([.object(["id":.string("e")])])]),"token":.string(a)]
        let rows=NativePersonalProof.entries(root);XCTAssertEqual(rows.first?.text(NativePersonalProof.field),a)
        let clean=NativePersonalProof.clean(rows[0]);XCTAssertNil(clean[NativePersonalProof.field])
        let args=try NativePersonalProof.eventArgs([["op":.string("add"),"entry":.object(rows[0])]],current:rows,requestID:"new-event")
        XCTAssertNil(args[0].array[0].object.record("entry")[NativePersonalProof.field]);XCTAssertNil(args[1].object["expectedToken"])
        XCTAssertThrowsError(try NativePersonalProof.typeArgs([["op":.string("renamePerson")]],token:""))
        XCTAssertTrue(NativePersonalProof.versioned("applyTypeOps",args:try NativePersonalProof.typeArgs([["op":.string("addPeople")]],token:"")))
    }
}
