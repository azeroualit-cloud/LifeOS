import SwiftUI
import LocalAuthentication

// EVENTI-PERSONALI-100 (Nas, 5/12): personal events live in the day agenda, with one «Aggiungi» menu and one place to manage types.
// Name, people and details are hidden by default and shown only after Face ID / code. Writes go by id to the Worker
// (applyEventOps / applyTypeOps), never the whole log: no more overwriting between devices, and the outcome is always shown.
// Same data format as the site (see web/events-api.js).

extension NativePrivateLog {
    /// Add / update / remove by id. `current` is only used by the demo and by an older Worker that lacks applyEventOps.
    static func apply(_ store: NativeStore, _ ops: [Record], current: [Record]) async throws -> (entries: [Record], modified: Double) {
        if store.isDemo { return (applyLocally(ops, to: current), 0) }
        let args: [JSONValue] = [.array(ops.map(JSONValue.object))]
        // OFFLINE-109: operations by id can wait on the phone: they are sent as they are when the network is back.
        if NativeNetworkMonitor.shared.offline { try store.queueOffline("applyEventOps", [:], args: args); return (applyLocally(ops, to: current), 0) }
        do {
            let r = try await store.read("applyEventOps", args: args).object
            return (r.record("doc").records("entries"), r.amount("modified"))
        } catch {
            if NativeOfflinePolicy.notSent(error) { try store.queueOffline("applyEventOps", [:], args: args); return (applyLocally(ops, to: current), 0) }
            let text = error.localizedDescription.lowercased()
            guard NativePrivateLog.isMissingOperation(text) else { throw error }
            // Older Worker: whole-document save, but now the outcome is checked.
            let fresh = try await read(store)
            let list = applyLocally(ops, to: fresh.entries)
            let when = max(Date().timeIntervalSince1970 * 1000, fresh.modified + 1)
            let r = try await store.read("saveSettings", args: [.string("private-log"), .object(["entries": .array(list.map(JSONValue.object))]), .number(when)]).object
            if r["saved"] != nil, !r.flag("saved") { throw NativeEventTypesError(errorDescription: "Non salvato: i dati erano cambiati altrove. Riprova.") }
            return (list, r.amount("modified"))
        }
    }
    /// IPA-102 (Nas 7/12, «Operazione non riuscita» adding a personal event): the app's Worker (lifeos-native-test) is older than
    /// applyEventOps and answers «Operazione non disponibile.» for unknown operations. Treat that like «sconosciuta» and fall back.
    nonisolated static func isMissingOperation(_ lowercased: String) -> Bool {
        lowercased.contains("sconosciut") || lowercased.contains("unknown") || lowercased.contains("non disponibile")
    }
    static func applyLocally(_ ops: [Record], to list: [Record]) -> [Record] {
        var out = list
        for op in ops {
            let kind = op.text("op"), id = op.text("id", fallback: op.record("entry").text("id"))
            let index = out.firstIndex { $0.text("id") == id }
            switch kind {
            case "add": if let index { out[index] = op.record("entry") } else { out.append(op.record("entry")) }
            case "update":
                guard let index else { continue }
                for (key, value) in op.record("patch") { if value == .null { out[index][key] = nil } else { out[index][key] = value } }
            case "remove": if let index { out.remove(at: index) }
            default: break
            }
        }
        return out
    }
}

extension NativeEventTypes {
    /// upsertType / removeType / addPeople / renamePerson (the Worker archives a type that has events instead of deleting it).
    static func applyTypes(_ store: NativeStore, _ ops: [Record], current: NativeEventTypesDoc) async throws -> (doc: NativeEventTypesDoc, modified: Double) {
        if store.isDemo { return (current, 0) }
        do {
            let r = try await store.read("applyTypeOps", args: [.array(ops.map(JSONValue.object))]).object
            return (NativeEventTypesDoc(r.record("doc")), r.amount("modified"))
        } catch {
            guard NativePrivateLog.isMissingOperation(error.localizedDescription.lowercased()) else { throw error }
            // Older Worker: save the edited document whole, on top of the latest revision.
            let fresh = try await read(store)
            return try await save(store, current, after: fresh.modified)
        }
    }
}

