import XCTest
@testable import LifeOSProbe

/// Fake server for OFFLINE-109: answers like the Worker, or fails as a phone without network.
private final class OfflineAPI: URLProtocol {
    static let lock = NSLock()
    static var offline = false
    static var calls: [String] = []
    static var bodies: [String: String] = [:]
    override class func canInit(with request: URLRequest) -> Bool { request.url?.host == "offline-test.invalid" }
    override class func canonicalRequest(for request: URLRequest) -> URLRequest { request }
    override func startLoading() {
        Self.lock.lock()
        let method = request.url!.lastPathComponent
        let offline = Self.offline
        var body = request.httpBody ?? Data()
        if body.isEmpty, let stream = request.httpBodyStream {
            stream.open(); defer { stream.close() }
            var buffer = [UInt8](repeating: 0, count: 4096)
            while stream.hasBytesAvailable { let n = stream.read(&buffer, maxLength: buffer.count); if n <= 0 { break }; body.append(buffer, count: n) }
        }
        if !offline { Self.calls.append(method); Self.bodies[method] = String(data: body, encoding: .utf8) }
        Self.lock.unlock()
        if offline { client?.urlProtocol(self, didFailWithError: URLError(.notConnectedToInternet)); return }
        let month = (try? JSONDecoder().decode([JSONValue].self, from: body))?.first?.string ?? ""
        let text: String
        switch method {
        case "getLifeData":
            text = #"{"month":""# + month + #"","tasks":[{"id":7,"title":"Da eliminare","status":"todo","list_kind":"action"},{"id":8,"title":"Resta","status":"todo","list_kind":"action"}],"categories":[{"key":"action","label":"Attività"}],"routines":[],"events":[],"shifts":[],"upcomingEvents":[],"capabilities":{"unifiedActivities":1}}"#
        case "getFinanceOverview": text = #"{"summary":{"budget":1000,"committedCurrent":200,"remainingFree":800},"transactions":[],"extraPlan":{"allocations":[],"links":[]}}"#
        case "getMovement": text = #"{"row":3,"name":"Spesa","amount":-12.5,"paid":true}"#
        default: text = "true"
        }
        client?.urlProtocol(self, didReceive: HTTPURLResponse(url: request.url!, statusCode: 200, httpVersion: nil, headerFields: ["Content-Type": "application/json"])!, cacheStoragePolicy: .notAllowed)
        client?.urlProtocol(self, didLoad: Data(text.utf8))
        client?.urlProtocolDidFinishLoading(self)
    }
    override func stopLoading() {}
}

@MainActor final class NativeOffline109Tests: XCTestCase {
    private var directory: URL!
    private var session: URLSession!
    override func setUp() async throws {
        OfflineAPI.lock.lock(); OfflineAPI.offline = false; OfflineAPI.calls = []; OfflineAPI.bodies = [:]; OfflineAPI.lock.unlock()
        directory = FileManager.default.temporaryDirectory.appendingPathComponent("offline-" + UUID().uuidString)
        try FileManager.default.createDirectory(at: directory, withIntermediateDirectories: true)
        let config = URLSessionConfiguration.ephemeral; config.protocolClasses = [OfflineAPI.self]
        session = URLSession(configuration: config)
    }
    override func tearDown() async throws {
        NativeArchiveWriter.shared.flush()
        session.invalidateAndCancel(); try? FileManager.default.removeItem(at: directory)
    }
    private func connectedStore() async throws -> NativeStore {
        let store = NativeStore(directory: directory, session: session, migrateLegacy: false, automaticallySyncsWrites: false)
        try store.configure("https://offline-test.invalid")
        await store.sync()
        XCTAssertNil(store.error)
        return store
    }
    private func setOffline(_ value: Bool) { OfflineAPI.lock.lock(); OfflineAPI.offline = value; OfflineAPI.lock.unlock() }

    // MARK: PERF-109 JSON

