import SwiftUI
import UIKit
import UniformTypeIdentifiers

struct NativeSettings: View {
    @EnvironmentObject var store: NativeStore
    @AppStorage("native-theme") private var theme = "system"
    @State private var endpoint = ""
    @State private var testConfirmed = false
    @State private var importing = false
    @State private var login = false
    @State private var exporting = false
    @State private var backup: JSONDocument?
    @State private var message: String?
    @State private var useDemo = false
    @ObservedObject private var online = NativeOnlineSync.shared
    @ObservedObject private var alerts = NativeAlertsStore.shared
    var body: some View {
        LOForm {
            Section("Dati") {
                NavigationLink { NativeOnlineDataScreen() } label: {
                    LabeledContent("Dati sul server", value: online.online ? (online.lastError == nil ? "Sincronizzati" : "Da riprovare") : "Sul telefono")
                }.accessibilityIdentifier("settings-online-data")
                Button("Esporta backup completo") {
                    do { backup = JSONDocument(data: try online.fullBackup(app: try store.backupData())); exporting = true } catch { message = NativeFailure.message(error) }
                }.accessibilityIdentifier("settings-full-backup")
            }.listRowBackground(NativeDesign.surface)
            // GUIDES-INFOGRAPHICS-2026-11-24
            Section("Guida") {
                NavigationLink { NativeGuideScreen() } label: { Label("Come funziona LifeOS", systemImage: "book") }
                    .accessibilityIdentifier("settings-guide")
            }.listRowBackground(NativeDesign.surface)
            Section("Aspetto") {
                Picker("Tema", selection: $theme) { Text("Automatico").tag("system"); Text("Chiaro").tag("light"); Text("Scuro").tag("dark") }
            }.listRowBackground(NativeDesign.surface)
            Section("Avvisi") {
                NavigationLink("La mia giornata") { NativeDailyPreferences() }
                NavigationLink { NativeAlertsScreen() } label: {
                    LabeledContent("Avvisi", value: String(alerts.rules.filter { $0["enabled"]?.bool != false }.count) + " attivi")
                }.accessibilityIdentifier("settings-finance-alerts")
            }.listRowBackground(NativeDesign.surface)
            NativeIntegrationSettings()
            if !store.state.pending.isEmpty { PendingWritesSection() }
            Section("Modalità") {
                LabeledContent("Attuale", value: store.isDemo ? "Demo locale" : store.server == nil ? "Snapshot locale" : store.sharedDatabase ? "Condiviso con il sito" : "Server collegato")
                Button("Apri demo completa") { useDemo = true }.disabled(store.busy)
                if store.isDemo && store.hasSavedConnection { Button("Torna ai dati precedenti") { do { try store.restoreConnection(); message = "Dati e coda precedenti ripristinati." } catch { message = NativeFailure.message(error) } }.disabled(store.busy) }
            }.listRowBackground(NativeDesign.surface)
            Section("Connessione Life OS") {
                TextField("https://lifeos-native-test.a-zeroual-it.workers.dev", text: $endpoint).keyboardType(.URL).textInputAutocapitalization(.never).autocorrectionDisabled()
                Toggle("Confermo l’indirizzo del mio server Life OS", isOn: $testConfirmed)
                Button("Collega") { do { try store.configure(endpoint); message = "Server configurato. Accedi e sincronizza." } catch { message = NativeFailure.message(error) } }.disabled(!testConfirmed || store.busy)
                if store.server != nil {
                    Button("Accedi") { login = true }
                    Button {
                        Task {
                            message = nil
                            await store.sync()
                            message = store.error ?? store.notice ?? store.syncStatus
                        }
                    } label: {
                        if store.syncing { HStack { ProgressView(); Text("Sincronizzazione…") } }
                        else { Text("Sincronizza") }
                    }.disabled(store.busy || store.syncing)
                }
                Link("Apri Life OS sul web", destination: URL(string: "https://lifeos.a-zeroual-it.workers.dev/")!)
            }.listRowBackground(NativeDesign.surface)
            Section("Importazione") {
                Button("Importa snapshot JSON") { message = nil; importing = true }.disabled(store.server != nil || store.busy)
                NavigationLink("Incolla JSON") { PasteJSONScreen() }.disabled(store.server != nil || store.busy)
            }.listRowBackground(NativeDesign.surface)
            if let message { Section { Text(message).font(.subheadline).textSelection(.enabled) }.listRowBackground(NativeDesign.surface) }
            if let notice = store.notice { Section { Text(notice).font(.footnote).foregroundStyle(NativeDesign.secondary) }.listRowBackground(NativeDesign.surface) }
            Section("Life OS") {
                LabeledContent("Versione", value: Bundle.main.object(forInfoDictionaryKey: "CFBundleShortVersionString") as? String ?? "0.3")
                LabeledContent("Build", value: Bundle.main.object(forInfoDictionaryKey: "CFBundleVersion") as? String ?? "—")
                LabeledContent("Modifiche da sincronizzare", value: String(store.state.pending.count))
            }.listRowBackground(NativeDesign.surface)
        }.modifier(NativeListAppearance()).navigationTitle("Impostazioni").toolbar { DoneButton() }
        .onAppear { endpoint = store.state.endpoint ?? ""; testConfirmed = store.server != nil }
        .confirmationDialog("Aprire la demo con dati simulati? I dati attuali verranno conservati separatamente.", isPresented: $useDemo, titleVisibility: .visible) {
            Button("Apri demo") { do { try store.useDemo(); endpoint = ""; message = "Demo pronta. Puoi tornare ai dati precedenti da queste impostazioni." } catch { message = NativeFailure.message(error) } }
        }
        .fullScreenCover(isPresented: $importing) {
            SnapshotDocumentPicker { result in
                importing = false
                switch result {
                case .success(let data): do { try store.importFinance(data); message = "Snapshot importato correttamente." } catch { message = NativeFailure.message(error) }
                case .failure(let error): message = NativeFailure.message(error)
                }
            } onCancel: { importing = false }
        }
        .sheet(isPresented: $login) {
            NavigationStack {
                NativeSignInScreen {
                    login = false
                    Task { await store.sync() }
                }
            }.loSheet()
        }
        .fileExporter(isPresented: $exporting, document: backup, contentType: .json, defaultFilename: "LifeOS-backup-" + CivilDate.day()) { result in
            switch result { case .success: message = "Backup esportato."; case .failure(let error): message = NativeFailure.message(error) }
        }
    }
}

