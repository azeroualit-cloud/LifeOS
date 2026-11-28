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
    init(id: String = "t" + UUID().uuidString.prefix(8).lowercased(), name: String = "", icon: String = "star.fill", color: String = "blue",
         isPrivate: Bool = false, brush: Bool = false, archived: Bool = false, fields: [NativeEventField] = []) {
        self.id = id; self.name = name; self.icon = icon; self.color = color; self.isPrivate = isPrivate; self.brush = brush; self.archived = archived; self.fields = fields
    }
    init(_ r: Record) {
        self.init(id: r.text("id"), name: r.text("name"), icon: r.text("icon", fallback: "sparkles"), color: r.text("color", fallback: "violet"),
                  isPrivate: r.flag("private"), brush: r.flag("brush"), archived: r.flag("archived"), fields: r.records("fields").map(NativeEventField.init))
    }
    var record: Record {
        var r: Record = ["id": .string(id), "name": .string(name.trimmingCharacters(in: .whitespaces)), "icon": .string(icon), "color": .string(color),
                         "private": .bool(isPrivate), "brush": .bool(brush), "fields": .array(fields.map { .object($0.record) })]
        if archived { r["archived"] = .bool(true) }
        return r
    }
    static let incontro = NativeEventType(id: "incontro", name: "Incontro", icon: "sparkles", color: "violet", isPrivate: true, brush: true)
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
                                            ("multi", "Scelta multipla"), ("bool", "Sì / No"), ("rating", "Valutazione 1–5")]
    static let icons = ["sparkles", "cup.and.saucer.fill", "fork.knife", "wineglass.fill", "figure.walk", "person.2.fill", "moon.fill", "star.fill", "mappin",
                        "bag.fill", "sportscourt.fill", "airplane", "music.note", "stethoscope", "gift.fill", "film.fill", "book.fill", "phone.fill"]
    static let colors = ["violet", "pink", "blue", "green", "orange", "yellow", "teal", "grey"]

    static func read(_ store: NativeStore) async throws -> (doc: NativeEventTypesDoc, modified: Double) {
        if store.isDemo { return (NativeEventTypesDoc([:]), 0) }
        let r = try await store.read("getSettings", args: [.string("event-types")]).object
        return (NativeEventTypesDoc(r.record("doc")), r.amount("modified"))
    }
    static func save(_ store: NativeStore, _ doc: NativeEventTypesDoc, after modified: Double) async throws -> (doc: NativeEventTypesDoc, modified: Double) {
        if store.isDemo { return (NativeEventTypesDoc(doc.record), modified) }
        let when = max(Date().timeIntervalSince1970 * 1000, modified + 1)
        let r = try await store.read("saveSettings", args: [.string("event-types"), .object(doc.record), .number(when)]).object
        if r["saved"] != nil, !r.flag("saved") { throw NativeEventTypesError(errorDescription: "I tipi sono cambiati altrove (forse dal sito): riapri e riprova.") }
        return (NativeEventTypesDoc(r.record("doc")), r.amount("modified"))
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
        Picker(field.name, selection: Binding(get: { value?.string ?? "" }, set: { value = $0.isEmpty ? nil : .string($0) })) {
            Text("—").tag("")
            ForEach(field.options, id: \.self) { Text($0).tag($0) }
        }.accessibilityIdentifier("event-field-" + field.id)
    }
    private var multiInput: some View {
        VStack(alignment: .leading, spacing: NativeDesign.Space.xs) {
            Text(field.name).font(.footnote).foregroundStyle(NativeDesign.secondary)
            ForEach(field.options, id: \.self) { option in
                Toggle(option, isOn: Binding(
                    get: { (value?.array ?? []).contains(.string(option)) },
                    set: { on in
                        var list = (value?.array ?? []).filter { $0 != .string(option) }
                        if on { list.append(.string(option)) }
                        value = list.isEmpty ? nil : .array(list)
                    }))
            }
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
                    }.buttonStyle(.plain).foregroundStyle(NativeDesign.eventColor("yellow"))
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

struct NativePrivateDay: Identifiable { let day: String; var id: String { day } }

/// Personal events of a day (ex «Incontri»). Private types show their details only after Face ID / code.
struct NativePrivateDaySheet: View {
    @EnvironmentObject private var store: NativeStore
    @Environment(\.dismiss) private var dismiss
    let day: String
    @State private var entries: [Record] = []
    @State private var modified: Double = 0
    @State private var doc = NativeEventTypesDoc([:])
    @State private var docModified: Double = 0
    @State private var unlocked = false
    @State private var message: String?
    @State private var typeID = ""
    @State private var hasTime = false
    @State private var time = Date()
    @State private var chosenPeople: Set<String> = []
    @State private var newPeople = ""
    @State private var values: [String: JSONValue] = [:]
    @State private var chosenLabels: Set<String> = []
    @State private var note = ""
    @State private var managing = false
    @State private var busy = false

    private var dayEntries: [Record] { entries.filter { $0.text("day") == day }.sorted { $0.text("time") < $1.text("time") } }
    private var currentType: NativeEventType { doc.active.first { $0.id == typeID } ?? doc.active.first ?? .incontro }

    var body: some View {
        NavigationStack {
            List {
                daySection
                addSection
                fieldsSection
                summarySection
                if let message { Section { NativeInlineMessage(text: message) } }
                Section { Text("Visibile solo a te. Nel calendario restano solo le icone dei tipi; i dettagli dei tipi privati si aprono con Face ID.").font(.footnote).foregroundStyle(NativeDesign.secondary) }
            }
            .modifier(NativeListAppearance())
            .navigationTitle("Eventi personali").navigationBarTitleDisplayMode(.inline)
            .toolbar {
                ToolbarItem(placement: .cancellationAction) { NativeSheetCancel { dismiss() } }
                ToolbarItem(placement: .primaryAction) { Button("Tipi") { managing = true }.accessibilityIdentifier("event-types-open") }
            }
            .navigationDestination(isPresented: $managing) {
                NativeEventTypesScreen { newDoc, newModified, newEntries, entriesModified in
                    doc = newDoc; docModified = newModified
                    if let newEntries { entries = newEntries; modified = entriesModified }
                }
            }
            .task { await load() }
        }
        .accessibilityIdentifier("private-sheet")
    }

    @ViewBuilder private var daySection: some View {
        Section(CivilDate.agendaTitle(day)) {
            if dayEntries.isEmpty { Text("Nessun evento personale in questo giorno.").font(.footnote).foregroundStyle(NativeDesign.secondary) }
            ForEach(Array(dayEntries.enumerated()), id: \.offset) { _, entry in
                entryRow(entry)
                    .swipeActions { Button("Elimina", role: .destructive) { Task { await save(entries.filter { $0.text("id") != entry.text("id") }) } }.tint(NativeDesign.swipeDelete) }
            }
            if !unlocked, dayEntries.contains(where: { doc.type($0.text("type")).isPrivate }) {
                Button("Mostra i dettagli") { unlock() }.accessibilityIdentifier("private-details")
            }
        }
    }
    private func entryRow(_ entry: Record) -> some View {
        let t = doc.type(entry.text("type")), hidden = t.isPrivate && !unlocked, people = NativeEventTypes.people(entry)
        let details = t.fields.map { ($0.name, NativeEventTypes.valueText($0, entry["values"]?.object[$0.id])) }.filter { !$0.1.isEmpty }
        let labels = (entry["labels"]?.array ?? []).map(\.string)
        return HStack(alignment: .firstTextBaseline, spacing: NativeDesign.Space.small) {
            NativeEventTypeIcon(icon: t.icon, color: t.color)
            VStack(alignment: .leading, spacing: NativeDesign.Space.xxs) {
                Text([t.name, entry.text("time"), hidden ? "" : people.joined(separator: ", ")].filter { !$0.isEmpty }.joined(separator: " · ")).font(.headline)
                if !hidden {
                    if !details.isEmpty { Text(details.map { $0.0 + ": " + $0.1 }.joined(separator: " · ")).font(.footnote).foregroundStyle(NativeDesign.secondary) }
                    if !labels.isEmpty { Text(labels.map { "#" + $0 }.joined(separator: " ")).font(.footnote).foregroundStyle(NativeDesign.secondary) }
                    if !entry.text("note").isEmpty { Text(entry.text("note")).font(.footnote).foregroundStyle(NativeDesign.secondary) }
                }
            }
        }
    }

    @ViewBuilder private var addSection: some View {
        Section("Aggiungi") {
            NativeEventChips(items: doc.active.map { NativeEventChip(id: $0.id, title: $0.name, icon: $0.icon, color: $0.color) }, isOn: { $0 == currentType.id },
                             toggle: { typeID = $0; values = [:] }, identifier: "event-type-")
            Toggle("Con un orario", isOn: $hasTime.animation())
            if hasTime { DatePicker("Ora", selection: $time, displayedComponents: .hourAndMinute) }
            let people = NativeEventTypes.knownPeople(entries: entries, doc: doc)
            if !people.isEmpty {
                NativeEventChips(items: people.map { NativeEventChip(id: $0, title: $0) }, isOn: { chosenPeople.contains($0) },
                                 toggle: { name in if chosenPeople.contains(name) { chosenPeople.remove(name) } else { chosenPeople.insert(name) } }, identifier: "event-person-")
            }
            TextField(people.isEmpty ? "Con chi (più nomi separati da virgola)" : "Altre persone, separate da virgola", text: $newPeople)
                .textInputAutocapitalization(.words).accessibilityIdentifier("private-person")
        }
    }
    @ViewBuilder private var fieldsSection: some View {
        let t = currentType
        Section(t.fields.isEmpty ? "Dettagli" : "Campi di «" + t.name + "»") {
            ForEach(t.fields) { field in
                NativeEventFieldInput(field: field, value: Binding(get: { values[field.id] }, set: { values[field.id] = $0 }))
            }
            if !doc.labels.isEmpty {
                NativeEventChips(items: doc.labels.map { NativeEventChip(id: $0, title: "#" + $0) }, isOn: { chosenLabels.contains($0) },
                                 toggle: { l in if chosenLabels.contains(l) { chosenLabels.remove(l) } else { chosenLabels.insert(l) } }, identifier: "event-label-")
            }
            TextField("Nota (facoltativa)", text: $note).accessibilityIdentifier("private-note")
            Button("Aggiungi " + t.name) { Task { await add() } }.disabled(busy).accessibilityIdentifier("private-add")
        }
    }
    @ViewBuilder private var summarySection: some View {
        Section("Riepilogo") {
            if unlocked {
                ForEach(summary, id: \.name) { row in
                    LabeledContent(row.name, value: NativeLifeStats.count(row.year, "evento", "eventi") + " quest'anno · " + String(row.total) + " in tutto")
                }
                ForEach(typeSummary, id: \.0) { item in
                    let t = doc.type(item.0)
                    LabeledContent { Text(String(item.1)) } label: { Label { Text(t.name) } icon: { NativeEventTypeIcon(icon: t.icon, color: t.color) } }
                }
                if summary.isEmpty { Text("Ancora nessun evento personale.").font(.footnote) }
            } else {
                Button("Mostra il riepilogo") { unlock() }.accessibilityIdentifier("private-unlock")
            }
        }
    }

    private var summary: [(name: String, year: Int, total: Int)] {
        let year = String(day.prefix(4))
        var rows: [String: (Int, Int)] = [:]
        for entry in entries {
            let names = NativeEventTypes.people(entry)
            for name in names.isEmpty ? ["—"] : names {
                let old = rows[name] ?? (0, 0)
                rows[name] = (old.0 + (entry.text("day").hasPrefix(year) ? 1 : 0), old.1 + 1)
            }
        }
        return rows.map { (name: $0.key, year: $0.value.0, total: $0.value.1) }.sorted { $0.total > $1.total }
    }
    private var typeSummary: [(String, Int)] {
        Dictionary(grouping: entries, by: { $0.text("type", fallback: "incontro") }).map { ($0.key, $0.value.count) }.sorted { $0.1 > $1.1 }
    }

    private func load() async {
        do {
            let r = try await NativePrivateLog.read(store); entries = r.entries; modified = r.modified
            let t = try await NativeEventTypes.read(store); doc = t.doc; docModified = t.modified
        } catch { message = "Eventi personali non disponibili: aggiorna il server." }
    }
    @discardableResult private func save(_ list: [Record]) async -> Bool {
        do {
            let r = try await NativePrivateLog.save(store, list, after: modified)
            entries = r.entries; modified = r.modified; message = nil; return true
        } catch { message = error.localizedDescription; return false }
    }
    private func add() async {
        busy = true; defer { busy = false }
        let t = currentType
        let typed = newPeople.split(separator: ",").map { $0.trimmingCharacters(in: .whitespaces) }.filter { !$0.isEmpty }
        let known = NativeEventTypes.knownPeople(entries: entries, doc: doc)
        var people = known.filter { chosenPeople.contains($0) }
        for name in typed where !people.contains(name) { people.append(name) }
        var entry: Record = ["id": .string(UUID().uuidString), "day": .string(day), "type": .string(t.id), "people": .array(people.map(JSONValue.string))]
        if let first = people.first { entry["person"] = .string(first) }
        if hasTime { entry["time"] = .string(time.formatted(.dateTime.hour(.twoDigits(amPM: .omitted)).minute(.twoDigits).locale(Locale(identifier: "it_IT")))) }
        let kept = values.filter { key, _ in t.fields.contains { $0.id == key } }
        if !kept.isEmpty { entry["values"] = .object(kept) }
        let labels = doc.labels.filter { chosenLabels.contains($0) }
        if !labels.isEmpty { entry["labels"] = .array(labels.map(JSONValue.string)) }
        let text = note.trimmingCharacters(in: .whitespaces)
        if !text.isEmpty { entry["note"] = .string(text) }
        guard await save(entries + [entry]) else { return }
        let fresh = people.filter { name in !doc.people.contains { $0.name == name } }
        if !fresh.isEmpty {
            var next = doc; next.people += fresh.map { NativeEventPerson(name: $0, original: $0) }
            if let r = try? await NativeEventTypes.save(store, next, after: docModified) { doc = r.doc; docModified = r.modified }
        }
        chosenPeople = []; newPeople = ""; values = [:]; chosenLabels = []; note = ""; hasTime = false
    }
    private func unlock() {
        // Demo data has nothing private; the tour must not stop on the passcode screen.
        if store.isDemo { unlocked = true; return }
        let context = LAContext()
        var error: NSError?
        guard context.canEvaluatePolicy(.deviceOwnerAuthentication, error: &error) else { unlocked = true; return }
        context.evaluatePolicy(.deviceOwnerAuthentication, localizedReason: "Mostra i dettagli degli eventi personali") { ok, _ in
            Task { @MainActor in unlocked = ok }
        }
    }
}

/// Types, fields, labels and people (the same list as Admin on the site).
struct NativeEventTypesScreen: View {
    @EnvironmentObject private var store: NativeStore
    @Environment(\.dismiss) private var dismiss
    let onSaved: (NativeEventTypesDoc, Double, [Record]?, Double) -> Void
    @State private var draft: NativeEventTypesDoc?
    @State private var modified: Double = 0
    @State private var newLabel = ""
    @State private var message: String?
    @State private var busy = false
    @State private var openType: String?

    var body: some View {
        List {
            if let draft {
                typesSection(draft)
                labelsSection
                peopleSection
            } else {
                ProgressView()
            }
            if let message { Section { NativeInlineMessage(text: message) } }
        }
        .modifier(NativeListAppearance())
        .navigationTitle("Tipi di evento").navigationBarTitleDisplayMode(.inline)
        .toolbar { ToolbarItem(placement: .confirmationAction) { Button("Salva") { Task { await save() } }.disabled(busy || draft == nil).accessibilityIdentifier("event-types-save") } }
        .navigationDestination(item: $openType) { id in
            if let index = draft?.types.firstIndex(where: { $0.id == id }) {
                NativeEventTypeEditor(type: Binding(get: { draft?.types[index] ?? .incontro }, set: { draft?.types[index] = $0 }))
            }
        }
        .task {
            guard draft == nil else { return }
            do { let r = try await NativeEventTypes.read(store); draft = r.doc; modified = r.modified }
            catch { message = error.localizedDescription }
            if let entries = try? await NativePrivateLog.read(store).entries, var d = draft {
                for name in NativeEventTypes.knownPeople(entries: entries, doc: d) where !d.people.contains(where: { $0.name == name }) {
                    d.people.append(NativeEventPerson(name: name, original: name))
                }
                draft = d
            }
        }
    }
    private func typesSection(_ d: NativeEventTypesDoc) -> some View {
        Section("Tipi") {
            ForEach(d.types) { t in
                Button { openType = t.id } label: {
                    HStack(spacing: NativeDesign.Space.small) {
                        NativeEventTypeIcon(icon: t.icon, color: t.color)
                        VStack(alignment: .leading, spacing: NativeDesign.Space.xxs) {
                            Text(t.name.isEmpty ? "Nuovo tipo" : t.name).font(.headline).foregroundStyle(Color.primary)
                            Text(t.archived ? "Archiviato" : [t.isPrivate ? "Privato" : "", t.brush ? "Pennello" : "", NativeLifeStats.count(t.fields.count, "campo", "campi")].filter { !$0.isEmpty }.joined(separator: " · "))
                                .font(.footnote).foregroundStyle(NativeDesign.secondary)
                        }
                        Spacer(minLength: NativeDesign.Space.small)
                        Image(systemName: "chevron.right").font(.footnote).foregroundStyle(.tertiary)
                    }.contentShape(Rectangle())
                }.buttonStyle(.plain).accessibilityIdentifier("event-type-row-" + t.id)
            }
            Button {
                let t = NativeEventType(); draft?.types.append(t); openType = t.id
            } label: { Label("Nuovo tipo", systemImage: "plus") }.accessibilityIdentifier("event-type-add")
        }
    }
    private var labelsSection: some View {
        Section {
            ForEach(draft?.labels ?? [], id: \.self) { label in
                Text("#" + label).swipeActions { Button("Elimina", role: .destructive) { draft?.labels.removeAll { $0 == label } }.tint(NativeDesign.swipeDelete) }
            }
            HStack {
                TextField("Nuova etichetta", text: $newLabel).accessibilityIdentifier("event-label-new")
                Button("Aggiungi") {
                    let l = newLabel.trimmingCharacters(in: .whitespaces)
                    if !l.isEmpty, !(draft?.labels.contains(l) ?? true) { draft?.labels.append(l) }
                    newLabel = ""
                }.disabled(newLabel.trimmingCharacters(in: .whitespaces).isEmpty)
            }
        } header: { Text("Etichette") } footer: { Text("Valgono per tutti i tipi, per esempio «weekend», «con amici», «fuori casa».") }
    }
    private var peopleSection: some View {
        Section {
            ForEach(Array((draft?.people ?? []).enumerated()), id: \.offset) { index, _ in
                HStack {
                    TextField("Nome", text: Binding(get: { draft?.people[index].name ?? "" }, set: { draft?.people[index].name = $0 }))
                        .textInputAutocapitalization(.words)
                    Toggle("Archiviata", isOn: Binding(get: { draft?.people[index].archived ?? false }, set: { draft?.people[index].archived = $0 }))
                        .labelsHidden().accessibilityLabel("Archiviata")
                }
            }
        } header: { Text("Persone") } footer: { Text("Rinominare una persona la rinomina anche in tutti i suoi eventi. Una persona archiviata non compare tra le scelte.") }
    }
    private func save() async {
        guard let d = draft else { return }
        if d.types.contains(where: { $0.name.trimmingCharacters(in: .whitespaces).isEmpty }) || d.types.flatMap(\.fields).contains(where: { $0.name.trimmingCharacters(in: .whitespaces).isEmpty }) {
            message = "Ogni tipo e ogni campo ha bisogno di un nome."; return
        }
        if d.active.isEmpty { message = "Serve almeno un tipo non archiviato."; return }
        let names = d.people.map { $0.name.trimmingCharacters(in: .whitespaces) }
        if names.contains(where: \.isEmpty) || Set(names).count != names.count { message = "Le persone hanno bisogno di nomi diversi e non vuoti."; return }
        busy = true; defer { busy = false }
        do {
            var renamed: [Record]?, entriesModified: Double = 0
            let renames = Dictionary(d.people.filter { !$0.original.isEmpty && $0.original != $0.name.trimmingCharacters(in: .whitespaces) }
                .map { ($0.original, $0.name.trimmingCharacters(in: .whitespaces)) }, uniquingKeysWith: { a, _ in a })
            if !renames.isEmpty {
                let log = try await NativePrivateLog.read(store)
                let list = log.entries.map { entry -> Record in
                    let people = NativeEventTypes.people(entry).map { renames[$0] ?? $0 }
                    guard !people.isEmpty else { return entry }
                    var e = entry; e["people"] = .array(people.map(JSONValue.string)); e["person"] = .string(people[0]); return e
                }
                let r = try await NativePrivateLog.save(store, list, after: log.modified)
                renamed = r.entries; entriesModified = r.modified
            }
            let r = try await NativeEventTypes.save(store, d, after: modified)
            onSaved(r.doc, r.modified, renamed, entriesModified)
            dismiss()
        } catch { message = error.localizedDescription }
    }
}

struct NativeEventTypeEditor: View {
    @Binding var type: NativeEventType
    private let grid = [GridItem(.adaptive(minimum: NativeDesign.Layout.touchTarget), spacing: NativeDesign.Space.small)]
    var body: some View {
        Form {
            Section { TextField("Nome", text: $type.name).accessibilityIdentifier("event-type-name") }
            Section("Icona") {
                LazyVGrid(columns: grid, spacing: NativeDesign.Space.small) {
                    ForEach(NativeEventTypes.icons, id: \.self) { icon in
                        Button { type.icon = icon } label: {
                            Image(systemName: icon).font(.headline)
                                .foregroundStyle(NativeDesign.eventColor(type.color))
                                .frame(minWidth: NativeDesign.Layout.touchTarget, minHeight: NativeDesign.Layout.touchTarget)
                                .overlay(Circle().strokeBorder(type.icon == icon ? Color.primary : .clear, lineWidth: NativeDesign.Layout.selectionLine))
                                .contentShape(Rectangle())
                        }.buttonStyle(.plain).accessibilityLabel(icon).accessibilityAddTraits(type.icon == icon ? .isSelected : [])
                    }
                }
            }
            Section("Colore") {
                HStack(spacing: NativeDesign.Space.small) {
                    ForEach(NativeEventTypes.colors, id: \.self) { color in
                        Button { type.color = color } label: {
                            Circle().fill(NativeDesign.eventColor(color))
                                .frame(width: NativeDesign.Layout.segmentHeight, height: NativeDesign.Layout.segmentHeight)
                                .overlay(Circle().strokeBorder(type.color == color ? Color.primary : .clear, lineWidth: NativeDesign.Layout.selectionLine))
                                .frame(minWidth: NativeDesign.Layout.touchTarget * 0.8, minHeight: NativeDesign.Layout.touchTarget).contentShape(Rectangle())
                        }.buttonStyle(.plain).accessibilityLabel(color).accessibilityAddTraits(type.color == color ? .isSelected : [])
                    }
                }
            }
            Section {
                Toggle("Privato", isOn: $type.isPrivate)
                Toggle("Pennello nel calendario", isOn: $type.brush)
                Toggle("Archiviato", isOn: $type.archived)
            } footer: { Text("Privato: nel calendario solo l'icona, i dettagli con Face ID. Pennello: si aggiunge toccando i giorni, come i turni. Archiviato: non si usa più, i vecchi eventi restano.") }
            Section("Campi") {
                ForEach($type.fields) { $field in
                    VStack(alignment: .leading, spacing: NativeDesign.Space.xs) {
                        TextField("Nome del campo", text: $field.name)
                        Picker("Tipo", selection: $field.kind) { ForEach(NativeEventTypes.kinds, id: \.0) { Text($0.1).tag($0.0) } }
                        if ["choice", "multi"].contains(field.kind) {
                            TextField("Opzioni separate da virgola", text: Binding(get: { field.options.joined(separator: ", ") },
                                                                                   set: { field.options = $0.split(separator: ",").map { $0.trimmingCharacters(in: .whitespaces) }.filter { !$0.isEmpty } }))
                        }
                    }
                }
                .onDelete { type.fields.remove(atOffsets: $0) }
                Button { type.fields.append(NativeEventField()) } label: { Label("Aggiungi campo", systemImage: "plus") }.accessibilityIdentifier("event-field-add")
            }
        }
        .navigationTitle(type.name.isEmpty ? "Nuovo tipo" : type.name).navigationBarTitleDisplayMode(.inline)
    }
}
