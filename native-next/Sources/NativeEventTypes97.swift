import SwiftUI
import LocalAuthentication

// EVENT-TYPES-CUSTOM-97: personal events with types the user defines (icon, colour, own fields), shared labels and a
// reusable list of people. Entries stay in the server setting «private-log» (server only); types, labels and people in
// «event-types». Same format as the site. An entry without a type is an «Incontro» (the entries made before build 98).
// Entry: id, day, time?, type, people[], person (first person, for older readers), values{fieldId: value}, labels[], note?

struct NativeEventField: Identifiable, Equatable {
    var id: String
    var name: String
    var kind: String
    var options: [String]
    init(id: String = "f" + UUID().uuidString.prefix(8).lowercased(), name: String = "", kind: String = "text", options: [String] = []) {
        self.id = id; self.name = name; self.kind = kind; self.options = options
    }
    init(_ r: Record) {
        self.init(id: r.text("id"), name: r.text("name"), kind: r.text("kind", fallback: "text"), options: (r["options"]?.array ?? []).map(\.string).filter { !$0.isEmpty })
    }
    var record: Record {
        var r: Record = ["id": .string(id), "name": .string(name.trimmingCharacters(in: .whitespaces)), "kind": .string(kind)]
        if ["choice", "multi"].contains(kind) { r["options"] = .array(options.map(JSONValue.string)) }
        return r
    }
}

struct NativeEventType: Identifiable, Equatable {
    var id: String
    var name: String
    var icon: String
    var color: String
    var isPrivate: Bool
    var brush: Bool
    var archived: Bool
    var fields: [NativeEventField]
    /// PERSONAL-DYNAMIC-105 (Nas 13/12): whether the type asks for people — "none", "optional" or "required".
    /// Empty = never set (types made before build 105): then it is read from the log (see NativeEventTypes.peopleMode).
    var people: String
    init(id: String = "t" + UUID().uuidString.prefix(8).lowercased(), name: String = "", icon: String = "star.fill", color: String = "blue",
         isPrivate: Bool = false, brush: Bool = false, archived: Bool = false, fields: [NativeEventField] = [], people: String = "") {
        self.id = id; self.name = name; self.icon = icon; self.color = color; self.isPrivate = isPrivate; self.brush = brush; self.archived = archived; self.fields = fields
        self.people = people
    }
    init(_ r: Record) {
        let people = r.text("people")
        self.init(id: r.text("id"), name: r.text("name"), icon: r.text("icon", fallback: "sparkles"), color: r.text("color", fallback: "violet"),
                  isPrivate: r.flag("private"), brush: r.flag("brush"), archived: r.flag("archived"), fields: r.records("fields").map(NativeEventField.init),
                  people: ["none", "optional", "required"].contains(people) ? people : "")
    }
    var record: Record {
        var r: Record = ["id": .string(id), "name": .string(name.trimmingCharacters(in: .whitespaces)), "icon": .string(icon), "color": .string(color),
                         "private": .bool(isPrivate), "brush": .bool(brush), "fields": .array(fields.map { .object($0.record) })]
        if archived { r["archived"] = .bool(true) }
        if !people.isEmpty { r["people"] = .string(people) }
        return r
    }
    static let incontro = NativeEventType(id: "incontro", name: "Incontro", icon: "sparkles", color: "violet", isPrivate: true, brush: true, people: "optional")
}

struct NativeEventPerson: Identifiable, Equatable {
    var name: String
    var archived = false
    /// The name when loaded: a rename also renames the person in every event.
    var original = ""
    var id: String { original.isEmpty ? name : original }
}

