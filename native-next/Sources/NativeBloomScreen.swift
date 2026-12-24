import SwiftUI
import UniformTypeIdentifiers
import QuickLook
import PhotosUI

private struct NativeBloomDocument: FileDocument {
    static var readableContentTypes: [UTType] { [.json] }
    var data: Data
    init(data: Data) { self.data = data }
    init(configuration: ReadConfiguration) throws { data = configuration.file.regularFileContents ?? Data() }
    func fileWrapper(configuration: WriteConfiguration) throws -> FileWrapper { FileWrapper(regularFileWithContents: data) }
}

struct NativeBloomScreen: View {
    @EnvironmentObject private var router: NativeRouter
    @Environment(\.dynamicTypeSize) private var typeSize
    @StateObject private var store = NativeBloomVisualFixture.store()
    @StateObject private var captureInbox = NativeBloomCaptureInbox.shared
    @State private var showingCaptures = false
    @State private var captureRecord: Record = [:]
    @State private var section = "Libreria"
    @State private var search = ""
    @State private var importing = false
    @State private var exporting = false
    @State private var exportData = Data()
    @State private var pickerHandoff = NativeBloomPickerHandoff()
    @State private var preparingImport = false
    @State private var pendingData: Data?
    @State private var pendingSummary = ""
    @State private var importConflicts: [NativeBloomConflict] = []
    @State private var resolutions: [String: NativeBloomConflictChoice] = [:]
    @State private var notice: String?
    @State private var showingReport = false
    @State private var showTrash = false
    @State private var category = ""
    @State private var composing = false
    @State private var hasOpenedRediscovery = false
    @State private var exportingPlaces = false
    @State private var placesData = Data()
    @ObservedObject private var sync = NativeOnlineSync.shared
    @State private var resolvingSyncConflict = false
    @AppStorage("lifeos.bloom.rediscovery.round") private var rediscoveryRound = 0
    @AppStorage("lifeos.bloom.filter.category") private var savedCategory = ""
    @ObservedObject private var searchIndex = NativeBloomSearchIndex.shared
    private var notes: [Record] {
        store.archive.items.filter { item in
            item.flag("archived") == showTrash && (category.isEmpty || NativeBloomRow.categories(of: item).contains(category)) && (search.isEmpty || NativeBloomSearch.matches(item, indexed: searchIndex.text(for: item), query: search))
        }.sorted {
            if !category.isEmpty {
                let left = $0["pinnedCategoryIDs"]?.array.map(\.string).contains(category) ?? false
                let right = $1["pinnedCategoryIDs"]?.array.map(\.string).contains(category) ?? false
                if left != right { return left }
            }
            return $0.amount("capturedAt") > $1.amount("capturedAt")
        }
    }
    var body: some View {
        VStack(spacing: NativeDesign.Space.small) {
            // Filter and sort the archive once per render; the panes below share it.
            let current = notes
            // BLOOM-UX-98 (approved mockup): «Importa backup Bloom» lives in the «…» menu, not above the Libreria.
            if preparingImport { ProgressView("Preparazione backup…") }
            if let notice, section == "Libreria" { Text(notice).font(.footnote).foregroundStyle(.secondary) }
            if let error = store.error { Text(error).foregroundStyle(.red) }
            if let line = syncLine {
                HStack {
                    Text(line).font(.footnote).foregroundStyle(.secondary).accessibilityIdentifier("bloom-sync-line")
                    if !sync.bloomConflictIDs.isEmpty || !sync.bloomCollectionConflictIDs.isEmpty { Button("Risolvi") { resolvingSyncConflict = true }.font(.footnote) }
                }
            }
            ZStack {
                NativeBloomLibraryContent(store: store, notes: current, category: $category, showTrash: showTrash, rediscovery: false, newRound: { rediscoveryRound += 1 }, goToLibrary: { section = "Libreria" }, onAdd: { captureRecord = [:]; composing = true })
                    .opacity(section == "Libreria" ? 1 : 0).allowsHitTesting(section == "Libreria").accessibilityHidden(section != "Libreria")
                if hasOpenedRediscovery {
                    NativeBloomLibraryContent(store: store, notes: ordered(current), category: $category, showTrash: false, rediscovery: true, newRound: { rediscoveryRound += 1 }, goToLibrary: { section = "Libreria" })
                        .opacity(section == "Riscopri" ? 1 : 0).allowsHitTesting(section == "Riscopri").accessibilityHidden(section != "Riscopri")
                }
            }
        }.navigationTitle("Bloom")
            .navigationBarTitleDisplayMode(.inline)
            .modifier(NativeUITestValue(value: pickerHandoff.diagnostic + ";preparing=\(preparingImport);preview=\(pendingData != nil)", identifier: "bloom-import-state"))
            .searchable(text: $search, prompt: "Cerca nella Libreria")
            .task { prepareImportFixture() }
            .task { await sync.refreshBloom() } // every time Bloom opens, the server copy is read now
            .confirmationDialog("Quale versione mantenere?", isPresented: $resolvingSyncConflict, titleVisibility: .visible) {
                Button("Mantieni la modifica locale", role: .destructive) {
                    if let id=sync.bloomConflictIDs.first {sync.resolveBloomConflict(id:id,keepLocal:true)}
                    else if let id=sync.bloomCollectionConflictIDs.first {sync.resolveBloomCollectionConflict(id:id,keepLocal:true)}
                }
                Button("Usa la versione del sito", role: .destructive) {
                    if let id=sync.bloomConflictIDs.first {sync.resolveBloomConflict(id:id,keepLocal:false)}
                    else if let id=sync.bloomCollectionConflictIDs.first {sync.resolveBloomCollectionConflict(id:id,keepLocal:false)}
                }
                Button("Annulla", role: .cancel) {}
            } message: { Text("La bozza locale non viene eliminata finche non scegli. Una nota o categoria eliminata dal sito viene salvata come copia nuova se mantieni la bozza.") }
            .refreshable { await sync.refreshBloom() }
            .task { await NativeBloomShareImport.run() } // BLOOM-SHARE-98: items saved from the share sheet
            .onAppear { category = store.archive.collections.contains(where: { $0.text("id") == savedCategory }) ? savedCategory : "" }
            .onChange(of: store.archive.collections.map { $0.text("id") }) { _, ids in if !category.isEmpty && !ids.contains(category) { category = "" } }
            .onChange(of: router.bloomCaptureURL, initial: true) { _, raw in
                guard let raw else { return }
                router.bloomCaptureURL = nil
                // One tap from a link: saved at once, no form to fill in.
                let record: Record = ["id": .string(UUID().uuidString), "kind": .string("link"), "urlString": .string(raw), "title": .string(URL(string: raw)?.host ?? raw), "archived": .bool(false), "capturedAt": .number(Date().timeIntervalSinceReferenceDate), "noteVersion": .int(1), "lifeosAutoTitle": .bool(true)]
                do { try store.save(record); notice = "Salvato in Bloom."; section = "Libreria"; showTrash = false; search = "" }
                catch { store.error = NativeFailure.message(error) }
            }
            .onChange(of: category) { _, value in savedCategory = value }
            .task(id: store.archive.items.count) { await completeCapturedTitles() }
            .task(id: store.archive.items.count) { await searchIndex.refresh(store: store) } // BLOOM-SEARCH-109
            .onChange(of: section) { _, value in
                if value == "Riscopri" { showTrash = false; hasOpenedRediscovery = true }
            }
            .toolbar { bloomToolbar }
            .sheet(isPresented: $showingCaptures) { capturesSheet.loSheet() }
            .sheet(isPresented: $showingReport) { reportSheet.loSheet() }
            .sheet(isPresented: $composing) { NavigationStack { NativeBloomComposer(store: store, initial: captureRecord) }.loSheet() }
            .sheet(isPresented: $importing, onDismiss: {
                pickerHandoff.didDismiss(); prepareSelectedBackup()
            }) {
                NativeBloomBackupPicker(completion: { result in
                    switch result {
                    case .success(let data): pickerHandoff.picked(data)
                    case .failure(let error): store.error = NativeFailure.message(error)
                    }
                    importing = false
                    prepareSelectedBackup()
                }, onCancel: { pickerHandoff.cancel(); importing = false })
            }
            .sheet(isPresented: Binding(get: { pendingData != nil }, set: { if !$0 { pendingData = nil } })) { importSheet.loSheet() }
            .fileExporter(isPresented: $exportingPlaces, document: NativeBloomKMLDocument(data: placesData), contentType: NativeBloomKMLDocument.kmlType, defaultFilename: "Luoghi-Bloom") { result in if case .failure(let error) = result { store.error = NativeFailure.message(error) } }
            .fileExporter(isPresented: $exporting, document: NativeBloomDocument(data: exportData), contentType: .json, defaultFilename: "LifeOS-Bloom-backup") { result in if case .failure(let error) = result { store.error = NativeFailure.message(error) } }
    }
    /// Libreria / Mappa in the navigation bar, like a native segmented control.
    private var sectionSwitch: some View {
        Text("Libreria").font(.headline).frame(minHeight: 44).accessibilityAddTraits(.isButton).accessibilityIdentifier("bloom-section-library") // ICONS-100: Mappa removed from the app (plan 1/12)
    }
    @ToolbarContentBuilder private var bloomToolbar: some ToolbarContent {
        ToolbarItem(placement: .principal) { sectionSwitch }
        if #available(iOS 26.0, *) {
            ToolbarItem(placement: .topBarLeading) { archiveMenu }.sharedBackgroundVisibility(.hidden)
        } else {
            ToolbarItem(placement: .topBarLeading) { archiveMenu }
        }
    }
    private var newNoteButton: some View {
        NativeToolbarButton(symbol: "plus", label: "Nuova nota") { captureRecord = [:]; composing = true }
    }
    private var archiveMenu: some View {
        Menu {
            Button(showTrash ? "Mostra Libreria" : "Cestino") { showTrash.toggle() }
            Button("Importa backup Bloom", action: startImport).accessibilityIdentifier("bloom-import-menu-item")
            Button("Catture da completare (\(captureInbox.requests.count))") { showingCaptures = true }
            Button("Ultimo rapporto importazione") { showingReport = true }.disabled(store.archive.lifeosImportReports?.isEmpty != false)
            Button("Esporta luoghi per Google Maps") { exportPlaces() }.accessibilityIdentifier("bloom-export-places")
            Button("Esporta backup") { do { exportData = try store.export(); exporting = true } catch { store.error = NativeFailure.message(error) } }
        } label: { NativeToolbarIcon(symbol: "ellipsis") }
            .buttonStyle(NativePressStyle()).accessibilityLabel("Archivio").accessibilityIdentifier("bloom-archive-menu")
    }
    /// Places leave the app as a KML file for Google Maps («I miei luoghi» or «Liste»).
    private func exportPlaces() {
        let data = NativeBloomPlacesExport.kml(from: store.archive.items.filter { !$0.flag("archived") })
        guard let data else { notice = "Nessun luogo salvato da esportare."; return }
        placesData = data; exportingPlaces = true
    }
    /// One short line: what is waiting to reach the server, or why it did not.
    private var syncLine: String? {
        let archive = store.archive
        let waiting = (archive.lifeosPendingItems ?? []).count + (archive.lifeosDeletedItems ?? []).count + (archive.lifeosPendingCollections ?? []).count + (archive.lifeosDeletedCollections ?? []).count
        if let problem = sync.bloomProblem { return problem }
        if waiting > 0 { return waiting == 1 ? "1 modifica in attesa di invio" : "\(waiting) modifiche in attesa di invio" }
        return nil
    }
    private func prepareImportFixture() {
        #if DEBUG
        guard ProcessInfo.processInfo.arguments.contains("--bloom-import-fixture") else { return }
        do {
            let directory = FileManager.default.urls(for: .documentDirectory, in: .userDomainMask)[0]
            try FileManager.default.createDirectory(at: directory, withIntermediateDirectories: true)
            let note: Record = ["id": .string("8A20F968-EF06-430B-86D4-41BB50A0D278"),
                "kind": .string("text"), "urlString": .string(""), "text": .string("Bloom import UI fixture"),
                "title": .string("Bloom import UI fixture"), "capturedAt": .number(100),
                "archived": .bool(false), "noteVersion": .int(1),
                "noteFiles": .array([.object(["id": .string("8E87EC90-775A-438D-AD69-F8978087F1CD"),
                    "name": .string("synthetic.bin"), "type": .string("public.data"),
                    "data": .string(Data(repeating: 42, count: 6 * 1024 * 1024).base64EncodedString())])])]
            try JSONEncoder().encode(NativeBloomArchive(items: [note])).write(to: directory.appendingPathComponent("Bloom-UI-Fixture.json"), options: .atomic)
            try Data("invalid JSON".utf8).write(to: directory.appendingPathComponent("Bloom-Invalid-Fixture.json"), options: .atomic)
        } catch { store.error = NativeFailure.message(error) }
        #endif
    }
    private func startImport() {
        guard !preparingImport else { return }
        pickerHandoff.begin(); store.error = nil; importing = true
    }
    private func prepareSelectedBackup() {
        guard let data = pickerHandoff.takeReadyData() else { return }
        preparingImport = true
        // File picker has completed its dismissal before presenting the preview.
        Task { @MainActor in
            await Task.yield()
            defer { preparingImport = false }
            do {
                let preview = try await Task.detached(priority: .userInitiated) { try NativeBloomStore.validatedBackup(data) }.value
                let files = preview.items.flatMap { item -> [Record] in
                    (item["data"] != nil && item["data"] != .null ? [item] : []) + item.records("noteFiles")
                }
                let bytes = files.reduce(0) { $0 + (Data(base64Encoded: $1.text("data"))?.count ?? 0) }
                let trashed = preview.items.filter { $0.flag("archived") }.count
                pendingSummary = "\(preview.items.count) note, \(preview.collections.count) categorie, \(files.count) allegati (\(bytes) byte), \(trashed) note nel Cestino. Il Cestino viene conservato."
                importConflicts = try store.conflicts(data, validatedIncoming: preview); resolutions = [:]
                pendingData = data
            } catch { store.error = NativeFailure.message(error) }
        }
    }
    private var capturesSheet: some View {
                NavigationStack {
                    List {
                        if let error = captureInbox.error { Text(error).foregroundStyle(.red) }
                        ForEach(captureInbox.requests) { request in
                            VStack(alignment: .leading) {
                                Text(request.row.text("urlString"))
                                Button("Riprova") { do { try captureInbox.retry(request, in: store) } catch { store.error = NativeFailure.message(error) } }
                            }
                        }
                        if let error = store.error { Text(error).foregroundStyle(.red) }
                    }.navigationTitle("Catture in sospeso").toolbar { Button("Fine") { showingCaptures = false } }
                }
    }

    private var reportSheet: some View {
                NavigationStack {
                    LOForm {
                        if let report = store.archive.lifeosImportReports?.last {
                            LabeledContent("Data", value: report.date.formatted())
                            LabeledContent("Aggiunte", value: String(report.added))
                            LabeledContent("Già presenti o mantenute", value: String(report.skipped))
                            LabeledContent("Conflitti risolti", value: String(report.resolvedConflicts))
                            LabeledContent("Allegati", value: String(report.fileCount ?? 0))
                            LabeledContent("Byte", value: String(report.byteCount ?? 0))
                            Text(report.sourceSHA256 ?? "").font(.footnote).textSelection(.enabled)
                            ForEach((report.categoryMappings ?? [:]).keys.sorted(), id: \.self) { source in
                                Text(source + " → " + (report.categoryMappings?[source] ?? "")).font(.footnote)
                            }
                        }
                    }.navigationTitle("Rapporto importazione").toolbar { Button("Fine") { showingReport = false } }
                }
    }

    private var importSheet: some View {
                NavigationStack {
                    LOForm {
                        Section { Text(pendingSummary) }.listRowBackground(NativeDesign.surface)
                        ForEach(importConflicts) { conflict in
                            Section(conflict.title) {
                                NavigationLink { NativeBloomConflictComparison(conflict: conflict) } label: {
                                    Label("Confronta versioni", systemImage: "doc.on.doc")
                                }
                                Picker("Conflitto", selection: Binding(get: { resolutions[conflict.id]?.rawValue ?? "" }, set: { resolutions[conflict.id] = NativeBloomConflictChoice(rawValue: $0) })) {
                                    Text("Scegli una soluzione").tag("")
                                    Text("Mantieni LifeOS").tag("keep")
                                    Text("Sostituisci dal backup").tag("replace")
                                    Text("Conserva una copia").tag("copy")
                                }
                            }.listRowBackground(NativeDesign.surface)
                        }
                        Button("Importa") {
                            guard let data = pendingData else { return }
                            do { notice = try store.importBackup(data, resolutions: resolutions); category = ""; search = ""; showTrash = false; section = "Libreria"; pendingData = nil }
                            catch { store.error = NativeFailure.message(error) }
                        }.disabled(importConflicts.contains { resolutions[$0.id] == nil })
                        if let error = store.error { Text(error).foregroundStyle(.red) }
                    }.navigationTitle("Importa backup")
                        .toolbar { ToolbarItem(placement: .cancellationAction) { Button("Annulla") { pendingData = nil } } }
                }
    }
    /// Captured links start with their host as a title. Replace it once with the
    /// page's own title; a note whose title was changed is never touched.
    private func completeCapturedTitles() async {
        let pending = store.archive.items.filter { $0.flag("lifeosAutoTitle") && !$0.flag("archived") }.prefix(5)
        for item in pending {
            guard let url = NativeBloomRow(item).previewURL, let host = url.host, item.text("title") == host else { continue }
            guard let snapshot = await NativeBloomLinkPreviews.shared.load(url), !snapshot.title.isEmpty else { continue }
            guard var current = store.archive.items.first(where: { $0.text("id") == item.text("id") }), current.text("title") == host else { continue }
            current["title"] = .string(String(snapshot.title.prefix(200)))
            current["lifeosAutoTitle"] = nil
            try? store.save(current)
        }
    }
    private func ordered(_ notes: [Record]) -> [Record] {
        let candidates = notes.compactMap { item -> NativeBloomRediscoveryCandidate? in
            guard let id = UUID(uuidString: item.text("id")) else { return nil }
            return .init(id: id, kind: item.text("kind"), collectionID: UUID(uuidString: item.text("collectionID")), host: URL(string: item.text("urlString"))?.host, isArchived: item.flag("archived"))
        }
        let day = CivilDate.calendar.ordinality(of: .day, in: .era, for: Date()) ?? 0
        let ids = NativeBloomRediscoveryPlanner.select(candidates, day: day, round: rediscoveryRound)
        let byID = Dictionary(uniqueKeysWithValues: notes.map { ($0.text("id").lowercased(), $0) })
        return ids.compactMap { byID[$0.uuidString.lowercased()] }
    }

}