/// Face ID / code, shared by the day sheet.
@MainActor enum NativePersonalLock {
    static func unlock(isDemo: Bool, _ done: @escaping (Bool) -> Void) {
        // Demo data has nothing private; the tour must not stop on the passcode screen.
        if isDemo { done(true); return }
        let context = LAContext()
        var error: NSError?
        guard context.canEvaluatePolicy(.deviceOwnerAuthentication, error: &error) else { done(true); return }
        context.evaluatePolicy(.deviceOwnerAuthentication, localizedReason: "Mostra nomi e dettagli degli eventi personali") { ok, _ in
            Task { @MainActor in done(ok) }
        }
    }
}

/// Chips that wrap (choice / multiple choice fields, never a stack of switches).
struct NativeEventWrapChips: View {
    let options: [String]
    let isOn: (String) -> Bool
    let toggle: (String) -> Void
    var identifier = "event-option-"
    var body: some View {
        LOFlowLayout {
            ForEach(options, id: \.self) { option in
                Button { toggle(option) } label: {
                    Text(option).lineLimit(3).multilineTextAlignment(.leading).font(.footnote.weight(.semibold))
                        .padding(.horizontal, NativeDesign.Space.medium)
                        .frame(minHeight: NativeDesign.Layout.compactControl)
                        .modifier(NativeGlass())
                        .overlay(Capsule().strokeBorder(isOn(option) ? Color.primary : .clear, lineWidth: NativeDesign.Layout.selectionLine))
                        .frame(minHeight: NativeDesign.Layout.touchTarget)
                        .contentShape(Rectangle())
                }
                .buttonStyle(NativePressStyle())
                .accessibilityAddTraits(isOn(option) ? .isSelected : [])
                .accessibilityIdentifier(identifier + option)
            }
        }
    }
}

struct NativePrivateDay: Identifiable {
    let day: String
    var addType: String? = nil
    var editID: String? = nil
    var manageTypes = false
    var id: String { day + "|" + (addType ?? "") + "|" + (editID ?? "") + (manageTypes ? "|types" : "") }
}

/// The personal events of a day (list, add, edit, remove with undo). Names, people and details only after Face ID.
struct NativePrivateDaySheet: View {
    @EnvironmentObject private var store: NativeStore
    @Environment(\.dismiss) private var dismiss
    let day: String
    var addType: String? = nil
    var editID: String? = nil
    var manageTypes = false
    @State private var entries: [Record] = []
    @State private var doc = NativeEventTypesDoc([:])
    @State private var unlocked = false
    @State private var message: String?
    @State private var form = false
    @State private var editing: String?
    @State private var typeID = ""
    @State private var hasTime = false
    @State private var time = Date()
    @State private var chosenPeople: Set<String> = []
    @State private var newPerson = ""
    @State private var values: [String: JSONValue] = [:]
    @State private var stash: [String: [String: JSONValue]] = [:]
    @State private var note = ""
    @State private var undo: [Record] = []
    @State private var managing = false
    @State private var busy = false

    private var dayEntries: [Record] { entries.filter { $0.text("day") == day }.sorted { ($0.text("time").isEmpty ? "99:99" : $0.text("time")) < ($1.text("time").isEmpty ? "99:99" : $1.text("time")) } }
    private var currentType: NativeEventType { doc.active.first { $0.id == typeID } ?? doc.type(typeID) }

    var body: some View {
        NavigationStack {
            List {
                daySection
                if form { formSections } else { addSection }
                if !undo.isEmpty { undoSection }
                if let message { Section { NativeInlineMessage(text: message) } }
            }
            .modifier(NativeListAppearance())
            .navigationTitle(CivilDate.agendaTitle(day)).navigationBarTitleDisplayMode(.inline)
            .toolbar { ToolbarItem(placement: .cancellationAction) { NativeSheetCancel { dismiss() } } }
            .navigationDestination(isPresented: $managing) {
                NativeEventTypesScreen { newDoc, _, newEntries, _ in
                    doc = newDoc
                    if let newEntries { entries = newEntries }
                }
            }
            .task { await load() }
        }
        .accessibilityIdentifier("private-sheet")
    }