struct NativeEventTypesDoc: Equatable {
    var types: [NativeEventType]
    var labels: [String]
    var people: [NativeEventPerson]
    var revision: String = ""
    init(_ doc: Record) {
        let list = doc.records("types").map(NativeEventType.init).filter { !$0.id.isEmpty }
        types = list.isEmpty ? [.incontro] : list
        labels = (doc["labels"]?.array ?? []).map(\.string).filter { !$0.isEmpty }
        people = doc.records("people").map { NativeEventPerson(name: $0.text("name"), archived: $0.flag("archived"), original: $0.text("name")) }.filter { !$0.name.isEmpty }
    }
    var record: Record {
        ["version": .int(1), "types": .array(types.map { .object($0.record) }), "labels": .array(Array(NSOrderedSet(array: labels)).compactMap { $0 as? String }.map(JSONValue.string)),
         "people": .array(people.map { p in .object(["name": .string(p.name.trimmingCharacters(in: .whitespaces))].merging(p.archived ? ["archived": .bool(true)] : [:]) { a, _ in a }) })]
    }
    var active: [NativeEventType] { types.filter { !$0.archived } }
    func type(_ id: String) -> NativeEventType {
        let key = id.isEmpty ? "incontro" : id
        return types.first { $0.id == key } ?? types.first { $0.id == "incontro" } ?? .incontro
    }
}

struct NativeEventTypesError: LocalizedError { let errorDescription: String? }

@MainActor enum NativeEventTypes {
    static let kinds: [(String, String)] = [("text", "Testo"), ("number", "Numero"), ("duration", "Durata (minuti)"), ("choice", "Scelta"),
                                            ("multi", "Scelta, più risposte"), ("bool", "Sì / No"), ("rating", "Valutazione 1–5")]
    static let icons = ["sparkles", "cup.and.saucer.fill", "fork.knife", "wineglass.fill", "figure.walk", "person.2.fill", "moon.fill", "star.fill", "mappin",
                        "bag.fill", "sportscourt.fill", "airplane", "music.note", "stethoscope", "gift.fill", "film.fill", "book.fill", "phone.fill"]
    static let colors = ["violet", "pink", "blue", "green", "orange", "yellow", "teal", "grey"]