    func testFastParserGivesTheSameTreeAsCodable() throws {
        let text = #"{"a":1,"b":2.5,"c":true,"d":false,"e":null,"f":"testo è ✓","g":[1,"x",{"h":[]}],"i":{"j":{"k":-0.125}},"l":0,"m":1e21}"#
        let data = Data(text.utf8)
        XCTAssertEqual(try NativeFastJSON.parse(data), try JSONDecoder().decode(JSONValue.self, from: data))
        let value = try NativeFastJSON.parse(data)
        XCTAssertEqual(try NativeFastJSON.parse(NativeFastJSON.data(value)), value)
        XCTAssertEqual(try NativeFastJSON.parse(Data("true".utf8)), .bool(true))
        XCTAssertEqual(try NativeFastJSON.parse(Data("1".utf8)), .number(1))
        XCTAssertThrowsError(try NativeFastJSON.data(.object(["x": .number(.nan)])))
    }

    func testArchiveIsReadByBothFormats() throws {
        var archive = NativeArchive(life: ["tasks": .array([.object(["id": .number(1), "done": .bool(true), "title": .string("Spesa")])])],
                                    finance: ["summary": .object(["budget": .number(1234.56)])], plan: [:],
                                    pending: [PendingWrite(id: "w1", method: "deleteTask", payload: [:], args: [.number(7)]),
                                              PendingWrite(id: "w2", method: "saveTransaction", payload: ["amount": .number(2)], accepted: true)],
                                    demo: false, imported: false)
        archive.endpoint = "https://offline-test.invalid"; archive.refreshedAt = Date(timeIntervalSinceReferenceDate: 123456.789)
        archive.lifeRefreshedAt = Date(timeIntervalSinceReferenceDate: 200000.5); archive.routineDay = "2026-12-14"
        func same(_ a: NativeArchive, _ b: NativeArchive) {
            XCTAssertEqual(a.life, b.life); XCTAssertEqual(a.finance, b.finance); XCTAssertEqual(a.plan, b.plan)
            XCTAssertEqual(a.pending.map(\.id), b.pending.map(\.id)); XCTAssertEqual(a.pending.map(\.args), b.pending.map(\.args))
            XCTAssertEqual(a.pending.map(\.accepted), b.pending.map(\.accepted)); XCTAssertEqual(a.endpoint, b.endpoint)
            XCTAssertEqual(a.refreshedAt, b.refreshedAt); XCTAssertEqual(a.lifeRefreshedAt, b.lifeRefreshedAt)
            XCTAssertEqual(a.financeRefreshedAt, b.financeRefreshedAt ?? b.refreshedAt); XCTAssertEqual(a.routineDay, b.routineDay)
            XCTAssertEqual(a.demo, b.demo); XCTAssertEqual(a.calendarMonth, b.calendarMonth)
        }
        same(try JSONDecoder().decode(NativeArchive.self, from: archive.fastData()), archive)
        same(try NativeArchive.fast(JSONEncoder().encode(archive)), archive)
        same(try NativeArchive.fast(archive.fastData()), archive)
        archive.financeRefreshedAt = Date(timeIntervalSinceReferenceDate: 345678)
        same(try NativeArchive.fast(archive.fastData()), archive)
        same(try JSONDecoder().decode(NativeArchive.self, from: archive.fastData()), archive)
    }

    func testRelaunchReadsTheLastSaveWrittenInBackground() {
        let store = NativeStore(directory: directory, migrateLegacy: false, automaticallySyncsWrites: false)
        store.seedVisualTasks()
        let relaunched = NativeStore(directory: directory, migrateLegacy: false, automaticallySyncsWrites: false)
        XCTAssertEqual(relaunched.tasks.count, 60)
    }

    // MARK: OFFLINE-109