    // MARK: list
    @ViewBuilder private var daySection: some View {
        Section {
            if dayEntries.isEmpty { Text("Nessun evento personale in questo giorno.").font(.footnote).foregroundStyle(NativeDesign.secondary) }
            ForEach(Array(dayEntries.enumerated()), id: \.offset) { _, entry in
                Button { if unlocked { startEdit(entry) } else { unlock { startEdit(entry) } } } label: { row(entry) }
                    .buttonStyle(NativePressStyle())
                    .swipeActions { Button("Togli", role: .destructive) { Task { await remove(entry) } }.tint(NativeDesign.swipeDelete) }
                    .accessibilityIdentifier("private-entry-" + entry.text("id"))
            }
            if !unlocked, !dayEntries.isEmpty {
                Button("Mostra nomi e dettagli") { unlock(nil) }.accessibilityIdentifier("private-unlock")
            }
        }
    }
    private func row(_ entry: Record) -> some View {
        let t = doc.type(entry.text("type")), people = NativeEventTypes.people(entry)
        let details = t.fields.map { ($0.name, NativeEventTypes.valueText($0, entry["values"]?.object[$0.id])) }.filter { !$0.1.isEmpty }
        return HStack(alignment: .firstTextBaseline, spacing: NativeDesign.Space.small) {
            NativeEventTypeIcon(icon: t.icon, color: t.color)
            VStack(alignment: .leading, spacing: NativeDesign.Space.xxs) {
                if unlocked {
                    Text([t.name, entry.text("time"), people.joined(separator: ", ")].filter { !$0.isEmpty }.joined(separator: " · ")).font(.headline)
                    if !details.isEmpty { Text(details.map { $0.0 + ": " + $0.1 }.joined(separator: " · ")).font(.footnote).foregroundStyle(NativeDesign.secondary) }
                    if !entry.text("note").isEmpty { Text(entry.text("note")).font(.footnote).foregroundStyle(NativeDesign.secondary) }
                } else {
                    Text("Evento personale").font(.headline)
                    Text("Nascosto").font(.footnote).foregroundStyle(NativeDesign.secondary)
                }
            }
            Spacer(minLength: NativeDesign.Space.small)
        }.contentShape(Rectangle())
    }
    @ViewBuilder private var addSection: some View {
        Section("Aggiungi") {
            NativeEventChips(items: doc.active.map { NativeEventChip(id: $0.id, title: $0.name, icon: $0.icon, color: $0.color) }, isOn: { _ in false },
                             toggle: { id in
                                 // PERSONAL-DYNAMIC-105: a type with nothing to ask is added at the tap, no form.
                                 if NativeEventTypes.asksInput(doc.type(id), entries: entries) { startAdd(id) } else { Task { await quickAdd(id) } }
                             }, identifier: "event-type-")
            Button("Modifica tipi") { managing = true }.font(.footnote).accessibilityIdentifier("event-types-open")
        }
    }
    @ViewBuilder private var undoSection: some View {
        Section {
            ForEach(Array(undo.enumerated()), id: \.offset) { _, entry in
                HStack {
                    Text("Tolto").foregroundStyle(NativeDesign.secondary)
                    Spacer()
                    Button("Annulla") { Task { await restore(entry) } }.accessibilityIdentifier("private-undo")
                }
            }
        }
    }