    /// Demo only (tour and screenshots): neutral types, one with a multiple-choice field.
    static let demoDoc: Record = ["types": .array([
        .object(["id": .string("incontro"), "name": .string("Incontro"), "icon": .string("sparkles"), "color": .string("violet"), "private": .bool(true), "brush": .bool(true), "people": .string("required"),
                 "fields": .array([.object(["id": .string("f_att"), "name": .string("Attività"), "kind": .string("multi"), "options": .array(["Cinema", "Cena", "Passeggiata", "Casa", "Una opzione con un testo molto lungo che deve andare a capo"].map(JSONValue.string))]),
                                   .object(["id": .string("f_min"), "name": .string("Durata"), "kind": .string("duration")]),
                                   .object(["id": .string("f_voto"), "name": .string("Voto"), "kind": .string("rating")])])]),
        .object(["id": .string("cena"), "name": .string("Cena"), "icon": .string("fork.knife"), "color": .string("orange"), "private": .bool(true), "brush": .bool(true), "fields": .array([]), "people": .string("none")])]),
        "people": .array([.object(["name": .string("Persona A")]), .object(["name": .string("Persona B")])])]
    static func read(_ store: NativeStore) async throws -> (doc: NativeEventTypesDoc, modified: Double) {
        if store.isDemo { return (NativeEventTypesDoc(demoDoc), 0) }
        let r = try await store.read("getSettings", args: [.string("event-types")]).object
        var doc=NativeEventTypesDoc(r.record("doc"));doc.revision=r.text("token");return (doc,r.amount("modified"))
    }
    static func save(_ store: NativeStore, _ doc: NativeEventTypesDoc, after modified: Double) async throws -> (doc: NativeEventTypesDoc, modified: Double) {
        if store.isDemo { return (NativeEventTypesDoc(doc.record), modified) }
        let when = max(Date().timeIntervalSince1970 * 1000, modified + 1)
        let r = try await store.read("saveSettings", args: [.string("event-types"), .object(doc.record), .number(when)]).object
        if r["saved"] != nil, !r.flag("saved") { throw NativeEventTypesError(errorDescription: "I tipi sono cambiati altrove (forse dal sito): riapri e riprova.") }
        return (NativeEventTypesDoc(r.record("doc")), r.amount("modified"))
    }
    static let peopleModes: [(String, String)] = [("none", "No"), ("optional", "Facoltative"), ("required", "Obbligatorie")]
    /// PERSONAL-DYNAMIC-105: the type's own setting; for a type that never set it, "optional" if any of its events has
    /// people (Incontro), otherwise "none" (a type like a service shift, where there is nobody to choose).
    static func peopleMode(_ type: NativeEventType, entries: [Record]) -> String {
        if !type.people.isEmpty { return type.people }
        return entries.contains { $0.text("type", fallback: "incontro") == type.id && !people($0).isEmpty } ? "optional" : "none"
    }
    /// True when adding an event of this type has something to fill in (people or fields): then a popup asks first.
    static func asksInput(_ type: NativeEventType, entries: [Record]) -> Bool {
        peopleMode(type, entries: entries) != "none" || !type.fields.isEmpty
    }
    static func people(_ entry: Record) -> [String] {
        let list = (entry["people"]?.array ?? []).map(\.string).filter { !$0.isEmpty }
        if !list.isEmpty { return list }
        return entry.text("person").isEmpty ? [] : [entry.text("person")]
    }
    /// The people of the log, most frequent first, without the archived ones.
    static func knownPeople(entries: [Record], doc: NativeEventTypesDoc) -> [String] {
        var count: [String: Int] = [:]
        for entry in entries { for name in people(entry) { count[name, default: 0] += 1 } }
        for person in doc.people where count[person.name] == nil { count[person.name] = 0 }
        let archived = Set(doc.people.filter(\.archived).map(\.name))
        return count.filter { !archived.contains($0.key) }.sorted { $0.value != $1.value ? $0.value > $1.value : $0.key < $1.key }.map(\.key)
    }
    static func valueText(_ field: NativeEventField, _ value: JSONValue?) -> String {
        guard let value else { return "" }
        switch field.kind {
        case "bool": return value.bool ? "Sì" : "No"
        case "rating": let n = max(0, min(5, Int(value.number))); return String(repeating: "★", count: n) + String(repeating: "☆", count: 5 - n)
        case "duration": return value.number > 0 ? String(Int(value.number)) + " min" : ""
        case "number": return value.number.formatted(.number.locale(Locale(identifier: "it_IT")))
        case "multi": return value.array.map(\.string).joined(separator: ", ")
        default: return value.string
        }
    }
    /// Day → icons of its types ("symbol|colour"), at most two: the month shows icons only, never names.
    static func dayIcons(entries: [Record], doc: NativeEventTypesDoc) -> [String: [String]] {
        var out: [String: [String]] = [:]
        for entry in entries {
            let t = doc.type(entry.text("type")), key = t.icon + "|" + t.color, day = entry.text("day")
            if !(out[day] ?? []).contains(key), (out[day] ?? []).count < 2 { out[day, default: []].append(key) }
        }
        return out
    }
}

struct NativeEventTypeIcon: View {
    let icon: String
    let color: String
    var body: some View { Image(systemName: icon).foregroundStyle(NativeDesign.eventColor(color)).accessibilityHidden(true) }
}

/// Month cell: the icons of the day's personal events, small, without text.
struct NativeEventDayIcons: View {
    let icons: [String]
    var body: some View {
        HStack(spacing: NativeDesign.Space.none) {
            ForEach(icons, id: \.self) { key in
                let parts = key.split(separator: "|").map(String.init)
                NativeEventTypeIcon(icon: parts.first ?? "sparkles", color: parts.count > 1 ? parts[1] : "violet")
            }
        }
        .font(.caption2).imageScale(.small)
        .frame(height: NativeDesign.Space.small)
        .accessibilityHidden(true)
    }
}

