import XCTest
@testable import LifeOSProbe

@MainActor final class NativeServerAlerts100Tests: XCTestCase {
    private func item(_ id: String, at: String, expires: String? = nil, title: String = "Micro bassi", body: String = "Vit. D 20%") -> JSONValue {
        var value: [String: JSONValue] = ["id": .string(id), "rule": .string("r1"), "at": .string(at), "title": .string(title), "body": .string(body), "delivery": .string("quiet")]
        if let expires { value["expires"] = .string(expires) }
        return .object(value)
    }
    private let now = ISO8601DateFormatter().date(from: "2026-12-05T17:00:00Z")!

    func testOnlyFutureNotExpiredMessagesAreKeptInOrder() {
        let doc: [String: JSONValue] = ["inbox": .object(["items": .array([
            item("b", at: "2026-12-06T19:00:00.000Z"),
            item("a", at: "2026-12-05T19:00:00.000Z", expires: "2026-12-06T13:00:00.000Z"),
            item("past", at: "2026-12-05T16:00:00.000Z"),
            item("expired", at: "2026-12-05T19:00:00.000Z", expires: "2026-12-05T16:30:00.000Z"),
            item("empty", at: "2026-12-05T19:00:00.000Z", title: "", body: ""),
            item("badDate", at: "domani"),
        ])])]
        let messages = NativeHubInbox.messages(doc: doc, now: now)
        XCTAssertEqual(messages.map(\.id), ["a", "b"])
        XCTAssertEqual(messages[0].delivery, "quiet")
        XCTAssertEqual(messages[0].body, "Vit. D 20%")
    }

    func testDocumentsWithoutInboxBehaveAsBefore() {
        XCTAssertTrue(NativeHubInbox.messages(doc: [:], now: now).isEmpty)
        XCTAssertTrue(NativeHubInbox.messages(doc: ["inbox": .object([:])], now: now).isEmpty)
    }

    func testRuleKindsTheAppDoesNotKnowAreSilentLocally() {
        let context = NativeHubContext(remaining: 40, daily: 8, daysLeft: 5, categorySpend: [:], weekSpend: 0, eventsByDay: [:], shiftByDay: [:], intake: [:], goals: [:])
        let rule: [String: JSONValue] = ["id": .string("m"), "type": .string("micronutrientBelow"), "time": .string("20:00")]
        XCTAssertNil(NativeHubPlan.content(rule, day: "2026-12-05", context: context))
    }
}
