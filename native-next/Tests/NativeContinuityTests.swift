import XCTest
import UIKit
@testable import LifeOSProbe

@MainActor final class NativeContinuityTests: XCTestCase {
    func testSceneCoverIsOpaqueIdempotentAndNonKey() throws {
        let scene = try XCTUnwrap(UIApplication.shared.connectedScenes.compactMap { $0 as? UIWindowScene }.first)
        let original = scene.windows.first(where: { $0.isKeyWindow })
        let center = NotificationCenter()
        let privacy = NativeScenePrivacy()
        privacy.start(center: center)
        defer { center.post(name: UIScene.didDisconnectNotification, object: scene) }
        let prior = Set(scene.windows.map { ObjectIdentifier($0) })
        func visibleCovers() -> [UIWindow] {
            scene.windows.filter { !$0.isHidden && !prior.contains(ObjectIdentifier($0)) }
        }
        center.post(name: UIScene.willDeactivateNotification, object: scene)
        let cover = try XCTUnwrap(visibleCovers().first)
        XCTAssertGreaterThan(cover.windowLevel.rawValue, UIWindow.Level.alert.rawValue)
        XCTAssertEqual(cover.backgroundColor?.cgColor.alpha, 1)
        XCTAssertFalse(cover.isKeyWindow)
        center.post(name: UIScene.didEnterBackgroundNotification, object: scene)
        center.post(name: UIScene.willEnterForegroundNotification, object: scene)
        XCTAssertEqual(visibleCovers(), [cover])
        center.post(name: UIScene.didActivateNotification, object: scene)
        XCTAssertTrue(visibleCovers().isEmpty)
        XCTAssertTrue(scene.windows.first(where: { $0.isKeyWindow }) === original)
        center.post(name: UIScene.willDeactivateNotification, object: scene)
        center.post(name: UIScene.didDisconnectNotification, object: scene)
        XCTAssertTrue(visibleCovers().isEmpty)
    }

    func testLegacyEstimatedMealRoundTrip() throws {
        let source = "Stima AI: sintetica"
        let row: Record = [
            "id": .string(UUID().uuidString), "at": .string("2027-01-08T11:00:00Z"),
            "name": .string("Pasto"), "kcal": .number(315.5), "protein": .number(10),
            "carbs": .number(40), "fat": .number(12), "modified": .number(1800000000000),
            "app": .object(["macroEstimateSource": .string(source), "nutrientValues": .object([
                "folateMass": .object(["amount": .number(15), "estimateSource": .string(source)]),
                "iron": .object(["amount": .number(0), "estimateSource": .string(source)])
            ])])
        ]
        let entry = try XCTUnwrap(NativeFoodDiarySync.entry(row))
        let copy = try XCTUnwrap(NativeFoodDiarySync.entry(NativeFoodDiarySync.row(entry)))
        XCTAssertEqual(copy.macroEstimateSource, source)
        XCTAssertEqual(copy.calories, Decimal(string: "315.5")!)
        XCTAssertEqual(copy.nutrientValues?["folateMass"]?.amount, 15)
        XCTAssertEqual(copy.nutrientValues?["iron"]?.amount, 0)
        XCTAssertEqual(copy.nutrientValues?["iron"]?.estimateSource, source)
        XCTAssertNil(copy.nutrientValues?["selenium"])
        XCTAssertNil(copy.foodID)
    }

    func testImpactChecksPeriodAndMissingHistory() throws {
        let raw = """
        {"version":1,"clientScope":"synthetic","asOfDay":"2026-12-29","revision":4,
         "purpose":true,"categories":[{"id":"transport-fuel","name":"Carburante"}],"months":[
          {"month":"2026-11","state":"unavailable","totalCents":null,"rows":[]},
          {"month":"2026-12","state":"current","totalCents":0,"spentCents":0,"committedCents":0,"rows":[
            {"component":"spending","kind":"ordinary","categoryId":"transport-fuel","cents":5000},
            {"component":"spending","kind":"refund","categoryId":"transport-fuel","cents":-5000}]},
          {"month":"2027-01","state":"commitments","totalCents":44,"spentCents":0,"committedCents":44,"rows":[
            {"component":"commitment","kind":"plan","planKind":"fund","categoryId":null,"cents":44}]}]}
        """
        func decode(_ text: String) throws -> NativeBudgetImpact {
            try JSONDecoder().decode(NativeBudgetImpact.self, from: Data(text.utf8))
        }
        let report = try decode(raw)
        XCTAssertTrue(report.matches(last: "2027-01", count: 3))
        XCTAssertFalse(report.matches(last: "2027-02", count: 3))
        XCTAssertFalse(report.matches(last: "2027-01", count: 6))
        XCTAssertNil(report.months[0].totalCents)
        XCTAssertEqual(report.months[1].totalCents, 0)
        let labels = try XCTUnwrap(report.labels())
        let fuel = try XCTUnwrap(report.months[1].groups(labels).first)
        XCTAssertEqual(fuel.name, "Carburante")
        XCTAssertEqual(fuel.rows.count, 2)
        XCTAssertEqual(fuel.cents, 0)
        let unknown = try XCTUnwrap(report.months[2].groups(labels).first)
        XCTAssertEqual(unknown.name, "Non attribuito")
        XCTAssertEqual(unknown.rows.first?.title, "Accantonamenti")
        XCTAssertFalse(try decode(raw.replacingOccurrences(of: "-5000", with: "-4999")).matches(last: "2027-01", count: 3))
        let technical = try decode(raw.replacingOccurrences(of: "true", with: "false"))
        let catalog = Data(#"{"clientScope":"synthetic","month":"2026-12","revision":1,"catalogRevision":4,"catalog":{"groups":[],"categories":[{"id":"fuel","name":"Benzina","groupId":"transport","kind":"expense","archived":false}]}}"#.utf8)
        let verified = try JSONDecoder().decode(NativePlanCatalog.self, from: catalog)
        XCTAssertEqual(technical.labels(catalog: verified)?["fuel"], "Benzina")
        XCTAssertNil(try decode(raw.replacingOccurrences(of: "true", with: "false").replacingOccurrences(of: "synthetic", with: "other")).labels(catalog: verified))
        XCTAssertFalse(try decode(raw.replacingOccurrences(of: "\"totalCents\":null", with: "\"totalCents\":0")).matches(last: "2027-01", count: 3))
    }
}