/// One input for a field of the chosen type.
struct NativeEventFieldInput: View {
    let field: NativeEventField
    @Binding var value: JSONValue?
    var body: some View {
        switch field.kind {
        case "number", "duration": numberInput
        case "choice": choiceInput
        case "multi": multiInput
        case "bool": boolInput
        case "rating": ratingInput
        default:
            TextField(field.name, text: Binding(get: { value?.string ?? "" }, set: { value = $0.isEmpty ? nil : .string($0) }))
                .accessibilityIdentifier("event-field-" + field.id)
        }
    }
    private var numberInput: some View {
        LabeledContent(field.kind == "duration" ? field.name + " (min)" : field.name) {
            TextField("—", text: Binding(get: { value.map { $0.number.formatted(.number.grouping(.never)) } ?? "" },
                                         set: { text in value = Double(text.replacingOccurrences(of: ",", with: ".")).map(JSONValue.number) }))
                .keyboardType(.decimalPad).multilineTextAlignment(.trailing)
        }.accessibilityIdentifier("event-field-" + field.id)
    }
    private var choiceInput: some View {
        VStack(alignment: .leading, spacing: NativeDesign.Space.xs) {
            Text(field.name).font(.footnote).foregroundStyle(NativeDesign.secondary)
            NativeEventWrapChips(options: field.options, isOn: { value?.string == $0 }, toggle: { value = value?.string == $0 ? nil : .string($0) }, identifier: "event-field-" + field.id + "-")
        }.accessibilityIdentifier("event-field-" + field.id)
    }
    private var multiInput: some View {
        VStack(alignment: .leading, spacing: NativeDesign.Space.xs) {
            Text(field.name).font(.footnote).foregroundStyle(NativeDesign.secondary)
            NativeEventWrapChips(options: field.options, isOn: { option in (value?.array ?? []).contains(.string(option)) }, toggle: { option in
                var list = (value?.array ?? []).filter { $0 != .string(option) }
                if !(value?.array ?? []).contains(.string(option)) { list.append(.string(option)) }
                value = list.isEmpty ? nil : .array(list)
            }, identifier: "event-field-" + field.id + "-")
        }.accessibilityIdentifier("event-field-" + field.id)
    }
    private var boolInput: some View {
        Picker(field.name, selection: Binding(get: { value.map { $0.bool ? "1" : "0" } ?? "" }, set: { value = $0.isEmpty ? nil : .bool($0 == "1") })) {
            Text("—").tag("")
            Text("Sì").tag("1")
            Text("No").tag("0")
        }.pickerStyle(.segmented).accessibilityIdentifier("event-field-" + field.id)
    }
    private var ratingInput: some View {
        LabeledContent(field.name) {
            HStack(spacing: NativeDesign.Space.xxs) {
                ForEach(1...5, id: \.self) { n in
                    Button { value = Int(value?.number ?? 0) == n ? nil : .int(n) } label: {
                        Image(systemName: Int(value?.number ?? 0) >= n ? "star.fill" : "star")
                            .frame(minWidth: NativeDesign.Layout.touchTarget * 0.75, minHeight: NativeDesign.Layout.touchTarget).contentShape(Rectangle())
                    }.buttonStyle(NativePressStyle()).foregroundStyle(NativeDesign.eventColor("yellow"))
                        .accessibilityLabel(String(n) + " su 5")
                }
            }
        }.accessibilityIdentifier("event-field-" + field.id)
    }
}

/// A row of selectable chips (types, people, labels).
struct NativeEventChip: Identifiable {
    let id: String
    let title: String
    var icon: String? = nil
    var color: String? = nil
}
struct NativeEventChips: View {
    let items: [NativeEventChip]
    let isOn: (String) -> Bool
    let toggle: (String) -> Void
    var identifier = "event-chip-"
    var body: some View {
        ScrollView(.horizontal, showsIndicators: false) {
            HStack(spacing: NativeDesign.Space.small) {
                ForEach(items) { item in
                    Button { toggle(item.id) } label: {
                        HStack(spacing: NativeDesign.Space.xs) {
                            if let icon = item.icon { NativeEventTypeIcon(icon: icon, color: item.color ?? "violet") }
                            Text(item.title).lineLimit(1)
                        }
                        .font(.footnote.weight(.semibold))
                        .padding(.horizontal, NativeDesign.Space.medium)
                        .frame(minHeight: NativeDesign.Layout.compactControl)
                        .modifier(NativeGlass())
                        .overlay(Capsule().strokeBorder(isOn(item.id) ? Color.primary : .clear, lineWidth: NativeDesign.Layout.selectionLine))
                        .frame(minHeight: NativeDesign.Layout.touchTarget)
                        .contentShape(Rectangle())
                    }
                    .buttonStyle(NativePressStyle())
                    .accessibilityAddTraits(isOn(item.id) ? .isSelected : [])
                    .accessibilityIdentifier(identifier + item.id)
                }
            }
        }
    }
}