    // MARK: form
    @ViewBuilder private var formSections: some View {
        Section("Tipo") {
            NativeEventChips(items: doc.active.map { NativeEventChip(id: $0.id, title: $0.name, icon: $0.icon, color: $0.color) }, isOn: { $0 == currentType.id },
                             toggle: { switchType($0) }, identifier: "event-type-")
            Button { managing = true } label: { Label("Gestisci tipi", systemImage: "gearshape") }.font(.footnote).accessibilityIdentifier("event-types-open")
        }
        Section("Quando") {
            Toggle("Con un orario", isOn: $hasTime.animation())
            if hasTime { DatePicker("Ora", selection: $time, displayedComponents: .hourAndMinute) }
        }
        let peopleMode = NativeEventTypes.peopleMode(currentType, entries: entries)
        if peopleMode != "none" { Section(peopleMode == "required" ? "Con chi" : "Con chi (facoltativo)") {
            if unlocked {
                let people = NativeEventTypes.knownPeople(entries: entries, doc: doc) + chosenPeople.filter { name in !NativeEventTypes.knownPeople(entries: entries, doc: doc).contains(name) }.sorted()
                if !people.isEmpty {
                    NativeEventChips(items: people.map { NativeEventChip(id: $0, title: $0) }, isOn: { chosenPeople.contains($0) },
                                     toggle: { name in if chosenPeople.contains(name) { chosenPeople.remove(name) } else { chosenPeople.insert(name) } }, identifier: "event-person-")
                }
                HStack {
                    TextField("Nuova persona", text: $newPerson).textInputAutocapitalization(.words).accessibilityIdentifier("private-person")
                    Button("Aggiungi") {
                        let n = newPerson.trimmingCharacters(in: .whitespaces)
                        if !n.isEmpty { chosenPeople.insert(n) }
                        newPerson = ""
                    }.disabled(newPerson.trimmingCharacters(in: .whitespaces).isEmpty)
                }
            } else {
                Button("Scegli con chi (Face ID)") { unlock(nil) }.accessibilityIdentifier("private-unlock-people")
            }
        } }
        if !currentType.fields.isEmpty {
            Section("Dettagli di «" + currentType.name + "»") {
                ForEach(currentType.fields) { field in
                    NativeEventFieldInput(field: field, value: Binding(get: { values[field.id] }, set: { values[field.id] = $0 }))
                }
            }
        }
        Section {
            TextField("Nota (facoltativa)", text: $note).accessibilityIdentifier("private-note")
        }
        Section {
            Button(editing == nil ? "Aggiungi " + currentType.name : "Salva") { Task { await saveForm() } }.disabled(busy || (peopleMode == "required" && chosenPeople.isEmpty)).accessibilityIdentifier("private-add")
            if let editing, let entry = entries.first(where: { $0.text("id") == editing }) {
                Button("Togli", role: .destructive) { Task { await remove(entry); form = false } }
            }
            Button("Annulla") { form = false; editing = nil }
        }
    }
    private func resetForm(_ type: String) {
        typeID = type; hasTime = false; time = Date(); chosenPeople = []; newPerson = ""; values = [:]; stash = [:]; note = ""
    }
    private func startAdd(_ type: String) { resetForm(type); editing = nil; form = true }
    private func startEdit(_ entry: Record) {
        resetForm(entry.text("type", fallback: "incontro")); editing = entry.text("id")
        chosenPeople = Set(NativeEventTypes.people(entry)); note = entry.text("note")
        values = entry.record("values")
        let t = entry.text("time")
        if !t.isEmpty { let f = DateFormatter(); f.dateFormat = "HH:mm"; if let d = f.date(from: t) { time = d; hasTime = true } }
        form = true
    }
    /// Changing type keeps time, people and note, and the details already typed for each type.
    private func switchType(_ id: String) {
        stash[currentType.id] = values
        typeID = id; values = stash[id] ?? [:]
    }
    private func timeText() -> String { time.formatted(.dateTime.hour(.twoDigits(amPM: .omitted)).minute(.twoDigits).locale(Locale(identifier: "it_IT"))) }

    // MARK: data
    private func load() async {
        do {
            entries = try await NativePrivateLog.read(store).entries
            doc = try await NativeEventTypes.read(store).doc
            if manageTypes { managing = true }
            else if let addType { startAdd(addType) }
            else if let editID, let entry = entries.first(where: { $0.text("id") == editID }) { unlock { startEdit(entry) } }
        } catch { message = NativePrivateLog.loadProblem(error) }
    }
    private func unlock(_ then: (() -> Void)?) {
        NativePersonalLock.unlock(isDemo: store.isDemo) { ok in unlocked = ok; if ok { then?() } }
    }
    private func run(_ ops: [Record]) async -> Bool {
        busy = true; defer { busy = false }
        do { entries = try await NativePrivateLog.apply(store, ops, current: entries).entries; message = nil; return true }
        catch { message = NativeFailure.message(error, writing: true); return false }
    }
    private func saveForm() async {
        let t = currentType
        let asks = NativeEventTypes.peopleMode(t, entries: entries) != "none"
        let people = !asks ? [] : NativeEventTypes.knownPeople(entries: entries, doc: doc).filter { chosenPeople.contains($0) } + chosenPeople.filter { name in !NativeEventTypes.knownPeople(entries: entries, doc: doc).contains(name) }.sorted()
        let kept = values.filter { key, _ in t.fields.contains { $0.id == key } }
        let text = note.trimmingCharacters(in: .whitespaces)
        var entry: Record = ["day": .string(day), "type": .string(t.id), "people": .array(people.map(JSONValue.string)), "person": people.first.map(JSONValue.string) ?? .null,
                             "values": .object(kept), "note": text.isEmpty ? .null : .string(text), "time": hasTime ? .string(timeText()) : .null]
        let op: Record
        if let editing { op = ["op": .string("update"), "id": .string(editing), "patch": .object(entry)] }
        else {
            entry["id"] = .string(UUID().uuidString)
            for key in ["person", "note", "time"] where entry[key] == .null { entry[key] = nil }
            if kept.isEmpty { entry["values"] = nil }
            op = ["op": .string("add"), "entry": .object(entry)]
        }
        guard await run([op]) else { return }
        let known = Set(doc.people.map(\.name)), fresh = people.filter { !known.contains($0) }
        if !fresh.isEmpty {
            var next = doc; next.people += fresh.map { NativeEventPerson(name: $0, archived: false, original: $0) }
            if let r = try? await NativeEventTypes.applyTypes(store, [["op": .string("addPeople"), "names": .array(fresh.map(JSONValue.string))]], current: next) { doc = r.doc }
        }
        form = false; editing = nil
    }
    private func quickAdd(_ type: String) async {
        _ = await run([["op": .string("add"), "entry": .object(["id": .string(UUID().uuidString), "day": .string(day), "type": .string(type)])]])
    }
    private func remove(_ entry: Record) async {
        guard await run([["op": .string("remove"), "id": .string(entry.text("id"))]]) else { return }
        undo.insert(entry, at: 0)
        Task { try? await Task.sleep(nanoseconds: 6_000_000_000); undo.removeAll { $0.text("id") == entry.text("id") } }
    }
    private func restore(_ entry: Record) async {
        undo.removeAll { $0.text("id") == entry.text("id") }
        _ = await run([["op": .string("add"), "entry": .object(entry)]])
    }
}