    func testReadWithoutNetworkReturnsTheLastCopy() async throws {
        let store = try await connectedStore()
        let online = try await store.read("getMovement", args: [.number(3)])
        setOffline(true)
        let offline = try await store.readDetailed("getMovement", args: [.number(3)])
        XCTAssertEqual(offline.value, online)
        XCTAssertTrue(offline.cached)
        XCTAssertEqual(store.cachedRead("getMovement", args: [.number(3)]), online)
        do { _ = try await store.read("getMovement", args: [.number(4)]); XCTFail("Nessuna copia per un'altra riga") } catch {}
        do { _ = try await store.read("deleteTask", args: [.number(7)]); XCTFail("Le scritture non usano copie") } catch {}
    }

    func testDeleteWithoutNetworkWaitsOnThePhoneAndLeavesLater() async throws {
        let store = try await connectedStore()
        XCTAssertTrue(store.tasks.contains { $0.integer("id") == 7 })
        setOffline(true)
        try await store.perform("deleteTask", args: [.number(7)])
        XCTAssertEqual(store.operationReceipt?.result, .offline)
        XCTAssertEqual(store.operationReceipt?.symbol, "wifi.slash")
        XCTAssertFalse(store.tasks.contains { $0.integer("id") == 7 }, "Eliminata subito sul telefono")
        XCTAssertTrue(store.tasks.contains { $0.integer("id") == 8 })
        XCTAssertEqual(store.state.pending.map(\.method), ["deleteTask"])
        XCTAssertFalse(OfflineAPI.calls.contains("deleteTask"))
        // Still offline: the next sync keeps it and does not show the task again.
        await store.sync()
        XCTAssertEqual(store.state.pending.count, 1)
        XCTAssertFalse(store.tasks.contains { $0.integer("id") == 7 })
        setOffline(false)
        await store.sync()
        XCTAssertTrue(OfflineAPI.calls.contains("deleteTask"))
        XCTAssertEqual(OfflineAPI.bodies["deleteTask"], "[7]")
        XCTAssertTrue(store.state.pending.isEmpty)
    }

    func testAnotherMonthWithoutNetworkShowsItsLastCopy() async throws {
        let store = try await connectedStore()
        let current = store.calendarMonth
        await store.changeMonth(1, finance: false)
        let next = store.calendarMonth
        XCTAssertEqual(store.life.text("month"), next)
        await store.changeMonth(-1, finance: false)
        XCTAssertEqual(store.life.text("month"), current)
        setOffline(true)
        await store.changeMonth(1, finance: false)
        XCTAssertEqual(store.life.text("month"), next, "Copia del mese visto online")
        XCTAssertNil(store.error)
        XCTAssertTrue(store.syncStatus.contains("rete") || store.syncStatus.contains("riprovo"), store.syncStatus)
    }

    func testPendingAndUnverifiedWritesNeverShowSuccess() {
        let success = NativeOperationReceipt(.updated)
        for result in [NativeOperationReceipt.Result.queued, .offline, .refreshRequired] {
            let event = NativeOperationReceipt(result)
            XCTAssertNotEqual(event.symbol, success.symbol)
            XCTAssertNotEqual(event.title, success.title)
            XCTAssertNotEqual(event.id, NativeOperationReceipt(result).id)
        }
    }

    func testOnlyUnsentErrorsQueueWrites() {
        XCTAssertTrue(NativeOfflinePolicy.notSent(URLError(.notConnectedToInternet)))
        XCTAssertFalse(NativeOfflinePolicy.notSent(URLError(.timedOut)), "Un timeout può essere arrivato al server")
        XCTAssertTrue(NativeOfflinePolicy.unreachable(URLError(.timedOut)))
        XCTAssertFalse(NativeOfflinePolicy.unreachable(NativeServerUnavailable(status: 500)))
        XCTAssertFalse(NativeOfflinePolicy.cacheable("getExpenseRequestStatus"))
        XCTAssertFalse(NativeOfflinePolicy.cacheable("saveSettings"))
        XCTAssertTrue(NativeOfflinePolicy.cacheable("getLifeData"))
    }
}