// UIKit owns selection and returns a copied file; no SwiftUI fileImporter layered over another sheet.
struct SnapshotDocumentPicker: UIViewControllerRepresentable {
    let onResult: (Result<Data, Error>) -> Void
    let onCancel: () -> Void
    func makeCoordinator() -> Coordinator { Coordinator(onResult: onResult, onCancel: onCancel) }
    func makeUIViewController(context: Context) -> UIDocumentPickerViewController {
        // Some Files providers expose JSON as generic data. Validate bytes, not provider metadata.
        let picker = UIDocumentPickerViewController(forOpeningContentTypes: [.item], asCopy: true)
        picker.allowsMultipleSelection = false; picker.shouldShowFileExtensions = true; picker.delegate = context.coordinator
        return picker
    }
    func updateUIViewController(_ uiViewController: UIDocumentPickerViewController, context: Context) {}
    final class Coordinator: NSObject, UIDocumentPickerDelegate {
        let onResult: (Result<Data, Error>) -> Void
        let onCancel: () -> Void
        init(onResult: @escaping (Result<Data, Error>) -> Void, onCancel: @escaping () -> Void) { self.onResult = onResult; self.onCancel = onCancel }
        func documentPickerWasCancelled(_ controller: UIDocumentPickerViewController) { onCancel() }
        func documentPicker(_ controller: UIDocumentPickerViewController, didPickDocumentsAt urls: [URL]) {
            guard let url = urls.first else { onResult(.failure(Message(text: "Nessun file selezionato."))); return }
            let access = url.startAccessingSecurityScopedResource(); defer { if access { url.stopAccessingSecurityScopedResource() } }
            var coordinationError: NSError?
            var result: Result<Data, Error> = .failure(Message(text: "Il file non è disponibile sul dispositivo."))
            NSFileCoordinator(filePresenter: nil).coordinate(readingItemAt: url, options: [], error: &coordinationError) { readable in
                result = Result {
                    let attributes = try FileManager.default.attributesOfItem(atPath: readable.path)
                    guard ((attributes[.size] as? NSNumber)?.intValue ?? 0) <= 5_000_000 else { throw Message(text: "Il file è troppo grande.") }
                    return try Data(contentsOf: readable)
                }
            }
            if let coordinationError { onResult(.failure(coordinationError)) } else { onResult(result) }
        }
    }
}
struct JSONDocument: FileDocument {
    static var readableContentTypes: [UTType] { [.json] }
    var data: Data
    init(data: Data) { self.data = data }
    init(configuration: ReadConfiguration) throws { data = configuration.file.regularFileContents ?? Data() }
    func fileWrapper(configuration: WriteConfiguration) throws -> FileWrapper { FileWrapper(regularFileWithContents: data) }
}
struct PasteJSONScreen: View {
    @EnvironmentObject var store: NativeStore
    @Environment(\.dismiss) private var dismiss
    @State private var text = ""
    @State private var message: String?
    var body: some View {
        LOForm {
            Section("Contenuto dello snapshot") { TextEditor(text: $text).font(.system(.caption, design: .monospaced)).frame(minHeight: 250).autocorrectionDisabled().textInputAutocapitalization(.never) }.listRowBackground(NativeDesign.surface)
            Button("Importa") { do { try store.importFinance(Data(text.utf8)); dismiss() } catch { message = NativeFailure.message(error) } }.disabled(text.isEmpty)
            if let message { Text(message).foregroundStyle(NativeDesign.danger) }
        }.modifier(NativeListAppearance()).navigationTitle("Incolla JSON")
    }
}

