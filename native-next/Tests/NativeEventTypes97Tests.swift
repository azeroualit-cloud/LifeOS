import XCTest
@testable import LifeOSProbe

/// EVENT-TYPES-CUSTOM-97: same format as the site; old «Incontri» entries keep working.
@MainActor final class NativeEventTypes97Tests: XCTestCase {
    func testEmptyDocumentHasTheIncontroType() {
        let doc = NativeEventTypesDoc([:])
        XCTAssertEqual(doc.types.map(\.id), ["incontro"])
        XCTAssertTrue(doc.type("").isPrivate)
        XCTAssertEqual(doc.type("missing").id, "incontro")
    }
    func testOldEntriesUsePersonAndNewOnesPeople() {
        XCTAssertEqual(NativeEventTypes.people(["person": .string("A")]), ["A"])
        XCTAssertEqual(NativeEventTypes.people(["person": .string("A"), "people": .array([.string("A"), .string("B")])]), ["A", "B"])
        XCTAssertEqual(NativeEventTypes.people([:]), [])
    }
    func testDocumentRoundTripKeepsFieldsAndOptions() {
        let date = NativeEventType(id: "t1", name: "Date", icon: "cup.and.saucer.fill", color: "pink",
                                   fields: [NativeEventField(id: "f1", name: "Luogo", kind: "choice", options: ["Casa", "Fuori"]),
                                            NativeEventField(id: "f2", name: "Voto", kind: "rating", options: ["ignored"])])
        var doc = NativeEventTypesDoc([:]); doc.types.append(date); doc.labels = ["weekend", "weekend"]
        doc.people = [NativeEventPerson(name: "A")]
        let back = NativeEventTypesDoc(doc.record)
        XCTAssertEqual(back.type("t1").fields.map(\.options), [["Casa", "Fuori"], []])
        XCTAssertEqual(back.labels, ["weekend"])
        XCTAssertEqual(back.people.map(\.name), ["A"])
    }
    func testDayIconsShowAtMostTwoDistinctTypes() {
        var doc = NativeEventTypesDoc([:])
        doc.types.append(NativeEventType(id: "t1", name: "Date", icon: "cup.and.saucer.fill", color: "pink"))
        doc.types.append(NativeEventType(id: "t2", name: "Visita", icon: "stethoscope", color: "blue"))
        let entries: [Record] = [["day": .string("2026-11-28")], ["day": .string("2026-11-28"), "type": .string("incontro")],
                                 ["day": .string("2026-11-28"), "type": .string("t1")], ["day": .string("2026-11-28"), "type": .string("t2")]]
        XCTAssertEqual(NativeEventTypes.dayIcons(entries: entries, doc: doc)["2026-11-28"], ["sparkles|violet", "cup.and.saucer.fill|pink"])
    }
    func testValueTextForEachKind() {
        XCTAssertEqual(NativeEventTypes.valueText(NativeEventField(kind: "rating"), .int(4)), "★★★★☆")
        XCTAssertEqual(NativeEventTypes.valueText(NativeEventField(kind: "bool"), .bool(true)), "Sì")
        XCTAssertEqual(NativeEventTypes.valueText(NativeEventField(kind: "duration"), .int(90)), "90 min")
        XCTAssertEqual(NativeEventTypes.valueText(NativeEventField(kind: "multi"), .array([.string("Cena"), .string("Cinema")])), "Cena, Cinema")
        XCTAssertEqual(NativeEventTypes.valueText(NativeEventField(kind: "text"), nil), "")
    }
    /// PERSONAL-DYNAMIC-105: «Persone» comes from the type; old types without it read it from their events.
    func testPeopleModeFromTypeOrFromEvents() {
        let auls = NativeEventType(id: "auls", name: "AULS"), date = NativeEventType(id: "t1", name: "Date")
        let entries: [Record] = [["type": .string("t1"), "people": .array([.string("A")])], ["type": .string("auls")]]
        XCTAssertEqual(NativeEventTypes.peopleMode(auls, entries: entries), "none")
        XCTAssertFalse(NativeEventTypes.asksInput(auls, entries: entries))
        XCTAssertEqual(NativeEventTypes.peopleMode(date, entries: entries), "optional")
        var required = date; required.people = "required"
        XCTAssertEqual(NativeEventTypes.peopleMode(required, entries: []), "required")
        XCTAssertEqual(NativeEventTypesDoc(["types": .array([.object(required.record)])]).type("t1").people, "required")
        var withField = auls; withField.fields = [NativeEventField(name: "Note")]
        XCTAssertTrue(NativeEventTypes.asksInput(withField, entries: []))
    }
}