/// Types and people (one place; Admin on the site uses the same list). Saved by operations, never the whole document.
struct NativeEventTypesScreen: View {
    @EnvironmentObject private var store: NativeStore
    @Environment(\.dismiss) private var dismiss
    let onSaved: (NativeEventTypesDoc, Double, [Record]?, Double) -> Void
    @State private var draft: NativeEventTypesDoc?
    @State private var base = NativeEventTypesDoc([:])
    @State private var message: String?
    @State private var busy = false
    @State private var openType: String?
    @State private var renaming: Int?
    @State private var counts: [String: Int] = [:]

    var body: some View {
        List {
            if let draft {
                typesSection(draft)
                peopleSection
            } else { ProgressView() }
            if let message { Section { NativeInlineMessage(text: message) } }
        }
        .modifier(NativeListAppearance())
        .navigationTitle("Tipi di evento").navigationBarTitleDisplayMode(.inline)
        .toolbar { ToolbarItem(placement: .confirmationAction) { Button { Task { await save() } } label: { NativeSaveLabel(saving: busy) }.disabled(busy || draft == nil).accessibilityIdentifier("event-types-save") } }
        .navigationDestination(item: $openType) { id in
            if let index = draft?.types.firstIndex(where: { $0.id == id }) {
                NativeEventTypeEditor(type: Binding(get: { draft?.types[index] ?? .incontro }, set: { draft?.types[index] = $0 }))
            }
        }
        .task {
            guard draft == nil else { return }
            do { let r = try await NativeEventTypes.read(store); draft = r.doc; base = r.doc }
            catch { message = NativeFailure.message(error) }
            if let entries = try? await NativePrivateLog.read(store).entries, var d = draft {
                for e in entries { for name in NativeEventTypes.people(e) { counts[name, default: 0] += 1 } }
                // PERSONAL-DYNAMIC-105: types that never chose «Persone» show what the app already does with them.
                for i in d.types.indices where d.types[i].people.isEmpty { d.types[i].people = NativeEventTypes.peopleMode(d.types[i], entries: entries) }
                for i in base.types.indices where base.types[i].people.isEmpty { base.types[i].people = NativeEventTypes.peopleMode(base.types[i], entries: entries) }
                for name in NativeEventTypes.knownPeople(entries: entries, doc: d) where !d.people.contains(where: { $0.name == name }) {
                    d.people.append(NativeEventPerson(name: name, original: name))
                }
                draft = d
            }
        }
    }
    private func typesSection(_ d: NativeEventTypesDoc) -> some View {
        Section("Tipi") {
            ForEach(d.types.filter { !$0.archived }) { t in
                Button { openType = t.id } label: {
                    HStack(spacing: NativeDesign.Space.small) {
                        NativeEventTypeIcon(icon: t.icon, color: t.color)
                        VStack(alignment: .leading, spacing: NativeDesign.Space.xxs) {
                            Text(t.name.isEmpty ? "Nuovo tipo" : t.name).font(.headline).foregroundStyle(Color.primary)
                            Text([t.brush ? "Pennello" : "", NativeLifeStats.count(t.fields.count, "campo", "campi")].filter { !$0.isEmpty }.joined(separator: " · "))
                                .font(.footnote).foregroundStyle(NativeDesign.secondary)
                        }
                        Spacer(minLength: NativeDesign.Space.small)
                        Image(systemName: "chevron.right").font(.footnote).foregroundStyle(.tertiary)
                    }.contentShape(Rectangle())
                }.buttonStyle(NativePressStyle()).accessibilityIdentifier("event-type-row-" + t.id)
                .swipeActions { Button("Togli", role: .destructive) { draft?.types.removeAll { $0.id == t.id } }.tint(NativeDesign.swipeDelete) }
            }
            Button {
                let t = NativeEventType(isPrivate: true); draft?.types.append(t); openType = t.id
            } label: { Label("Nuovo tipo", systemImage: "plus") }.accessibilityIdentifier("event-type-add")
            Text("Un tipo con eventi, se lo togli, sparisce dai menu: gli eventi restano.").font(.footnote).foregroundStyle(NativeDesign.secondary)
        }
    }
    private var peopleSection: some View {
        Section {
            ForEach(Array((draft?.people ?? []).enumerated()), id: \.offset) { index, person in
                HStack(spacing: NativeDesign.Space.small) {
                    if renaming == index {
                        TextField("Nome", text: Binding(get: { draft?.people[index].name ?? "" }, set: { draft?.people[index].name = $0 }))
                            .textInputAutocapitalization(.words).submitLabel(.done).onSubmit { renaming = nil }
                            .accessibilityIdentifier("person-name-" + String(index))
                    } else {
                        VStack(alignment: .leading, spacing: NativeDesign.Space.xxs) {
                            Text(person.name.isEmpty ? "Nuova persona" : person.name).font(.headline).foregroundStyle(person.archived ? NativeDesign.secondary : Color.primary)
                            let detail = [person.archived ? "Archiviata" : "", counts[person.original].flatMap { $0 > 0 ? NativeLifeStats.count($0, "evento", "eventi") : nil } ?? ""].filter { !$0.isEmpty }.joined(separator: " · ")
                            if !detail.isEmpty { Text(detail).font(.footnote).foregroundStyle(NativeDesign.secondary) }
                        }
                    }
                    Spacer(minLength: NativeDesign.Space.small)
                    NativeIconButton(symbol: renaming == index ? "checkmark" : "pencil", label: renaming == index ? "Fine" : "Rinomina") { renaming = renaming == index ? nil : index }
                        .accessibilityIdentifier("person-rename-" + String(index))
                    NativeIconButton(symbol: person.archived ? "arrow.uturn.backward" : "archivebox", label: person.archived ? "Ripristina" : "Archivia") { draft?.people[index].archived.toggle() }
                        .accessibilityIdentifier("person-archive-" + String(index))
                }
            }
            Button {
                draft?.people.append(NativeEventPerson(name: "", original: "")); renaming = (draft?.people.count ?? 1) - 1
            } label: { Label("Nuova persona", systemImage: "plus") }.accessibilityIdentifier("person-add")
        } header: { Text("Persone") } footer: {
            Text("Matita: rinomina la persona in tutti i suoi eventi. Archivia: sparisce dai menu, gli eventi restano. I riepiloghi sono in Statistiche.")
        }
    }
    private func save() async {
        guard let d = draft else { return }
        if d.types.contains(where: { $0.name.trimmingCharacters(in: .whitespaces).isEmpty }) || d.types.flatMap(\.fields).contains(where: { $0.name.trimmingCharacters(in: .whitespaces).isEmpty }) {
            message = "Ogni tipo e ogni campo ha bisogno di un nome."; return
        }
        busy = true; defer { busy = false }
        var ops: [Record] = []
        for t in d.types where !t.archived {
            if base.types.first(where: { $0.id == t.id }) != t { var u = t; u.isPrivate = true; ops.append(["op": .string("upsertType"), "type": .object(u.record)]) }
        }
        for t in base.types where !t.archived && !d.types.contains(where: { $0.id == t.id }) { ops.append(["op": .string("removeType"), "id": .string(t.id)]) }
        let renames = d.people.filter { !$0.original.isEmpty && $0.original != $0.name.trimmingCharacters(in: .whitespaces) }
        for p in renames { ops.append(["op": .string("renamePerson"), "from": .string(p.original), "to": .string(p.name.trimmingCharacters(in: .whitespaces))]) }
        for p in d.people where !p.original.isEmpty && p.name.trimmingCharacters(in: .whitespaces) == p.original && p.archived != (base.people.first { $0.name == p.original }?.archived ?? false) {
            ops.append(["op": .string("archivePerson"), "name": .string(p.original), "archived": .bool(p.archived)])
        }
        let added = d.people.filter { $0.original.isEmpty && !$0.name.trimmingCharacters(in: .whitespaces).isEmpty }.map { JSONValue.string($0.name.trimmingCharacters(in: .whitespaces)) }
        if !added.isEmpty { ops.append(["op": .string("addPeople"), "names": .array(added)]) }
        guard !ops.isEmpty else { dismiss(); return }
        do {
            let r = try await NativeEventTypes.applyTypes(store, ops, current: d)
            var entries: [Record]?
            if !renames.isEmpty { entries = try? await NativePrivateLog.read(store).entries }
            onSaved(r.doc, r.modified, entries, 0)
            dismiss()
        } catch { message = NativeFailure.message(error, writing: true) }
    }
}