struct NativeBloomDetail: View {
    @Environment(\.dismiss) private var dismiss
    @ObservedObject var store: NativeBloomStore
    let id: String
    @State private var editing = false
    @State private var confirmingDeletion = false
    @State private var file: URL?
    private var item: Record { store.archive.items.first { $0.text("id") == id } ?? [:] }
    var body: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: NativeDesign.Space.large) {
                if NativeBloomRow(item).isQuote { quoteBody }
                else {
                    Text(item.text("title")).font(.title)
                    NativeBloomMediaPager(store: store, item: item, openFile: openRecord)
                }
            }.padding()
        }.navigationTitle("Nota").navigationBarTitleDisplayMode(.inline)
            .toolbar {
                Button("Modifica") { editing = true }
                if item.flag("archived") { Button("Elimina definitivamente", systemImage: "trash.slash", role: .destructive) { confirmingDeletion = true } }
                Button(item.flag("archived") ? "Ripristina" : "Sposta nel Cestino", systemImage: item.flag("archived") ? "arrow.uturn.backward" : "trash") {
                    do { try store.trash(item, restore: item.flag("archived")); dismiss() } catch { store.error = NativeFailure.message(error) }
                }
            }
            .sheet(isPresented: $editing) { NavigationStack { NativeBloomComposer(store: store, initial: item) }.loSheet() }
            .quickLookPreview($file)
            .confirmationDialog("Eliminare definitivamente la nota dalla Libreria? Restano eventuali copie nei backup.", isPresented: $confirmingDeletion) {
                Button("Elimina definitivamente", role: .destructive) { do { try store.deleteArchivedNote(id); dismiss() } catch { store.error = NativeFailure.message(error) } }
            }
    }
    /// A title-only note: the quotation in one large card, when and where it was saved, and the two actions that matter (Modifica is already in the bar).
    private var quoteBody: some View {
        let title = item.text("title")
        let names = store.archive.collections.filter { NativeBloomRow.categories(of: item).contains($0.text("id")) }.map { $0.text("name") }
        let saved = Date(timeIntervalSinceReferenceDate: item.amount("capturedAt"))
        return VStack(alignment: .leading, spacing: NativeDesign.Space.large) {
            NativeBloomQuoteText(text: title, font: .title2)
                .padding(NativeDesign.Space.large)
                .loCardSurface()
            Text((["Salvata il " + saved.formatted(.dateTime.day().month(.wide).year().locale(Locale(identifier: "it_IT")))] + names).joined(separator: " · "))
                .font(.footnote).foregroundStyle(NativeDesign.secondary)
            HStack(spacing: NativeDesign.Space.small) {
                Button { UIPasteboard.general.string = title } label: { LOActionLabel(title: "Copia", systemImage: "doc.on.doc") }
                    .buttonStyle(LOGlassButtonStyle())
                ShareLink(item: title) { LOActionLabel(title: "Condividi", systemImage: "square.and.arrow.up") }
                    .buttonStyle(LOGlassButtonStyle())
            }
        }
    }
    private func openRecord(_ source: Record) {
        do {
            let hydrated = try store.hydrated(source)
            guard let bytes = Data(base64Encoded: hydrated.text("data")) else { throw Message(text: "Allegato non disponibile.") }
            let directory = FileManager.default.temporaryDirectory.appendingPathComponent(UUID().uuidString)
            try FileManager.default.createDirectory(at: directory, withIntermediateDirectories: true)
            let name = URL(fileURLWithPath: source.text("fileName", fallback: source.text("name", fallback: "allegato"))).lastPathComponent
            let path = directory.appendingPathComponent(name); try bytes.write(to: path); file = path
        } catch { store.error = NativeFailure.message(error) }
    }

}