struct NativeEventTypeEditor: View {
    @Binding var type: NativeEventType
    private let grid = [GridItem(.adaptive(minimum: NativeDesign.Layout.touchTarget), spacing: NativeDesign.Space.small)]
    var body: some View {
        LOForm {
            Section { TextField("Nome", text: $type.name).accessibilityIdentifier("event-type-name") }.listRowBackground(NativeDesign.surface)
            Section("Icona") {
                LazyVGrid(columns: grid, spacing: NativeDesign.Space.small) {
                    ForEach(NativeEventTypes.icons, id: \.self) { icon in
                        Button { type.icon = icon } label: {
                            Image(systemName: icon).font(.headline)
                                .foregroundStyle(NativeDesign.eventColor(type.color))
                                .frame(minWidth: NativeDesign.Layout.touchTarget, minHeight: NativeDesign.Layout.touchTarget)
                                .overlay(Circle().strokeBorder(type.icon == icon ? Color.primary : .clear, lineWidth: NativeDesign.Layout.selectionLine))
                                .contentShape(Rectangle())
                        }.buttonStyle(NativePressStyle()).accessibilityLabel(icon).accessibilityAddTraits(type.icon == icon ? .isSelected : [])
                    }
                }
            }.listRowBackground(NativeDesign.surface)
            Section("Colore") {
                HStack(spacing: NativeDesign.Space.small) {
                    ForEach(NativeEventTypes.colors, id: \.self) { color in
                        Button { type.color = color } label: {
                            Circle().fill(NativeDesign.eventColor(color))
                                .frame(width: NativeDesign.Layout.segmentHeight, height: NativeDesign.Layout.segmentHeight)
                                .overlay(Circle().strokeBorder(type.color == color ? Color.primary : .clear, lineWidth: NativeDesign.Layout.selectionLine))
                                .frame(minWidth: NativeDesign.Layout.touchTarget * 0.8, minHeight: NativeDesign.Layout.touchTarget).contentShape(Rectangle())
                        }.buttonStyle(NativePressStyle()).accessibilityLabel(color).accessibilityAddTraits(type.color == color ? .isSelected : [])
                    }
                }
            }.listRowBackground(NativeDesign.surface)
            Section("Persone") {
                Picker("Persone", selection: Binding(get: { type.people.isEmpty ? "optional" : type.people }, set: { type.people = $0 })) {
                    ForEach(NativeEventTypes.peopleModes, id: \.0) { Text($0.1).tag($0.0) }
                }.pickerStyle(.segmented).accessibilityIdentifier("event-type-people")
            }.listRowBackground(NativeDesign.surface)
            Section {
                Toggle("Pennello nel calendario", isOn: $type.brush)
            }.listRowBackground(NativeDesign.surface)
            Section("Campi") {
                ForEach($type.fields) { $field in
                    VStack(alignment: .leading, spacing: NativeDesign.Space.xs) {
                        TextField("Nome del campo", text: $field.name)
                        // Changing the kind gives the field a new id: old values of another kind stay out of sight instead of unreadable.
                        Picker("Tipo", selection: Binding(get: { field.kind }, set: { new in if new != field.kind { field.kind = new; field.id = "f" + UUID().uuidString.prefix(8).lowercased() } })) {
                            ForEach(NativeEventTypes.kinds.filter { $0.0 != "duration" || field.kind == "duration" }, id: \.0) { Text($0.1).tag($0.0) }
                        }
                        if ["choice", "multi"].contains(field.kind) {
                            TextField("Opzioni separate da virgola", text: Binding(get: { field.options.joined(separator: ", ") },
                                                                                   set: { field.options = $0.split(separator: ",").map { $0.trimmingCharacters(in: .whitespaces) }.filter { !$0.isEmpty } }))
                        }
                    }
                }
                .onDelete { type.fields.remove(atOffsets: $0) }
                Button { type.fields.append(NativeEventField()) } label: { Label("Aggiungi campo", systemImage: "plus") }.accessibilityIdentifier("event-field-add")
            }.listRowBackground(NativeDesign.surface)
        }
        .navigationTitle(type.name.isEmpty ? "Nuovo tipo" : type.name).navigationBarTitleDisplayMode(.inline)
    }
}