/// PERSONAL-DYNAMIC-105 (Nas 13/12): the popup of the Personali brush. It shows only what the chosen type asks for on the
/// server: people (when «Persone» is not «No», mandatory when «Obbligatorie») and the type's own fields. «Fatto» keeps
/// the answers for every day tapped afterwards; a type with nothing to ask never opens it.
struct NativeBrushPresetSheet: View {
    @Environment(\.dismiss) private var dismiss
    let type: NativeEventType
    let peopleMode: String
    let known: [String]
    @State var people: [String]
    @State var values: [String: JSONValue]
    let onDone: ([String], [String: JSONValue]) -> Void
    @State private var newPerson = ""

    init(type: NativeEventType, peopleMode: String, known: [String], people: [String], values: [String: JSONValue],
         onDone: @escaping ([String], [String: JSONValue]) -> Void) {
        self.type = type; self.peopleMode = peopleMode; self.known = known; self.onDone = onDone
        _people = State(initialValue: people); _values = State(initialValue: values)
    }
    private var missingPeople: Bool { peopleMode == "required" && people.isEmpty }

    var body: some View {
        NavigationStack {
            List {
                if peopleMode != "none" {
                    Section(peopleMode == "required" ? "Con chi" : "Con chi (facoltativo)") {
                        let all = known + people.filter { !known.contains($0) }
                        if !all.isEmpty {
                            NativeEventChips(items: all.map { NativeEventChip(id: $0, title: $0) }, isOn: { people.contains($0) },
                                             toggle: { name in if let i = people.firstIndex(of: name) { people.remove(at: i) } else { people.append(name) } },
                                             identifier: "brush-person-")
                        }
                        HStack {
                            TextField("Nuova persona", text: $newPerson).textInputAutocapitalization(.words).submitLabel(.done)
                                .onSubmit(addPerson).accessibilityIdentifier("brush-person-new")
                            Button("Aggiungi", action: addPerson).disabled(newPerson.trimmingCharacters(in: .whitespaces).isEmpty)
                        }
                    }
                }
                if !type.fields.isEmpty {
                    Section("Dettagli") {
                        ForEach(type.fields) { field in
                            NativeEventFieldInput(field: field, value: Binding(get: { values[field.id] }, set: { values[field.id] = $0 }))
                        }
                    }
                }
            }
            .modifier(NativeListAppearance())
            .navigationTitle(type.name).navigationBarTitleDisplayMode(.inline)
            .toolbar {
                ToolbarItem(placement: .cancellationAction) { NativeSheetCancel { dismiss() } }
                ToolbarItem(placement: .confirmationAction) {
                    Button("Fatto") { onDone(people, values); dismiss() }.disabled(missingPeople).accessibilityIdentifier("brush-preset-done")
                }
            }
        }
        .accessibilityIdentifier("brush-preset-sheet")
    }
    private func addPerson() {
        let name = newPerson.trimmingCharacters(in: .whitespaces)
        if !name.isEmpty, !people.contains(name) { people.append(name) }
        newPerson = ""
    }
}
