import Foundation
import XCTest
@testable import LifeOSProbe

final class NativeFundingDraftTests: XCTestCase {
    private var catalog: NativePlanCatalog {
        NativePlanCatalog(month: CivilDate.month(), clientScope: "synthetic", revision: 3, catalogRevision: 7,
            catalog: .init(categories: [
                .init(id: "fuel", name: "Test", groupId: "g", kind: "expense", archived: false),
                .init(id: "old", name: "Old", groupId: "g", kind: "expense", archived: true),
                .init(id: "bank", name: "Bank", groupId: "g", kind: "transfer", archived: false)
            ], groups: [.init(id: "g", archived: false)]),
            purposeFilter: .init(leaves: [.init(name: "Travel", sourceIds: ["fuel"])]))
    }
    private func draft(_ kind: NativeFundingKind) -> NativeFundingDraft {
        var value = NativeFundingDraft(kind: kind)
        value.name = "Test"
        value.amount = "50"
        value.category = kind == .transfer ? "bank" : "fuel"
        return value
    }
    func testPlanUsesTwoRevisionsAndOptionalEnd() throws {
        var value = draft(.fund)
        let body = try value.payload(catalog, requestID: "test-fund")
        XCTAssertEqual(body.integer("expectedRevision"), 3)
        XCTAssertEqual(body.integer("catalogRevision"), 7)
        XCTAssertNil(body.record("command")["endMonth"])
        value.limited = true
        let limited = try value.payload(catalog, requestID: "test-end")
        XCTAssertEqual(limited.record("command").text("endMonth"), value.end)
        value.category = "old"
        XCTAssertThrowsError(try value.payload(catalog, requestID: "test-invalid"))
    }
    func testUnequalCentsAndServerPreview() throws {
        var value = draft(.split)
        let month = CivilDate.month()
        let next = NativePlanRules.adding(1, to: month)
        value.shares = [.init(month: next, amount: "36,99"), .init(month: month, amount: "10.01")]
        let body = try value.payload(catalog, requestID: "test-unequal")
        XCTAssertEqual(body.records("recoveryAllocations").map { $0.integer("cents") }, [1001,3699])
        XCTAssertEqual(body.integer("recoveryAmountCents"), 4700)
        let query = try NativeFundingDraft.previewQuery(body)
        XCTAssertFalse(query.contains { $0.name == "name" || $0.name == "requestId" })
        let rows = try XCTUnwrap(body["recoveryAllocations"])
        var preview: Record = ["version": .int(1), "destination": .string("ordinary"), "budgetTreatment": .string("recovery"),
            "catalogRevision": .int(7), "budgetCents": .int(4700), "cashCents": .int(5000), "cashDate": .string(CivilDate.day(value.date)),
            "budgetRows": rows, "fromSavingsCents": .int(300)]
        func quote() -> NativeFundingQuote {
            .init(clientScope: "synthetic", categoryId: "fuel", manualAllocationWrites: true, preview: preview)
        }
        XCTAssertTrue(quote().matches(body, scope: "synthetic"))
        XCTAssertFalse(quote().matches(body, scope: "other"))
        preview["budgetRows"] = .array([])
        XCTAssertFalse(quote().matches(body, scope: "synthetic"))
        value.shares[0].month = month
        XCTAssertThrowsError(try value.payload(catalog, requestID: "duplicate-month"))
        value.shares = [.init(month: month, amount: "50,01")]
        XCTAssertThrowsError(try value.payload(catalog, requestID: "overspend"))
    }
    func testOnlyClosingTransferDirection() throws {
        let body = try draft(.transfer).payload(catalog, requestID: "test-transfer")
        XCTAssertEqual(body.text("account"), "Revolut")
        XCTAssertEqual(body.text("counterpart"), "Trade Republic")
        XCTAssertEqual(body.text("categoryId"), "bank")
        XCTAssertNil(body["recoveryAllocations"])
    }
}

private final class NativeScopedMock: URLProtocol {
    override class func canInit(with request: URLRequest) -> Bool { true }
    override class func canonicalRequest(for request: URLRequest) -> URLRequest { request }
    override func stopLoading() {}
    override func startLoading() {
        guard let url = request.url, url.host == "native-contract.invalid" else {
            client?.urlProtocol(self, didFailWithError: URLError(.unsupportedURL))
            return
        }
        if url.path == "/api/v2/habits/flexible", request.httpMethod == "GET" {
            let response = HTTPURLResponse(url: url, statusCode: 200, httpVersion: nil, headerFields: [
                "Content-Type":"application/json", "X-LifeOS-Data-Source":"shared", "X-LifeOS-Verified-Scope":"synthetic"
            ])!
            client?.urlProtocol(self, didReceive: response, cacheStoragePolicy: .notAllowed)
            client?.urlProtocol(self, didLoad: Data(#"{"day":"2026-12-28","activeDay":"2026-12-28","clientScope":"synthetic","habits":[]}"#.utf8))
            client?.urlProtocolDidFinishLoading(self)
        } else if request.value(forHTTPHeaderField: "X-LifeOS-Scope") == "synthetic",
                  request.httpMethod == "POST", url.path == "/api/v2/habits/flexible" {
            client?.urlProtocol(self, didFailWithError: URLError(.notConnectedToInternet))
        } else {
            client?.urlProtocol(self, didFailWithError: URLError(.badURL))
        }
    }
}

@MainActor final class NativeScopedTransportTests: XCTestCase {
    func testOfflineWriteDoesNotInventReceiptOrEnterLegacyQueue() async throws {
        let directory = FileManager.default.temporaryDirectory.appendingPathComponent(UUID().uuidString)
        let config = URLSessionConfiguration.ephemeral
        config.protocolClasses = [NativeScopedMock.self]
        let session = URLSession(configuration: config)
        defer { session.invalidateAndCancel(); try? FileManager.default.removeItem(at: directory) }
        let store = NativeStore(directory: directory, session: session, migrateLegacy: false, automaticallySyncsWrites: false)
        try store.configure("https://native-contract.invalid")
        let day = try await store.flexibleDay()
        let body = try XCTUnwrap(day.command(.create, habit: nil, name: "Test", first: day.day))
        do {
            try await store.applyFlexibleHabit(body, scope: day.clientScope)
            XCTFail("No receipt was delivered")
        } catch let failure as URLError {
            XCTAssertEqual(failure.code, .notConnectedToInternet)
        }
        XCTAssertTrue(store.state.pending.isEmpty)
    }
}
