import XCTest
@testable import LifeOSProbe

private final class MealImportStub: URLProtocol {
    static let lock = NSLock()
    static var attempts = [Record]()
    override class func canInit(with request: URLRequest) -> Bool { true }
    override class func canonicalRequest(for request: URLRequest) -> URLRequest { request }
    override func stopLoading() {}

    private func body() -> Data? {
        if let data = request.httpBody { return data }
        guard let stream = request.httpBodyStream else { return nil }
        stream.open()
        defer { stream.close() }
        var data = Data(), buffer = [UInt8](repeating: 0, count: 4096)
        while true {
            let count = stream.read(&buffer, maxLength: buffer.count)
            if count <= 0 { return count == 0 ? data : nil }
            data.append(contentsOf: buffer.prefix(count))
        }
    }

    override func startLoading() {
        guard let url = request.url, url.host == "meal.invalid", url.path == "/api/v2/nutrition/day" else {
            client?.urlProtocol(self, didFailWithError: URLError(.unsupportedURL))
            return
        }
        let response = HTTPURLResponse(url: url, statusCode: 200, httpVersion: nil, headerFields: [
            "Content-Type":"application/json", "X-LifeOS-Data-Source":"shared", "X-LifeOS-Verified-Scope":"synthetic"
        ])!
        let result: Record
        if request.httpMethod == "GET", url.query == "day=2031-02-01" {
            result = ["clientScope": .string("synthetic"), "day": .string("2031-02-01")]
        } else if request.httpMethod == "POST", request.value(forHTTPHeaderField: "X-LifeOS-Scope") == "synthetic",
                  let data = body(), let payload = try? JSONDecoder().decode(Record.self, from: data) {
            Self.lock.lock()
            Self.attempts.append(payload)
            let count = Self.attempts.count
            Self.lock.unlock()
            if count == 1 {
                client?.urlProtocol(self, didFailWithError: URLError(.timedOut))
                return
            }
            result = ["status": .string("applied"), "id": .string(count == 2 ? payload.text("requestId") : "wrong")]
        } else {
            client?.urlProtocol(self, didFailWithError: URLError(.badURL))
            return
        }
        client?.urlProtocol(self, didReceive: response, cacheStoragePolicy: .notAllowed)
        client?.urlProtocol(self, didLoad: try! JSONEncoder().encode(result))
        client?.urlProtocolDidFinishLoading(self)
    }
}

@MainActor final class NativeMealImportTests: XCTestCase {
    private let raw = #"{"name":"Pasto","protein":12.5,"carbs":31,"fat":7,"kcal":300,"micro":{"iron":0,"folateMass":15,"selenium":null,"epa":120},"source":"Prova"}"#

    func testWholeMealWireFormatAndRomeDay() throws {
        let meal = try NativeMealImport(raw)
        let date = try XCTUnwrap(ISO8601DateFormatter().date(from: "2031-01-31T23:15:00Z"))
        let body = meal.command(date: date, id: UUID())
        XCTAssertEqual(body.text("day"), "2031-02-01")
        XCTAssertEqual(body.text("time"), "00:15")
        XCTAssertEqual(body.text("type"), "create_manual")
        XCTAssertEqual(body["calories"], .number(300))
        XCTAssertEqual(body["carbohydrate"], .number(31))
        XCTAssertEqual(body["fibre"], .some(.null))
        XCTAssertNil(body["foodID"])
        XCTAssertNil(body["quantity"])
        let estimate = body.record("mealEstimate")
        XCTAssertEqual(estimate.text("source"), "Prova")
        XCTAssertEqual(estimate.record("micro"), ["iron": .number(0), "folate": .number(15), "epa": .number(120)])
    }

    func testRejectsCatalogAndAmbiguousValues() throws {
        let prefix = #"{"name":"Test","protein":1,"carbs":2,"fat":3,"#
        for field in [#""basis":100"#, #""quantity":1"#, #""carbohydrate":2"#, #""fibre":true"#,
                      #""micro":{"folateMass":null,"folate":1}"#, #""micro":{"vitaminK":1}"#,
                      #""micro":{"iron":-1}"#, #""kcal":10,"calories":10"#] {
            XCTAssertThrowsError(try NativeMealImport(prefix + field + "}"))
        }
        XCTAssertThrowsError(try NativeMealImport("[" + raw + "]"))
        XCTAssertThrowsError(try NativeMealImport(String(repeating: " ", count: 20001) + raw))
        let minimal = try NativeMealImport(#"{"name":"Snack","carbohydrate":0,"protein":1,"fat":1}"#)
        XCTAssertNil(minimal.calories)
        XCTAssertTrue(minimal.micro.isEmpty)
    }

    func testRetryAfterLostReceiptUsesSameIdentityAndNoQueue() async throws {
        MealImportStub.attempts = []
        let directory = FileManager.default.temporaryDirectory.appendingPathComponent(UUID().uuidString)
        let config = URLSessionConfiguration.ephemeral
        config.protocolClasses = [MealImportStub.self]
        let session = URLSession(configuration: config)
        defer { session.invalidateAndCancel(); try? FileManager.default.removeItem(at: directory) }
        let store = NativeStore(directory: directory, session: session, migrateLegacy: false, automaticallySyncsWrites: false)
        try store.configure("https://meal.invalid")
        let attempt = try await store.prepareMeal(NativeMealImport(raw), date: CivilDate.date("2031-02-01"))
        do { try await store.importMeal(attempt); XCTFail("Missing receipt") }
        catch let failure as URLError { XCTAssertEqual(failure.code, .timedOut) }
        try await store.importMeal(attempt)
        XCTAssertEqual(MealImportStub.attempts, [attempt.body, attempt.body])
        do { try await store.importMeal(attempt); XCTFail("Wrong receipt") }
        catch let failure as URLError { XCTAssertEqual(failure.code, .cannotParseResponse) }
        XCTAssertTrue(store.state.pending.isEmpty)
    }
}
