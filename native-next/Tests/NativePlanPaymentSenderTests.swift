import Foundation
import XCTest
@testable import LifeOSProbe

private final class PlanPaymentMockAPI: URLProtocol {
    static let lock = NSLock()
    static let scope = String(repeating: "a", count: 64)
    static var replyScope = scope
    static var shared = true
    static var wrongQuote = false
    static var loseNextReceipt = false
    static var stale = false
    static var attempts: [Data] = []
    static var committed: [String: Data] = [:]
    static var paths: [String] = []
    static func reset() {
        lock.lock(); defer { lock.unlock() }
        replyScope = scope; shared = true; wrongQuote = false; loseNextReceipt = false; stale = false
        attempts = []; committed = [:]; paths = []
    }
    override class func canInit(with request: URLRequest) -> Bool { request.url?.host == "plan-payment-test.invalid" }
    override class func canonicalRequest(for request: URLRequest) -> URLRequest { request }
    private func body() -> Data? {
        if let data = request.httpBody { return data }
        guard let stream = request.httpBodyStream else { return nil }
        stream.open(); defer { stream.close() }
        var data = Data(), buffer = [UInt8](repeating: 0, count: 4096)
        while true { let count = stream.read(&buffer, maxLength: buffer.count); if count <= 0 { return count == 0 ? data : nil }; data.append(contentsOf: buffer.prefix(count)) }
    }
    override func startLoading() {
        guard let url = request.url else { client?.urlProtocol(self, didFailWithError: URLError(.badURL)); return }
        Self.lock.lock()
        Self.paths.append(url.path)
        var status = 200, reply: [String: Any] = [:], lose = false
        if request.httpMethod == "POST", url.path == "/api/getFinancePlanPaymentQuote",
           request.value(forHTTPHeaderField: "Origin") == "https://plan-payment-test.invalid",
           let body = body(), let drafts = try? JSONDecoder().decode([NativePlanPaymentDraft].self, from: body), drafts.count == 1 {
            let d = drafts[0], available = 5000, covered = min(available, d.amountCents)
            reply = ["version":1,"planId":Self.wrongQuote ? "wrong-plan" : d.planId,"categoryId":d.competenceStartMonth == nil ? "service" : "water",
                     "utilityCostFund":d.competenceStartMonth != nil,"date":d.date,"cycleMonth":d.cycleMonth,"amountCents":d.amountCents,
                     "competenceMonths":d.competenceMonths,"availableCents":available,"fromFundCents":covered,"uncoveredCents":d.amountCents-covered,
                     "firstOpenMonth":CivilDate.month(),"planRevision":7,"catalogRevision":3,"clientScope":Self.replyScope]
            if let start = d.competenceStartMonth, let end = d.competenceEndMonth { reply["utilityPeriod"] = ["start":start,"end":end,"count":d.competenceMonths] }
            else { reply["utilityPeriod"] = NSNull() }
        } else if request.httpMethod == "GET", url.path == "/api/v2/finance/plans" {
            reply = ["clientScope":Self.replyScope]
        } else if request.httpMethod == "POST", url.path == "/api/v2/finance/plans",
                  request.value(forHTTPHeaderField: "Origin") == "https://plan-payment-test.invalid",
                  request.value(forHTTPHeaderField: "X-LifeOS-Scope") == Self.replyScope,
                  let body = body(), let input = try? JSONDecoder().decode(NativeCanonicalPlanRequest.self, from: body) {
            Self.attempts.append(body)
            if Self.stale { status = 409; reply = ["status":"stale","revision":8] }
            else if let old = Self.committed[input.requestId], old != body { status = 409; reply = ["status":"request_conflict"] }
            else {
                Self.committed[input.requestId] = body
                reply = ["status":"applied","revision":input.expectedRevision+1,"planId":input.command.planId,"paymentId":input.requestId]
                lose = Self.loseNextReceipt; Self.loseNextReceipt = false
            }
        } else { status = 400; reply = ["error":"Unexpected test request"] }
        let headers = Self.shared ? ["Content-Type":"application/json","X-LifeOS-Data-Source":"shared"] : ["Content-Type":"application/json"]
        Self.lock.unlock()
        if lose { client?.urlProtocol(self, didFailWithError: URLError(.networkConnectionLost)); return }
        let response = HTTPURLResponse(url: url, statusCode: status, httpVersion: nil, headerFields: headers)!
        client?.urlProtocol(self, didReceive: response, cacheStoragePolicy: .notAllowed)
        client?.urlProtocol(self, didLoad: try! JSONSerialization.data(withJSONObject: reply))
        client?.urlProtocolDidFinishLoading(self)
    }
    override func stopLoading() {}
}