private struct NativeBloomComposer: View {
    @ObservedObject var store: NativeBloomStore
    var initial: Record = [:]
    @Environment(\.dismiss) private var dismiss
    @State private var title = ""
    @State private var text = ""
    @State private var link = ""
    @State private var otherLinks: [JSONValue] = []
    @State private var readFailed = false
    @State private var didLoad = false
    @State private var tags = Set<String>()
    @State private var pinned = Set<String>()
    @State private var categoryName = ""
    @State private var attachments: [Record] = []
    @State private var importing = false
    @State private var photo: PhotosPickerItem?
    @State private var loadingPhoto = false
    @State private var primaryImage: Data?
    @State private var primaryFraming = NativeBloomImageFraming().record
    @State private var error: String?
    @State private var draftID = UUID().uuidString
    @State private var draftCaptured = Date().timeIntervalSinceReferenceDate
    @State private var saveTask: Task<Void, Never>?
    @State private var saveStatus = ""
    @FocusState private var linkFocused: Bool
    @State private var lastSaved = ""
    @State private var lastPersistedRecord: Record?
    // NOTE-LAG-2026-12-06: autosave. The note is saved ~600 ms after the last edit and when the sheet closes.
    private var nothingToSave: Bool { readFailed || loadingPhoto || (title.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty && text.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty && link.isEmpty && attachments.isEmpty && initial.text("lifeosFileSHA256").isEmpty) }
    private var signature: String { [title, text, link, tags.sorted().joined(separator: ","), pinned.sorted().joined(separator: ","), String(attachments.count)].joined(separator: "\u{1}") }
    private func scheduleSave() {
        guard signature != lastSaved else { return }
        saveTask?.cancel(); saveStatus = "Salvo…"
        saveTask = Task {
            try? await Task.sleep(for: .milliseconds(600))
            guard !Task.isCancelled else { return }
            _ = persist(strict: false)
        }
    }
    @discardableResult private func persist(strict: Bool) -> Bool {
        guard !nothingToSave else { return false }
        var item = initial
                    if item.isEmpty { item = ["id": .string(draftID), "kind": .string("text"), "urlString": .string(""), "capturedAt": .number(draftCaptured), "archived": .bool(false), "noteVersion": .int(1)] }
                    if !link.isEmpty {
                        guard let url = URL(string: link), ["https", "http"].contains(url.scheme?.lowercased() ?? ""), url.host != nil else { if strict { error = "Inserisci un link HTTP o HTTPS valido." }; return false }
                        if item.text("kind") == "link" { item["urlString"] = .string(link) }
                        else { item["noteLinks"] = .array([.string(link)] + otherLinks) }
                    } else if item.text("kind") != "link" { item["noteLinks"] = .array(otherLinks) }
                    if primaryImage != nil { item["imageFraming"] = .object(primaryFraming) }
                    item["tagIDs"] = .array(tags.sorted().map(JSONValue.string))
                    item["pinnedCategoryIDs"] = .array(pinned.intersection(tags).sorted().map(JSONValue.string))
                    item["collectionID"] = tags.sorted().first.map(JSONValue.string) ?? .null
                    item["noteFiles"] = .array(attachments.map(JSONValue.object))
                    item["title"] = .string(title); item[item.text("kind") == "text" ? "text" : "notes"] = .string(text); item["modifiedAt"] = .number(Date().timeIntervalSinceReferenceDate)
                    if let previous = lastPersistedRecord,
                       let current = store.archive.items.first(where: { $0.text("id") == item.text("id") }) {
                        var old = NativeOnlineSync.payload(previous), latest = NativeOnlineSync.payload(current)
                        old.removeValue(forKey:"modifiedAt");latest.removeValue(forKey:"modifiedAt")
                        if old == latest, !current.text("lifeosServerToken").isEmpty { item["lifeosServerToken"] = current["lifeosServerToken"] }
                    }
                    do { try store.save(item); lastPersistedRecord = item; lastSaved = signature; saveStatus = "Salvato"; return true } catch { store.error = NativeFailure.message(error); saveStatus = "Non salvato"; return false }
    }
    var body: some View {
        LOForm {
            // NOTE-LAG-2026-12-06: Apple Notes style. Large title, plain text below, no boxes.
            TextField("Titolo", text: $title, axis: .vertical).font(.title.weight(.semibold)).accessibilityIdentifier("bloom-note-title")
                .listRowBackground(Color.clear).listRowSeparator(.hidden)
            ZStack(alignment: .topLeading) {
                if text.isEmpty { Text("Scrivi qualcosa…").foregroundStyle(.tertiary).padding(.top, NativeDesign.Space.small).padding(.leading, NativeDesign.Space.xs).allowsHitTesting(false) }
                TextEditor(text: $text).scrollContentBackground(.hidden).accessibilityIdentifier("bloom-note-text")
            }.frame(minHeight: NativeDesign.Layout.activityDescriptionHeight * 2).listRowBackground(Color.clear).listRowSeparator(.hidden)
            TextField("Link web", text: $link).focused($linkFocused).keyboardType(.URL).textInputAutocapitalization(.never).autocorrectionDisabled()
            categorySection
            if let primaryImage { NavigationLink("Inquadratura immagine principale") { NativeBloomFramingEditor(data: primaryImage, framing: $primaryFraming) } }
            attachmentsSection
            if let error { Text(error).foregroundStyle(.red) }
        }
            .fileImporter(isPresented: $importing, allowedContentTypes: [.data], allowsMultipleSelection: true) { result in
                do {
                    let urls = try result.get()
                    guard attachments.count + urls.count <= 10 else { throw Message(text: "Massimo 10 allegati per nota.") }
                    var next = attachments
                    for url in urls {
                        let access = url.startAccessingSecurityScopedResource(); defer { if access { url.stopAccessingSecurityScopedResource() } }
                        guard (try url.resourceValues(forKeys: [.fileSizeKey]).fileSize ?? 0) <= 25 * 1024 * 1024 else { throw Message(text: "File superiore a 25 MiB.") }
                        let bytes = try Data(contentsOf: url)
                        next.append(["id": .string(UUID().uuidString), "name": .string(url.lastPathComponent), "type": .string(UTType(filenameExtension: url.pathExtension)?.identifier ?? UTType.data.identifier), "data": .string(bytes.base64EncodedString())])
                    }
                    attachments = next
                } catch { self.error = NativeFailure.message(error) }
            }
            .onChange(of: photo) { _, selected in
                guard selected != nil else { return }
                loadingPhoto = true
                Task {
                    defer { loadingPhoto = false }
                    do {
                        guard let selected, let bytes = try await selected.loadTransferable(type: Data.self) else { return }
                        guard bytes.count <= 25 * 1024 * 1024, attachments.count < 10 else { throw Message(text: "Limite allegati superato.") }
                        let type = selected.supportedContentTypes.first ?? .image
                        attachments.append(["id": .string(UUID().uuidString), "name": .string("Foto." + (type.preferredFilenameExtension ?? "jpg")), "type": .string(type.identifier), "data": .string(bytes.base64EncodedString())])
                    } catch { self.error = NativeFailure.message(error) }
                }
            }
            .onChange(of: signature) { _, _ in scheduleSave() }
            .onDisappear { saveTask?.cancel(); if signature != lastSaved { persist(strict: false) } }
            .navigationTitle(initial.isEmpty ? "Nuova nota" : "Modifica nota")
            .toolbar {
                ToolbarItem(placement: .cancellationAction) { NativeSheetCancel { dismiss() } }
                ToolbarItemGroup(placement: .keyboard) {
                    Button("Link") { linkFocused = true }
                    Button("File") { importing = true }.disabled(attachments.count >= 10 || loadingPhoto)
                    PhotosPicker("Foto", selection: $photo, matching: .images).disabled(attachments.count >= 10 || loadingPhoto)
                    Spacer()
                    Button("Fine") { UIApplication.shared.sendAction(#selector(UIResponder.resignFirstResponder), to: nil, from: nil, for: nil) }
                }
                ToolbarItem(placement: .principal) { Text(saveStatus).font(.footnote).foregroundStyle(.secondary).accessibilityIdentifier("bloom-note-status") }
                ToolbarItem(placement: .confirmationAction) { NativeSheetConfirm { saveTask?.cancel(); if persist(strict: true) { dismiss() } }.disabled(nothingToSave) }
            }.onAppear {
                guard !didLoad else { return }; didLoad = true
                title = initial.text("title"); text = initial.text("text", fallback: initial.text("notes"))
                link = initial.text("urlString", fallback: initial["noteLinks"]?.array.first?.string ?? "")
                tags = Set(initial["tagIDs"]?.array.map(\.string) ?? (initial.text("collectionID").isEmpty ? [] : [initial.text("collectionID")]))
                pinned = Set(initial["pinnedCategoryIDs"]?.array.map(\.string) ?? [])
                otherLinks = Array((initial["noteLinks"]?.array ?? []).dropFirst())
                do {
                    let hydrated = try store.hydrated(initial); attachments = hydrated.records("noteFiles")
                    if initial.text("kind") == "image" { primaryImage = Data(base64Encoded: hydrated.text("data")); primaryFraming = initial.record("imageFraming").isEmpty ? NativeBloomImageFraming().record : initial.record("imageFraming") }
                } catch { readFailed = true; self.error = NativeFailure.message(error) }
                lastSaved = signature
            }
    }
    private var categorySection: some View {
            Section("Categorie") {
                ForEach(store.archive.collections.map { NativeBloomRow($0) }) { row in
                    let id = row.value.text("id")
                    Toggle(row.value.text("name"), isOn: Binding(get: { tags.contains(id) }, set: { value in if value { tags.insert(id) } else { tags.remove(id); pinned.remove(id) } }))
                    if tags.contains(id) {
                        Toggle("Fissa in " + row.value.text("name"), isOn: Binding(get: { pinned.contains(id) }, set: { value in if value { pinned.insert(id) } else { pinned.remove(id) } }))
                    }
                }
                TextField("Nuova categoria", text: $categoryName)
                Button("Crea categoria") { do { tags.insert(try store.addCategory(categoryName)); categoryName = "" } catch { self.error = NativeFailure.message(error) } }.disabled(categoryName.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty)
            }.listRowBackground(NativeDesign.surface)
    }
    private var attachmentsSection: some View {
            Section("Allegati") {
                ForEach(Array(attachments.enumerated()), id: \.offset) { index, attachment in
                    HStack { Text(attachment.text("name")); Spacer(); Button("Rimuovi", role: .destructive) { attachments.remove(at: index) } }
                    if UTType(attachment.text("type"))?.conforms(to: .image) == true, let bytes = Data(base64Encoded: attachment.text("data")) {
                        NavigationLink("Inquadratura " + attachment.text("name")) {
                            NativeBloomFramingEditor(data: bytes, framing: Binding(get: { attachments.indices.contains(index) ? attachments[index].record("framing") : NativeBloomImageFraming().record }, set: { value in if attachments.indices.contains(index) { attachments[index]["framing"] = .object(value) } }))
                        }
                    }
                }
                if loadingPhoto { ProgressView("Caricamento foto") }
                Button("Aggiungi file") { importing = true }.disabled(attachments.count >= 10 || loadingPhoto)
                PhotosPicker("Aggiungi foto", selection: $photo, matching: .images).disabled(attachments.count >= 10 || loadingPhoto)
            }.listRowBackground(NativeDesign.surface)
    }

}

