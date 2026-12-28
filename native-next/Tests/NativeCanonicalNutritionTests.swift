import XCTest
@testable import LifeOSProbe

final class NativeCanonicalNutritionTests: XCTestCase {
    func testCanonicalDayCountsFutureMealsAndDoesNotAddHealthMirror() throws {
        let response = """
        {"day":"2026-09-11","entries":[{"at":"2026-09-11T13:00:00+01:00"}],"macros":{"calories":{"amount":731,"goal":2400},"protein":{"amount":42,"goal":100},"carbohydrate":{"amount":80,"goal":250},"fat":{"amount":25,"goal":80},"fibre":{"amount":null,"goal":30,"partial":true}},"nutrients":[{"key":"magnesium","amount":70,"goal":350,"percent":20,"partial":true,"estimated":false}],"health":{"calories":{"mirrored":731,"external":20,"observedTotal":751}}}
        """
        let value = try JSONDecoder().decode(NativeCanonicalNutritionDay.self, from: Data(response.utf8))
        XCTAssertEqual(value.day, "2026-09-11")
        XCTAssertEqual(value.macros.calories.amount, 731)
        XCTAssertEqual(value.macros.protein.amount, 42)
        XCTAssertNil(value.macros.fibre.amount)
        XCTAssertEqual(value.nutrient("magnesium")?.percent, 20)
    }
    func testMissingAndZeroAreDistinctAndInvalidNumbersRejected() throws {
        let decoder = JSONDecoder()
        XCTAssertNil(try decoder.decode(NativeCanonicalMetric.self, from: Data(#"{"amount":null,"goal":30}"#.utf8)).amount)
        XCTAssertEqual(try decoder.decode(NativeCanonicalMetric.self, from: Data(#"{"amount":0,"goal":30}"#.utf8)).amount, 0)
        XCTAssertThrowsError(try decoder.decode(NativeCanonicalMetric.self, from: Data(#"{"amount":-2,"goal":30}"#.utf8)))
        XCTAssertThrowsError(try decoder.decode(NativeCanonicalMetric.self, from: Data(#"{"goal":30}"#.utf8)))
        XCTAssertThrowsError(try decoder.decode(NativeCanonicalMetric.self, from: Data(#"{"amount":"4","goal":30}"#.utf8)))
    }
}

private final class CanonicalNutritionMockAPI: URLProtocol {
    override class func canInit(with request: URLRequest) -> Bool { request.url?.host?.hasSuffix("nutrition-test.invalid") == true }
    override class func canonicalRequest(for request: URLRequest) -> URLRequest { request }
    override func startLoading() {
        guard let url = request.url, request.httpMethod == "GET", url.path == "/api/v2/nutrition/day",
              URLComponents(url: url, resolvingAgainstBaseURL: false)?.queryItems?.first?.name == "day" else {
            client?.urlProtocol(self, didFailWithError: URLError(.badURL)); return
        }
        var headers = ["Content-Type":"application/json"]
        if url.host == "good.nutrition-test.invalid" { headers["X-LifeOS-Data-Source"] = "shared" }
        let response = HTTPURLResponse(url: url, statusCode: 200, httpVersion: nil, headerFields: headers)!
        let body = #"{"day":"2026-09-11","macros":{"calories":{"amount":731,"goal":2400},"protein":{"amount":42,"goal":100},"carbohydrate":{"amount":80,"goal":250},"fat":{"amount":25,"goal":80},"fibre":{"amount":null,"goal":30}},"nutrients":[]}"#
        client?.urlProtocol(self, didReceive: response, cacheStoragePolicy: .notAllowed)
        client?.urlProtocol(self, didLoad: Data(body.utf8))
        client?.urlProtocolDidFinishLoading(self)
    }
    override func stopLoading() {}
}

@MainActor final class NativeCanonicalNutritionTransportTests: XCTestCase {
    func testReadsAuthenticatedCanonicalGETAndRejectsMismatchedDayOrMissingSharedSource() async throws {
        let directory = FileManager.default.temporaryDirectory.appendingPathComponent(UUID().uuidString)
        let config = URLSessionConfiguration.ephemeral
        config.protocolClasses = [CanonicalNutritionMockAPI.self]
        let session = URLSession(configuration: config)
        defer { session.invalidateAndCancel(); try? FileManager.default.removeItem(at: directory) }
        let store = NativeStore(directory: directory, session: session, migrateLegacy: false, automaticallySyncsWrites: false)
        try store.configure("https://good.nutrition-test.invalid")
        let day = try await store.readCanonicalNutritionDay(day: "2026-09-11")
        XCTAssertEqual(day.macros.calories.amount, 731)
        do { _ = try await store.readCanonicalNutritionDay(day: "2026-09-10"); XCTFail("Mismatched day must fail") } catch { }
        try store.configure("https://missing.nutrition-test.invalid")
        do { _ = try await store.readCanonicalNutritionDay(day: "2026-09-11"); XCTFail("Missing shared source must fail") } catch { }
    }
}