@MainActor final class NativePlanPaymentSenderTests: XCTestCase {
    private func setup() throws -> (URL, URLSession, NativeStore) {
        PlanPaymentMockAPI.reset()
        let dir = FileManager.default.temporaryDirectory.appendingPathComponent(UUID().uuidString)
        let config = URLSessionConfiguration.ephemeral; config.protocolClasses = [PlanPaymentMockAPI.self]
        let session = URLSession(configuration: config)
        let store = NativeStore(directory: dir, session: session, migrateLegacy: false, automaticallySyncsWrites: false)
        try store.configure("https://plan-payment-test.invalid")
        return (dir,session,store)
    }
    private func draft(bill: Bool = false) -> NativePlanPaymentDraft {
        let month = CivilDate.month(), previous = String(CivilDate.adding(-1,to:month+"-01",component:.month).prefix(7))
        return NativePlanPaymentDraft(planId: bill ? "water-plan" : "fixed-plan", date: CivilDate.day(), cycleMonth: bill ? month : previous,
                                      amountCents: 22179, competenceMonths: bill ? 2 : 1,
                                      competenceStartMonth: bill ? previous : nil, competenceEndMonth: bill ? month : nil)
    }
    private func months() -> [String] { let m = CivilDate.month(); return [m,String(CivilDate.adding(1,to:m+"-01",component:.month).prefix(7))] }
    func testExactBudgetRowsSurviveArchiveAndStaySeparateFromCompetence() async throws {
        let (dir, session, store) = try setup()
        defer { session.invalidateAndCancel(); try? FileManager.default.removeItem(at: dir) }
        for bill in [false, true] {
            let proof = try await store.readPlanPaymentQuote(draft(bill: bill))
            let rows = [NativeFundingDraft.Share(month: months()[1], amount: "20,03"),
                        NativeFundingDraft.Share(month: months()[0], amount: "10,01")]
            let intent = try NativeExactPlanShares.candidate(rows, proof: proof, requestID: "test-exact-payment")
            let command = intent.request.command
            let key = bill ? "billBudgetAllocations" : "recoveryAllocations"
            let query = try NativeExactPlanPreview.query(intent)
            XCTAssertTrue(query.contains { $0.name == key })
            XCTAssertFalse(query.contains { $0.name == "requestId" || $0.name == "type" })
            let exact = try XCTUnwrap(bill ? command.billBudgetAllocations : command.recoveryAllocations)
            XCTAssertEqual(exact.map(\.cents), [1001, 2003])
            XCTAssertEqual(exact.map(\.month), months())
            XCTAssertNil(bill ? command.recoveryAllocations : command.billBudgetAllocations)
            XCTAssertEqual(command.competenceStartMonth, proof.draft.competenceStartMonth)
            let restored = try JSONDecoder().decode(NativePlanPaymentIntent.self, from: JSONEncoder().encode(intent))
            XCTAssertEqual(restored, intent)
            XCTAssertThrowsError(try NativeExactPlanShares.candidate([rows[0], rows[0]], proof: proof, requestID: "test-duplicate"))
        }
        XCTAssertTrue(PlanPaymentMockAPI.attempts.isEmpty)
    }