/// Where Bloom and personal foods live (BUILD93-REQUEST-2026-11-21).
struct NativeOnlineDataScreen: View {
    @ObservedObject private var online = NativeOnlineSync.shared
    @ObservedObject private var bloom = NativeBloomStore.shared
    @ObservedObject private var healthSync = NativeHealthServerSync.shared
    @AppStorage(NativeOnlineSync.foodsKey) private var foods = Data()
    @EnvironmentObject var store: NativeStore
    private var waiting: Int { (bloom.archive.lifeosPendingItems ?? []).count + (bloom.archive.lifeosDeletedItems ?? []).count }
    private var foodCount: Int { (try? JSONDecoder().decode([NativeGenericFood].self, from: foods))?.count ?? 0 }
    /// HEALTH-SYNC-106: Apple Health samples copied 1:1 to the database (whole history, in pages).
    private var healthValue: String {
        let count = healthSync.sent.formatted()
        if healthSync.serverMissing { return "Telefono · server da aggiornare" }
        if healthSync.running { return "Invio in corso · " + count }
        if healthSync.complete { return "Server · " + count }
        return healthSync.sent == 0 ? "In attesa" : "Server · " + count + " · da finire"
    }
    private var attachmentBytes: Int {
        bloom.archive.items.reduce(0) { total, item in total + ([item] + item.records("noteFiles")).reduce(0) { $0 + $1.integer("lifeosFileBytes") } }
    }
    var body: some View {
        LOForm {
            Section("Fonte dei dati") {
                LabeledContent("Bloom", value: bloom.archive.lifeosTransferred93 == true ? "Server · \(bloom.archive.items.count)" : "Telefono · \(bloom.archive.items.count)")
                LabeledContent("Alimenti personali", value: (UserDefaults.standard.bool(forKey: NativeOnlineSync.foodsTransferredKey) ? "Server · " : "Telefono · ") + String(foodCount))
                LabeledContent("Apple Salute", value: healthValue).accessibilityIdentifier("online-data-health")
                if waiting > 0 { LabeledContent("In attesa di invio", value: String(waiting)) }
                if let last = online.lastSync { LabeledContent("Ultimo aggiornamento", value: last.formatted(date: .omitted, time: .shortened)) }
                if let error = online.lastError { Text(error).foregroundStyle(NativeDesign.danger) }
                if let problem = healthSync.problem { Text(problem).foregroundStyle(NativeDesign.danger) }
            }.listRowBackground(NativeDesign.surface)
            Section("Allegati di Bloom") {
                LabeledContent("Sul telefono", value: ByteCountFormatter.string(fromByteCount: Int64(attachmentBytes), countStyle: .file))
            }.listRowBackground(NativeDesign.surface)
            Section {
                Button("Aggiorna ora") { Task { await store.sync() } }.disabled(store.busy || store.server == nil)
                    .accessibilityIdentifier("online-data-refresh")
            }.listRowBackground(NativeDesign.surface)
        }.modifier(NativeListAppearance()).navigationTitle("Dati")
    }
}
