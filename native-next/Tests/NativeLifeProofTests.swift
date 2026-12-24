import XCTest
@testable import LifeOSProbe

final class NativeLifeProofTests:XCTestCase {
    private let a=String(repeating:"a",count:64),b=String(repeating:"b",count:64)
    private var life:Record { ["capabilities":.object(["activityRevisions":.int(1)]),"tasks":.array([.object(["id":.int(7),"activity_revision":.string(b)])]),"categoryToken":.string(b),"shiftTokens":.object(["2026-12-24":.string(a)]),"events":.array([.object(["id":.int(9),"day":.string("2026-12-24"),"occurrence_revision":.string(a)])])] }
    func testEditorNeverSubstitutesFreshToken() throws {
        let editor:Record=["sourceId":.int(7),"expectedToken":.string(a)]
        let prepared=try NativeLifeProof.prepare("saveActivity",payload:editor,args:nil,life:life,requestID:"request-1")
        XCTAssertEqual(prepared.text("expectedToken"),a)
        XCTAssertThrowsError(try NativeLifeProof.prepare("saveActivity",payload:["sourceId":.int(7)],args:nil,life:life))
        XCTAssertThrowsError(try NativeLifeProof.prepare("renameCategory",payload:["key":.string("action")],args:nil,life:life))
    }
    func testImmediateSetterUsesSnapshotAndExactReceipt() throws {
        let out=try NativeLifeProof.prepare("setTaskStatus",payload:["id":.int(7),"status":.string("done")],args:nil,life:life,requestID:"request-1")
        XCTAssertEqual(out.text("expectedToken"),b);XCTAssertEqual(out.text("requestId"),"request-1")
        XCTAssertTrue(NativeLifeProof.valid("setTaskStatus",payload:out,args:nil))
        XCTAssertFalse(NativeLifeProof.valid("setTaskStatus",payload:["id":.int(7)],args:nil))
        let occurrence=try NativeLifeProof.prepare("setEventOccurrence",payload:["id":.int(9),"day":.string("2026-12-24"),"status":.string("skipped")],args:nil,life:life)
        XCTAssertEqual(occurrence.text("expectedToken"),a)
        var snapshot=life;try LocalLifeMutation.apply("setEventOccurrence",occurrence,to:&snapshot);XCTAssertTrue(snapshot.records("events").isEmpty)
    }
    func testDestructiveCommandUsesCapturedRevisionAndRequestIdentity() throws {
        let args=NativeLifeProof.deleteArgs(7,token:a,requestID:"request-3")
        XCTAssertEqual(args,[.int(7),.string(a),.string("request-3")]);XCTAssertTrue(NativeLifeProof.valid("deleteTask",payload:[:],args:args))
        XCTAssertThrowsError(try NativeLifeProof.prepare("deleteTask",payload:[:],args:[.int(7)],life:life))
        XCTAssertFalse(NativeLifeProof.valid("deleteRoutine",payload:[:],args:[]))
    }
}