    func testCanonicalSinglePayloadForBillAndNonbillUsesQuoteRevisionsAndIntegerCents() async throws {
        let (dir,session,store) = try setup(); defer { session.invalidateAndCancel(); try? FileManager.default.removeItem(at:dir) }
        for bill in [false,true] {
            let d = draft(bill:bill), proof = try await store.readPlanPaymentQuote(d), id = bill ? "bill-payment-001" : "fund-payment-001"
            let result = try await store.sendPlanPayment(proof,savingsCents:5000,budgetMonths:months().reversed().map{$0},requestID:id)
            guard case .applied(let receipt) = result else { XCTFail("Expected exact receipt"); return }
            XCTAssertEqual(receipt.paymentId,id); XCTAssertNil(store.state.planPaymentIntent)
            let command = try JSONDecoder().decode(NativeCanonicalPlanRequest.self,from:PlanPaymentMockAPI.attempts.last!)
            XCTAssertEqual(command.expectedRevision,7); XCTAssertEqual(command.catalogRevision,3); XCTAssertEqual(command.command.expectedAvailableCents,5000)
            XCTAssertEqual(command.command.cycleMonth,d.cycleMonth); XCTAssertEqual(command.command.date,d.date); XCTAssertEqual(command.command.amountCents,22179)
            if bill {
                XCTAssertEqual(command.command.utilitySavingsCents,5000); XCTAssertEqual(command.command.billBudgetMonths,months()); XCTAssertNil(command.command.recoveryAmountCents)
                XCTAssertEqual(command.command.competenceStartMonth,d.competenceStartMonth)
            } else {
                XCTAssertEqual(command.command.recoveryAmountCents,12179); XCTAssertEqual(command.command.recoveryMonths,months()); XCTAssertNil(command.command.utilitySavingsCents)
            }
        }
        XCTAssertEqual(PlanPaymentMockAPI.attempts.count,2); XCTAssertEqual(PlanPaymentMockAPI.committed.count,2)
        XCTAssertEqual(PlanPaymentMockAPI.paths,["/api/getFinancePlanPaymentQuote","/api/v2/finance/plans","/api/getFinancePlanPaymentQuote","/api/v2/finance/plans"])
        XCTAssertTrue(store.state.pending.isEmpty)
    }
    func testRejectedQuoteAndStaleProofWriteNothingAndRequireNewReview() async throws {
        let (dir,session,store) = try setup(); defer { session.invalidateAndCancel(); try? FileManager.default.removeItem(at:dir) }
        PlanPaymentMockAPI.wrongQuote = true
        do { _ = try await store.readPlanPaymentQuote(draft()); XCTFail("Wrong echoed plan must fail") } catch { }
        XCTAssertTrue(PlanPaymentMockAPI.attempts.isEmpty)
        PlanPaymentMockAPI.wrongQuote = false
        PlanPaymentMockAPI.shared = false
        do { _ = try await store.readPlanPaymentQuote(draft()); XCTFail("Unverified data source must fail") } catch { }
        XCTAssertTrue(PlanPaymentMockAPI.attempts.isEmpty)
        PlanPaymentMockAPI.shared = true
        let proof = try await store.readPlanPaymentQuote(draft())
        do { _ = try await store.sendPlanPayment(proof,savingsCents:17180,budgetMonths:months(),requestID:"invalid-split-001"); XCTFail("Excess allocation must fail") } catch { }
        XCTAssertNil(store.state.planPaymentIntent); XCTAssertTrue(PlanPaymentMockAPI.attempts.isEmpty)
        PlanPaymentMockAPI.stale = true
        let result = try await store.sendPlanPayment(proof,savingsCents:5000,budgetMonths:months(),requestID:"stale-review-001")
        XCTAssertEqual(result,.stale); XCTAssertNil(store.state.planPaymentIntent); XCTAssertTrue(PlanPaymentMockAPI.committed.isEmpty)
        XCTAssertEqual(PlanPaymentMockAPI.attempts.count,1)
    }
    func testLostReceiptRelaunchRetainsExactManualIntentAndBlocksNewRequestOrChangedScope() async throws {
        let (dir,session,store) = try setup(); defer { session.invalidateAndCancel(); try? FileManager.default.removeItem(at:dir) }
        let proof = try await store.readPlanPaymentQuote(draft(bill:true))
        PlanPaymentMockAPI.loseNextReceipt = true
        do { _ = try await store.sendPlanPayment(proof,savingsCents:5000,budgetMonths:months(),requestID:"lost-payment-001"); XCTFail("Lost receipt must remain unresolved") } catch { }
        XCTAssertEqual(PlanPaymentMockAPI.committed.count,1); XCTAssertEqual(PlanPaymentMockAPI.attempts.count,1)
        let saved = try XCTUnwrap(store.state.planPaymentIntent)
        let onDisk = try NativeArchive.fast(Data(contentsOf:dir.appendingPathComponent("lifeos-native-v2.json")))
        XCTAssertEqual(onDisk.planPaymentIntent,saved)
        let relaunched = NativeStore(directory:dir,session:session,migrateLegacy:false,automaticallySyncsWrites:false)
        XCTAssertEqual(relaunched.state.planPaymentIntent,saved); XCTAssertTrue(relaunched.state.pending.isEmpty)
        XCTAssertThrowsError(try relaunched.configure("https://different-plan-test.invalid"))
        XCTAssertThrowsError(try relaunched.useDemo())
        do { _ = try await relaunched.sendPlanPayment(proof,savingsCents:0,budgetMonths:months(),requestID:"another-payment-001"); XCTFail("Unresolved payment must block replacement") } catch { }
        PlanPaymentMockAPI.replyScope = String(repeating:"b",count:64)
        do { _ = try await relaunched.retryPlanPayment(); XCTFail("Different scope must block before write") } catch { }
        XCTAssertEqual(PlanPaymentMockAPI.attempts.count,1); XCTAssertEqual(relaunched.state.planPaymentIntent,saved)
        PlanPaymentMockAPI.replyScope = PlanPaymentMockAPI.scope
        let result = try await relaunched.retryPlanPayment()
        guard case .applied(let receipt) = result else { XCTFail("Expected exact recovered receipt"); return }
        XCTAssertEqual(receipt.paymentId,"lost-payment-001"); XCTAssertEqual(PlanPaymentMockAPI.attempts.count,2)
        XCTAssertEqual(PlanPaymentMockAPI.attempts[0],PlanPaymentMockAPI.attempts[1]); XCTAssertEqual(PlanPaymentMockAPI.committed.count,1)
        XCTAssertNil(relaunched.state.planPaymentIntent)
        XCTAssertNil(try NativeArchive.fast(Data(contentsOf:dir.appendingPathComponent("lifeos-native-v2.json"))).planPaymentIntent)
    }
    func testAllSavingsDoesNotInventRecoveryAndMalformedReceiptCannotResolveIntent() async throws {
        let (dir,session,store) = try setup(); defer { session.invalidateAndCancel(); try? FileManager.default.removeItem(at:dir) }
        let proof = try await store.readPlanPaymentQuote(draft())
        let intent = try NativePlanPaymentIntent(proof:proof,savingsCents:proof.quote.uncoveredCents,budgetMonths:[],requestID:"all-savings-001")
        XCTAssertNil(intent.request.command.recoveryAmountCents); XCTAssertNil(intent.request.command.recoveryMonths)
        XCTAssertThrowsError(try NativePlanPaymentTransport.result(Data(#"{"status":"applied","revision":8,"planId":"fixed-plan","paymentId":"different-id"}"#.utf8),status:200,intent:intent))
        XCTAssertThrowsError(try NativePlanPaymentTransport.result(Data(#"{"status":"request_conflict"}"#.utf8),status:409,intent:intent))
        XCTAssertThrowsError(try NativePlanPaymentTransport.result(Data(#"{"status":"applied","revision":9,"planId":"fixed-plan","paymentId":"all-savings-001"}"#.utf8),status:200,intent:intent))
        XCTAssertTrue(PlanPaymentMockAPI.attempts.isEmpty)
    }
    func testOldArchiveWithNoIntentRemainsReadable() throws {
        let data = try JSONEncoder().encode(NativeArchive())
        XCTAssertNil(try NativeArchive.fast(data).planPaymentIntent)
        XCTAssertNil(try JSONDecoder().decode(NativeArchive.self,from:data).planPaymentIntent)
    }
}
