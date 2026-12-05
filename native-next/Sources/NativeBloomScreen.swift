import SwiftUI
import MapKit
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
    @Environment(\.openURL) private var openURL
    @StateObject private var store = NativeBloomVisualFixture.store()
    @StateObject private var classifier = NativeBloomPlaceClassifier()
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
    @State private var filter = NativeBloomAutoFilter.all
    @State private var composing = false
    @AppStorage("lifeos.bloom.rediscovery.round") private var rediscoveryRound = 0
    @AppStorage("lifeos.bloom.filter.category") private var savedCategory = ""
    @State private var selectedPlaceNote: String?
    /// The place whose notes are open (from the map card's "Apri nota").
    @State private var openedPlace: String?
    /// Place waiting for the Apple Mappe / Google Maps choice.
    @State private var mapsDestination: NativeBloomDestination?
    /// Place type filter on the map (nil = every type).
    @State private var mapKind: NativeBloomPlaceKind?
    @State private var hasOpenedMap = false
    @State private var hasOpenedRediscovery = false
    @State private var mapFitRequest = 0
    /// BLOOM-MAP-PINS-98: the pin editor for a place type or for one place.
    @State private var pinEditor: PinEditorTarget?
    private struct PinEditorTarget: Identifiable { let id: String; let kind: NativeBloomPlaceKind; let placeID: String?; let name: String?; let count: Int }
    private var notes: [Record] {
        store.archive.items.filter { item in
            item.flag("archived") == showTrash && filter.matches(item) && (category.isEmpty || NativeBloomRow.categories(of: item).contains(category)) && (search.isEmpty || [item.text("title"), item.text("text"), item.text("notes"), item.text("urlString")].joined(separator: " ").localizedCaseInsensitiveContains(search))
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
            let filters = NativeBloomAutoFilter.available(in: store.archive.items.filter { $0.flag("archived") == showTrash })
            // BLOOM-UX-98 (approved mockup): «Importa backup Bloom» lives in the «…» menu, not above the Libreria.
            if preparingImport { ProgressView("Preparazione backup…") }
            if let notice, section == "Libreria" { Text(notice).font(.footnote).foregroundStyle(.secondary) }
            if let error = store.error { Text(error).foregroundStyle(.red) }
            ZStack {
                if hasOpenedMap {
                    // BLOOM-CATEGORIES-92: the map fills the screen under the bars,
                    // with its controls floating in glass.
                    ZStack(alignment: .topTrailing) {
                        NativeBloomClusteredPlacesMap(places: mapAnnotations(current), isVisible: section == "Mappa", selectedID: selectedPlaceNote, fitRequest: mapFitRequest) { selectedPlaceNote = $0 }
                            .ignoresSafeArea()
                        mapControls.padding(NativeDesign.Layout.screenInset)
                    }
                    .overlay(alignment: .topLeading) { mapFilter(current).padding(NativeDesign.Layout.screenInset) }
                    .overlay { VStack(spacing: NativeDesign.Space.none) { Spacer(minLength: 0); placeCard(current) } }
                    .overlay(alignment: .top) {
                        if let message = classifier.message {
                            Text(message).font(.footnote).padding(.horizontal, NativeDesign.Space.medium)
                                .frame(minHeight: NativeDesign.Layout.touchTarget).modifier(NativeGlass(interactive: false))
                                .padding(.top, NativeDesign.Space.small)
                        }
                    }
                        .opacity(section == "Mappa" ? 1 : 0).allowsHitTesting(section == "Mappa").accessibilityHidden(section != "Mappa")
                }
                NativeBloomLibraryContent(store: store, notes: current, category: $category, filter: $filter, filters: filters, showTrash: showTrash, rediscovery: false, newRound: { rediscoveryRound += 1 }, goToLibrary: { section = "Libreria" }, onAdd: { captureRecord = [:]; composing = true })
                    .opacity(section == "Libreria" ? 1 : 0).allowsHitTesting(section == "Libreria").accessibilityHidden(section != "Libreria")
                if hasOpenedRediscovery {
                    NativeBloomLibraryContent(store: store, notes: ordered(current), category: $category, filter: $filter, filters: filters, showTrash: false, rediscovery: true, newRound: { rediscoveryRound += 1 }, goToLibrary: { section = "Libreria" })
                        .opacity(section == "Riscopri" ? 1 : 0).allowsHitTesting(section == "Riscopri").accessibilityHidden(section != "Riscopri")
                }
            }
        }.navigationTitle("Bloom")
            .navigationBarTitleDisplayMode(.inline)
            .modifier(NativeUITestValue(value: pickerHandoff.diagnostic + ";preparing=\(preparingImport);preview=\(pendingData != nil)", identifier: "bloom-import-state"))
            .searchable(text: $search, prompt: "Cerca nella Libreria")
            .navigationDestination(isPresented: Binding(get: { openedPlace != nil }, set: { if !$0 { openedPlace = nil } })) {
                if let id = openedPlace, let group = mapGroups(notes).first(where: { $0.id == id }) {
                    List {
                        Section(group.place.name) {
                            ForEach(group.notes.map { NativeBloomRow($0) }) { row in
                                NavigationLink { NativeBloomDetail(store: store, id: row.value.text("id")) } label: { Text(row.displayTitle) }
                            }
                        }.listRowBackground(NativeDesign.surface)
                        Section { Button("Apri in Mappe") {
                            let item = MKMapItem(placemark: MKPlacemark(coordinate: CLLocationCoordinate2D(latitude: group.place.latitude, longitude: group.place.longitude)))
                            item.name = group.place.name; item.openInMaps()
                        } }.listRowBackground(NativeDesign.surface)
                    }.navigationTitle(group.place.name)
                }
            }
            .task { prepareImportFixture() }
            .task { await NativeBloomShareImport.run() } // BLOOM-SHARE-98: items saved from the share sheet
            .onAppear { category = store.archive.collections.contains(where: { $0.text("id") == savedCategory }) ? savedCategory : "" }
            .onChange(of: store.archive.collections.map { $0.text("id") }) { _, ids in if !category.isEmpty && !ids.contains(category) { category = "" } }
            .onChange(of: router.bloomCaptureURL, initial: true) { _, raw in
                guard let raw else { return }
                router.bloomCaptureURL = nil
                // One tap from a link: saved at once, no form to fill in.
                let record: Record = ["id": .string(UUID().uuidString), "kind": .string("link"), "urlString": .string(raw), "title": .string(URL(string: raw)?.host ?? raw), "archived": .bool(false), "capturedAt": .number(Date().timeIntervalSinceReferenceDate), "noteVersion": .int(1), "lifeosAutoTitle": .bool(true)]
                do { try store.save(record); notice = "Salvato in Bloom."; section = "Libreria"; filter = .all; showTrash = false; search = "" }
                catch { store.error = error.localizedDescription }
            }
            .onChange(of: category) { _, value in savedCategory = value }
            .onChange(of: NativeBloomAutoFilter.available(in: store.archive.items.filter { $0.flag("archived") == showTrash })) { _, offered in if !offered.contains(filter) { filter = .all } }
            .task(id: store.archive.items.count) { await completeCapturedTitles() }
            .onChange(of: section) { _, value in
                if value == "Riscopri" { showTrash = false; hasOpenedRediscovery = true }
                if value == "Mappa" { hasOpenedMap = true }
            }
            .toolbar { bloomToolbar }
            .sheet(isPresented: $showingCaptures) { capturesSheet.loSheet() }
            .sheet(item: $pinEditor) { target in NativeBloomPinEditor(kind: target.kind, placeID: target.placeID, placeName: target.name, placeCount: target.count) }
            .sheet(isPresented: $showingReport) { reportSheet.loSheet() }
            .sheet(isPresented: $composing) { NavigationStack { NativeBloomComposer(store: store, initial: captureRecord) }.loSheet() }
            .sheet(isPresented: $importing, onDismiss: {
                pickerHandoff.didDismiss(); prepareSelectedBackup()
            }) {
                NativeBloomBackupPicker(completion: { result in
                    switch result {
                    case .success(let data): pickerHandoff.picked(data)
                    case .failure(let error): store.error = error.localizedDescription
                    }
                    importing = false
                    prepareSelectedBackup()
                }, onCancel: { pickerHandoff.cancel(); importing = false })
            }
            .sheet(isPresented: Binding(get: { pendingData != nil }, set: { if !$0 { pendingData = nil } })) { importSheet.loSheet() }
            .fileExporter(isPresented: $exporting, document: NativeBloomDocument(data: exportData), contentType: .json, defaultFilename: "LifeOS-Bloom-backup") { result in if case .failure(let error) = result { store.error = error.localizedDescription } }
    }
    /// Libreria / Mappa in the navigation bar, like a native segmented control.
    private var sectionSwitch: some View {
        Text("Libreria").font(.headline).frame(minHeight: 44).accessibilityAddTraits(.isButton).accessibilityIdentifier("bloom-section-library") // ICONS-100: Mappa removed from the app (plan 1/12)
    }
    private var mapControls: some View {
        VStack(spacing: NativeDesign.Space.none) {
            Button { mapFitRequest += 1 } label: {
                Image(systemName: "location.viewfinder").frame(width: NativeDesign.Layout.touchTarget, height: NativeDesign.Layout.touchTarget)
            }.accessibilityLabel("Inquadra luoghi")
            Divider().frame(width: NativeDesign.Layout.touchTarget - NativeDesign.Space.medium)
            Button { Task { await classifier.classify(in: store) } } label: {
                Image(systemName: classifier.running ? "hourglass" : "sparkle.magnifyingglass").frame(width: NativeDesign.Layout.touchTarget, height: NativeDesign.Layout.touchTarget)
            }.disabled(classifier.running).accessibilityLabel(classifier.running ? "Ricerca in corso" : "Classifica luoghi")
        }
        .font(.subheadline.weight(.medium)).foregroundStyle(.primary).buttonStyle(NativePressStyle())
        .modifier(LOGlassPanel())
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
            Button("Esporta backup") { do { exportData = try store.export(); exporting = true } catch { store.error = error.localizedDescription } }
        } label: { NativeToolbarIcon(symbol: "ellipsis") }
            .buttonStyle(.plain).accessibilityLabel("Archivio").accessibilityIdentifier("bloom-archive-menu")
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
        } catch { store.error = error.localizedDescription }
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
            } catch { store.error = error.localizedDescription }
        }
    }
    private var capturesSheet: some View {
                NavigationStack {
                    List {
                        if let error = captureInbox.error { Text(error).foregroundStyle(.red) }
                        ForEach(captureInbox.requests) { request in
                            VStack(alignment: .leading) {
                                Text(request.row.text("urlString"))
                                Button("Riprova") { do { try captureInbox.retry(request, in: store) } catch { store.error = error.localizedDescription } }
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
                            catch { store.error = error.localizedDescription }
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
    private struct MapGroup: Identifiable {
        let id: String
        let place: NativeBloomPlace
        var notes: [Record]
    }
    private func mapGroups(_ notes: [Record]) -> [MapGroup] {
        var groups: [String: MapGroup] = [:]
        for row in notes {
            guard let bytes = try? JSONEncoder().encode(row.record("place")), let place = try? JSONDecoder().decode(NativeBloomPlace.self, from: bytes), place.isValid else { continue }
            let name = place.name.folding(options: [.caseInsensitive, .diacriticInsensitive], locale: Locale(identifier: "it_IT")).trimmingCharacters(in: .whitespacesAndNewlines)
            let key = "\(place.latitude):\(place.longitude):" + name
            if var group = groups[key] { group.notes.append(row); groups[key] = group }
            else { groups[key] = MapGroup(id: key, place: place, notes: [row]) }
        }
        return groups.values.sorted { $0.id < $1.id }
    }
    private func mapAnnotations(_ notes: [Record]) -> [NativeBloomPlaceMapAnnotation] {
        filteredGroups(notes).map { NativeBloomPlaceMapAnnotation(id: $0.id, place: $0.place, count: $0.notes.count) }
    }
    private func filteredGroups(_ notes: [Record]) -> [MapGroup] {
        mapGroups(notes).filter { mapKind == nil || $0.place.resolvedKind == mapKind }
    }
    /// Place type drop-down with the number of places of each type (build 93 preview).
    private func mapFilter(_ notes: [Record]) -> some View {
        let groups = mapGroups(notes)
        let kinds = NativeBloomPlaceKind.allCases.filter { kind in groups.contains { $0.place.resolvedKind == kind } }
        return LOFilterPill(title: "Luoghi", value: mapKind?.label ?? "Tutti i luoghi", isActive: true, identifier: "bloom-map-filter") {
            Button { mapKind = nil; selectedPlaceNote = nil } label: {
                if mapKind == nil { Label("Tutti i luoghi · " + String(groups.count), systemImage: "checkmark") } else { Text("Tutti i luoghi · " + String(groups.count)) }
            }
            ForEach(kinds) { kind in
                let count = groups.filter { $0.place.resolvedKind == kind }.count
                Button { mapKind = kind; selectedPlaceNote = nil; mapFitRequest += 1 } label: {
                    if mapKind == kind { Label(kind.label + " · " + String(count), systemImage: "checkmark") } else { Label(kind.label + " · " + String(count), systemImage: kind.symbol) }
                }
            }
        }
    }
    /// Selected place: tapping the card opens its notes; arrows move between places;
    /// directions open in Apple Maps or Waze (user request 22/11/2026).
    /// Split into small views so the type checker stays fast.
    @ViewBuilder private func placeCard(_ notes: [Record]) -> some View {
        let groups = filteredGroups(notes)
        if section == "Mappa", let id = selectedPlaceNote, let index = groups.firstIndex(where: { $0.id == id }) {
            VStack(alignment: .leading, spacing: NativeDesign.Space.small) {
                placeHeader(groups, index: index)
                placeInfo(groups[index])
                placeDirections(groups[index], all: groups)
            }
            .padding(NativeDesign.Space.medium)
            .modifier(LOGlassPanel())
            .padding(.horizontal, NativeDesign.Layout.screenInset)
            .padding(.bottom, NativeDesign.Layout.scrollClearance)
            .accessibilityElement(children: .contain)
            .accessibilityIdentifier("bloom-place-card")
            .confirmationDialog("Apri con", isPresented: Binding(get: { mapsDestination != nil }, set: { if !$0 { mapsDestination = nil } }),
                                titleVisibility: .visible, presenting: mapsDestination) { place in
                Button("Apple Mappe") { openAppleMaps(place) }
                    .accessibilityIdentifier("bloom-maps-apple")
                Button("Google Maps") { openGoogleMaps(place) }
                    .accessibilityIdentifier("bloom-maps-google")
                Button("Waze") { if let url = NativeBloomDirections.waze(latitude: place.latitude, longitude: place.longitude) { openURL(url) } }
                    .accessibilityIdentifier("bloom-maps-waze")
                Button("Annulla", role: .cancel) { mapsDestination = nil }
            }
        }
    }
    private func openAppleMaps(_ place: NativeBloomDestination) {
        let item = MKMapItem(placemark: MKPlacemark(coordinate: CLLocationCoordinate2D(latitude: place.latitude, longitude: place.longitude)))
        item.name = place.name
        item.openInMaps()
    }
    /// The Google Maps app when installed, otherwise Google Maps on the web.
    private func openGoogleMaps(_ place: NativeBloomDestination) {
        guard let app = NativeBloomDirections.googleMapsApp(latitude: place.latitude, longitude: place.longitude) else { return }
        openURL(app) { accepted in
            if !accepted, let web = NativeBloomDirections.googleMapsWeb(latitude: place.latitude, longitude: place.longitude) { openURL(web) }
        }
    }
    private func placeHeader(_ groups: [MapGroup], index: Int) -> some View {
        let group = groups[index]
        let count = group.notes.count
        let subtitle: String = group.place.resolvedKind.label + " · " + (count == 1 ? "1 nota" : String(count) + " note")
        let spoken: String = group.place.name + ", " + (count == 1 ? "apri nota" : "apri note")
        return HStack(spacing: NativeDesign.Space.small) {
            Button { openedPlace = group.id } label: { placeTitle(group, subtitle: subtitle) }
                .buttonStyle(NativePressStyle())
                .accessibilityLabel(spoken)
                .accessibilityIdentifier("bloom-place-open")
            NativeIconButton(symbol: "chevron.left", label: "Luogo precedente") {
                selectedPlaceNote = groups[(index - 1 + groups.count) % groups.count].id
            }.disabled(groups.count < 2).accessibilityIdentifier("bloom-place-previous")
            NativeIconButton(symbol: "chevron.right", label: "Luogo successivo") {
                selectedPlaceNote = groups[(index + 1) % groups.count].id
            }.disabled(groups.count < 2).accessibilityIdentifier("bloom-place-next")
        }
    }
    private func placeTitle(_ group: MapGroup, subtitle: String) -> some View {
        let kind = group.place.resolvedKind
        return HStack(spacing: NativeDesign.Space.medium) {
            NativeBloomPinBadge(style: NativeBloomPinStyles.style(kind: kind, placeID: group.id), size: NativeDesign.Layout.iconTile)
            VStack(alignment: .leading, spacing: NativeDesign.Space.none) {
                Text(group.place.name).font(.headline).foregroundStyle(.primary).lineLimit(2)
                Text(subtitle).font(.footnote).foregroundStyle(NativeDesign.secondary)
            }
            Spacer(minLength: NativeDesign.Space.none)
        }
        .frame(minHeight: NativeDesign.Layout.touchTarget)
        .contentShape(Rectangle())
    }
    /// Approved mockup: where it was saved from and when, the address, the first note.
    private func placeInfo(_ group: MapGroup) -> some View {
        let first = group.notes.max { $0.amount("capturedAt") < $1.amount("capturedAt") }
        let source = first.flatMap { row in NativeBloomAutoFilter.allCases.first { $0 != .all && $0.matches(row) }?.title } ?? "Nota"
        let date = first.map { Date(timeIntervalSinceReferenceDate: $0.amount("capturedAt")).formatted(.dateTime.day().month(.wide).year()) } ?? ""
        let note = first.map { $0.text("text").isEmpty ? $0.text("notes") : $0.text("text") }?.trimmingCharacters(in: .whitespacesAndNewlines) ?? ""
        return VStack(alignment: .leading, spacing: NativeDesign.Space.xs) {
            Text("Salvato da " + source + (date.isEmpty ? "" : " il " + date)).font(.footnote).foregroundStyle(NativeDesign.secondary)
            NativeBloomPlaceAddress(latitude: group.place.latitude, longitude: group.place.longitude)
            if !note.isEmpty { Text(note).font(.footnote).lineLimit(2) }
        }
        .accessibilityElement(children: .combine)
        .accessibilityIdentifier("bloom-place-info")
    }
    private func placeDirections(_ group: MapGroup, all groups: [MapGroup]) -> some View {
        let latitude = group.place.latitude, longitude = group.place.longitude, name = group.place.name
        let link = group.notes.compactMap { URL(string: $0.text("urlString")) }.first { ["http", "https"].contains($0.scheme?.lowercased() ?? "") }
        let sameKind = groups.filter { $0.place.resolvedKind == group.place.resolvedKind }.count
        return HStack(spacing: NativeDesign.Space.small) {
            Button {
                mapsDestination = NativeBloomDestination(name: name, latitude: latitude, longitude: longitude)
            } label: { LOActionLabel(title: "Indicazioni", systemImage: "arrow.triangle.turn.up.right.diamond") }
            .buttonStyle(LOGlassButtonStyle(fillsWidth: true, compact: true))
            .accessibilityLabel("Indicazioni, scegli l'app")
            .accessibilityIdentifier("bloom-place-maps")
            Button {
                if let link { openURL(link) } else { openedPlace = group.id }
            } label: { LOActionLabel(title: link == nil ? "Note" : "Apri post", systemImage: link == nil ? "note.text" : "safari") }
            .buttonStyle(LOGlassButtonStyle(fillsWidth: true, compact: true))
            .accessibilityIdentifier("bloom-place-post")
            Menu {
                Button("Icona di «\(group.place.resolvedKind.label)»") {
                    pinEditor = PinEditorTarget(id: "kind:" + group.place.resolvedKind.rawValue, kind: group.place.resolvedKind, placeID: nil, name: nil, count: sameKind)
                }
                Button("Solo questo luogo") {
                    pinEditor = PinEditorTarget(id: "place:" + group.id, kind: group.place.resolvedKind, placeID: group.id, name: name, count: 1)
                }
            } label: { LOActionLabel(title: "Icona", systemImage: "paintpalette") }
            .buttonStyle(LOGlassButtonStyle(fillsWidth: true, compact: true))
            .accessibilityIdentifier("bloom-place-icon")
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
                Text(item.text("title")).font(.title)
                NativeBloomMediaPager(store: store, item: item, openFile: openRecord)
                let place = item.record("place")
                if !place.isEmpty {
                    Text(place.text("name"))
                    Button("Apri in Mappe") {
                        let point = MKMapItem(placemark: MKPlacemark(coordinate: CLLocationCoordinate2D(latitude: place.amount("latitude"), longitude: place.amount("longitude"))))
                        point.name = place.text("name"); point.openInMaps()
                    }
                }
            }.padding()
        }.navigationTitle("Nota").navigationBarTitleDisplayMode(.inline)
            .toolbar {
                Button("Modifica") { editing = true }
                if item.flag("archived") { Button("Elimina definitivamente", systemImage: "trash.slash", role: .destructive) { confirmingDeletion = true } }
                Button(item.flag("archived") ? "Ripristina" : "Sposta nel Cestino", systemImage: item.flag("archived") ? "arrow.uturn.backward" : "trash") {
                    do { try store.trash(item, restore: item.flag("archived")); dismiss() } catch { store.error = error.localizedDescription }
                }
            }
            .sheet(isPresented: $editing) { NavigationStack { NativeBloomComposer(store: store, initial: item) }.loSheet() }
            .quickLookPreview($file)
            .confirmationDialog("Eliminare definitivamente la nota dalla Libreria? Restano eventuali copie nei backup.", isPresented: $confirmingDeletion) {
                Button("Elimina definitivamente", role: .destructive) { do { try store.deleteArchivedNote(id); dismiss() } catch { store.error = error.localizedDescription } }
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
        } catch { store.error = error.localizedDescription }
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
    @State private var placeRecord: Record?
    @State private var placeKind = "other"
    @State private var placeQuery = ""
    @State private var placeResults: [MKMapItem] = []
    @State private var searchingPlaces = false
    @State private var attachments: [Record] = []
    @State private var importing = false
    @State private var photo: PhotosPickerItem?
    @State private var loadingPhoto = false
    @State private var primaryImage: Data?
    @State private var primaryFraming = NativeBloomImageFraming().record
    @State private var error: String?
    var body: some View {
        LOForm {
            TextField("Titolo", text: $title).accessibilityIdentifier("bloom-note-title")
            TextEditor(text: $text).accessibilityIdentifier("bloom-note-text").frame(minHeight: NativeDesign.Layout.activityDescriptionHeight)
            TextField("Link web", text: $link).keyboardType(.URL).textInputAutocapitalization(.never).autocorrectionDisabled()
            placeSection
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
                } catch { self.error = error.localizedDescription }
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
                    } catch { self.error = error.localizedDescription }
                }
            }
            .navigationTitle(initial.isEmpty ? "Nuova nota" : "Modifica nota")
            .toolbar {
                ToolbarItem(placement: .cancellationAction) { NativeSheetCancel { dismiss() } }
                ToolbarItem(placement: .confirmationAction) { NativeSheetConfirm {
                    var item = initial
                    if item.isEmpty { item = ["id": .string(UUID().uuidString), "kind": .string("text"), "urlString": .string(""), "capturedAt": .number(Date().timeIntervalSinceReferenceDate), "archived": .bool(false), "noteVersion": .int(1)] }
                    if !link.isEmpty {
                        guard let url = URL(string: link), ["https", "http"].contains(url.scheme?.lowercased() ?? ""), url.host != nil else { error = "Inserisci un link HTTP o HTTPS valido."; return }
                        if item.text("kind") == "link" { item["urlString"] = .string(link) }
                        else { item["noteLinks"] = .array([.string(link)] + otherLinks) }
                    } else if item.text("kind") != "link" { item["noteLinks"] = .array(otherLinks) }
                    if primaryImage != nil { item["imageFraming"] = .object(primaryFraming) }
                    if var place = placeRecord { place["kind"] = .string(placeKind); item["place"] = .object(place) } else { item["place"] = .null }
                    item["tagIDs"] = .array(tags.sorted().map(JSONValue.string))
                    item["pinnedCategoryIDs"] = .array(pinned.intersection(tags).sorted().map(JSONValue.string))
                    item["collectionID"] = tags.sorted().first.map(JSONValue.string) ?? .null
                    item["noteFiles"] = .array(attachments.map(JSONValue.object))
                    item["title"] = .string(title); item[item.text("kind") == "text" ? "text" : "notes"] = .string(text); item["modifiedAt"] = .number(Date().timeIntervalSinceReferenceDate)
                    do { try store.save(item); dismiss() } catch { store.error = error.localizedDescription }
                }.disabled(readFailed || loadingPhoto || title.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty && text.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty && link.isEmpty && attachments.isEmpty && initial.text("lifeosFileSHA256").isEmpty) }
            }.onAppear {
                guard !didLoad else { return }; didLoad = true
                title = initial.text("title"); text = initial.text("text", fallback: initial.text("notes"))
                link = initial.text("urlString", fallback: initial["noteLinks"]?.array.first?.string ?? "")
                placeRecord = initial.record("place").isEmpty ? nil : initial.record("place")
                placeKind = initial.record("place").text("kind", fallback: "other")
                tags = Set(initial["tagIDs"]?.array.map(\.string) ?? (initial.text("collectionID").isEmpty ? [] : [initial.text("collectionID")]))
                pinned = Set(initial["pinnedCategoryIDs"]?.array.map(\.string) ?? [])
                otherLinks = Array((initial["noteLinks"]?.array ?? []).dropFirst())
                do {
                    let hydrated = try store.hydrated(initial); attachments = hydrated.records("noteFiles")
                    if initial.text("kind") == "image" { primaryImage = Data(base64Encoded: hydrated.text("data")); primaryFraming = initial.record("imageFraming").isEmpty ? NativeBloomImageFraming().record : initial.record("imageFraming") }
                } catch { readFailed = true; self.error = error.localizedDescription }
            }
    }
    private var placeSection: some View {
            Section("Luogo") {
                if let placeRecord {
                    Text(placeRecord.text("name"))
                    Picker("Tipologia", selection: $placeKind) {
                        ForEach(NativeBloomPlaceKind.allCases) { kind in Text(kind.label).tag(kind.rawValue) }
                        if NativeBloomPlaceKind(rawValue: placeKind) == nil { Text("Altro luogo").tag(placeKind) }
                    }
                    Button("Rimuovi luogo", role: .destructive) { self.placeRecord = nil }
                }
                TextField("Cerca con Apple Maps", text: $placeQuery)
                Button("Cerca luogo") {
                    let query = placeQuery.trimmingCharacters(in: .whitespacesAndNewlines)
                    searchingPlaces = true
                    Task {
                        defer { searchingPlaces = false }
                        do {
                            let request = MKLocalSearch.Request(); request.naturalLanguageQuery = query
                            let response = try await MKLocalSearch(request: request).start()
                            if query == placeQuery.trimmingCharacters(in: .whitespacesAndNewlines) { placeResults = response.mapItems }
                        } catch { self.error = error.localizedDescription }
                    }
                }.disabled(searchingPlaces || placeQuery.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty)
                if searchingPlaces { ProgressView("Ricerca") }
                ForEach(Array(placeResults.enumerated()), id: \.offset) { _, result in
                    Button(result.name ?? "Luogo") {
                        placeRecord = ["name": .string(result.name ?? "Luogo"), "latitude": .number(result.placemark.coordinate.latitude), "longitude": .number(result.placemark.coordinate.longitude)]
                        placeKind = "other"; placeResults = []
                    }
                }
            }.listRowBackground(NativeDesign.surface)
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
                Button("Crea categoria") { do { tags.insert(try store.addCategory(categoryName)); categoryName = "" } catch { self.error = error.localizedDescription } }.disabled(categoryName.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty)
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

/// A place to open in a maps app.
struct NativeBloomDestination: Equatable {
    let name: String
    let latitude: Double
    let longitude: Double
}

/// Directions links for a place.
enum NativeBloomDirections {
    private static func valid(_ latitude: Double, _ longitude: Double) -> Bool {
        latitude.isFinite && longitude.isFinite && abs(latitude) <= 90 && abs(longitude) <= 180
    }
    static func googleMapsApp(latitude: Double, longitude: Double) -> URL? {
        guard valid(latitude, longitude) else { return nil }
        return URL(string: String(format: "comgooglemaps://?daddr=%.6f,%.6f&directionsmode=driving", latitude, longitude))
    }
    static func googleMapsWeb(latitude: Double, longitude: Double) -> URL? {
        guard valid(latitude, longitude) else { return nil }
        return URL(string: String(format: "https://www.google.com/maps/dir/?api=1&destination=%.6f,%.6f", latitude, longitude))
    }
    /// Waze universal link: opens the Waze app when installed, otherwise its web page.
    static func waze(latitude: Double, longitude: Double) -> URL? {
        guard latitude.isFinite, longitude.isFinite, abs(latitude) <= 90, abs(longitude) <= 180 else { return nil }
        return URL(string: String(format: "https://waze.com/ul?ll=%.6f,%.6f&navigate=yes", latitude, longitude))
    }
}
