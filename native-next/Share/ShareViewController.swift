import SwiftUI
import UIKit
import UniformTypeIdentifiers
import LinkPresentation

/// BLOOM-SHARE-98 (approved mockup «Salva su Bloom»): the panel the share sheet opens from any app —
/// title and preview taken from the link, category, optional place and note. Saving never opens LifeOS:
/// the item waits in the App Group inbox and enters Bloom at the next opening.
final class ShareViewController: UIViewController {
    override func viewDidLoad() {
        super.viewDidLoad()
        let model = LifeOSShareModel(context: extensionContext)
        let host = UIHostingController(rootView: LifeOSShareView(model: model))
        addChild(host)
        host.view.frame = view.bounds
        host.view.autoresizingMask = [.flexibleWidth, .flexibleHeight]
        view.addSubview(host.view)
        host.didMove(toParent: self)
        Task { await model.load() }
    }
}

@MainActor
final class LifeOSShareModel: ObservableObject {
    @Published var title = ""
    @Published var url: URL?
    @Published var text: String?
    @Published var image: UIImage?
    @Published var categoryID = ""
    @Published var note = ""
    @Published var error: String?
    @Published var loading = true
    let categories = LifeOSBloomShareInbox.categories()
    /// nil when this build has no App Group: nothing can be saved, and the panel says so instead of failing later.
    let hasInbox = LifeOSBloomShareInbox.folder() != nil
    private weak var context: NSExtensionContext?

    init(context: NSExtensionContext?) { self.context = context }

    var host: String { url?.host?.replacingOccurrences(of: "www.", with: "") ?? "testo" }

    func load() async {
        defer { loading = false }
        let providers = (context?.inputItems as? [NSExtensionItem] ?? []).flatMap { $0.attachments ?? [] }
        for provider in providers {
            if url == nil, provider.hasItemConformingToTypeIdentifier(UTType.url.identifier),
               let value = try? await provider.loadItem(forTypeIdentifier: UTType.url.identifier) {
                url = (value as? URL) ?? (value as? String).flatMap(URL.init(string:))
            } else if text == nil, provider.hasItemConformingToTypeIdentifier(UTType.plainText.identifier),
                      let value = try? await provider.loadItem(forTypeIdentifier: UTType.plainText.identifier) as? String {
                text = value
                // Many apps share «caption https://…» as plain text: keep the first link.
                if url == nil, let detector = try? NSDataDetector(types: NSTextCheckingResult.CheckingType.link.rawValue),
                   let match = detector.firstMatch(in: value, range: NSRange(value.startIndex..., in: value)) { url = match.url }
            }
        }
        if let first = (context?.inputItems as? [NSExtensionItem])?.first?.attributedContentText?.string, text == nil, !first.isEmpty { text = first }
        title = (text?.split(separator: "\n").first.map(String.init) ?? "").trimmingCharacters(in: .whitespaces)
        guard let url, ["http", "https"].contains(url.scheme?.lowercased() ?? "") else {
            if title.isEmpty { title = "Nota condivisa" }
            return
        }
        if title.isEmpty || title.hasPrefix("http") { title = url.host ?? url.absoluteString }
        // Title and preview from the page itself; without network the link alone is saved.
        let provider = LPMetadataProvider()
        provider.timeout = 6
        guard let metadata = try? await provider.startFetchingMetadata(for: url) else { return }
        if let pageTitle = metadata.title, !pageTitle.isEmpty { title = pageTitle }
        if let imageProvider = metadata.imageProvider ?? metadata.iconProvider {
            let loaded: UIImage? = await withCheckedContinuation { continuation in
                imageProvider.loadObject(ofClass: UIImage.self) { object, _ in continuation.resume(returning: object as? UIImage) }
            }
            if let loaded { image = loaded }
        }
    }

    func save() {
        guard hasInbox else { error = "Questa installazione non ha l'App Group: Salva su Bloom non può funzionare. Reinstalla LifeOS firmata con l'App Group attivo."; return }
        let trimmed = title.trimmingCharacters(in: .whitespacesAndNewlines)
        let item = LifeOSBloomShareItem(id: UUID(), date: Date(), title: trimmed.isEmpty ? (url?.host ?? "Nota condivisa") : String(trimmed.prefix(200)),
                                        url: url?.absoluteString, text: url == nil ? text : nil,
                                        note: note.isEmpty ? nil : note, categoryID: categoryID.isEmpty ? nil : categoryID,
                                        placeName: nil)
        do {
            try LifeOSBloomShareInbox.append(item)
            context?.completeRequest(returningItems: [], completionHandler: nil)
        } catch {
            self.error = "Non salvato: \(error.localizedDescription)"
        }
    }

    func cancel() {
        context?.cancelRequest(withError: CocoaError(.userCancelled))
    }
}

struct LifeOSShareView: View {
    @ObservedObject var model: LifeOSShareModel
    var body: some View {
        NavigationStack {
            Form {
                Section {
                    HStack(alignment: .top, spacing: 12) {
                        ZStack {
                            RoundedRectangle(cornerRadius: 12, style: .continuous).fill(Color(uiColor: .tertiarySystemFill))
                            if let image = model.image {
                                Image(uiImage: image).resizable().scaledToFill()
                            } else {
                                Image(systemName: model.url == nil ? "text.quote" : "link").foregroundStyle(.secondary)
                            }
                        }
                        .frame(width: 72, height: 96)
                        .clipShape(RoundedRectangle(cornerRadius: 12, style: .continuous))
                        .accessibilityHidden(true)
                        VStack(alignment: .leading, spacing: 6) {
                            TextField("Titolo", text: $model.title, axis: .vertical)
                                .font(.headline).lineLimit(1...3)
                                .accessibilityIdentifier("share-title")
                            Text(model.loading ? "Leggo titolo e anteprima…" : model.host + " · titolo e anteprima presi dal link")
                                .font(.footnote).foregroundStyle(.secondary)
                        }
                    }
                }
                Section {
                    Picker("Categoria", selection: $model.categoryID) {
                        Text("Nessuna").tag("")
                        ForEach(model.categories) { Text($0.name).tag($0.id) }
                    }
                    .accessibilityIdentifier("share-category")
                    if model.categories.isEmpty {
                        Text(model.hasInbox ? "Nessuna categoria: apri LifeOS e Bloom una volta, poi riprova." : "App Group non disponibile in questa installazione.")
                            .font(.footnote).foregroundStyle(.secondary)
                    }
                    TextField("Nota: perché lo salvi", text: $model.note, axis: .vertical)
                        .lineLimit(2...4)
                        .accessibilityIdentifier("share-note")
                } footer: {
                    Text("Finisce in Bloom senza aprire LifeOS: alla prossima apertura è già nella Libreria.")
                }
                if let error = model.error {
                    Section { Text(error).foregroundStyle(.red) }
                }
            }
            .navigationTitle("Salva su Bloom")
            .navigationBarTitleDisplayMode(.inline)
            .toolbar {
                ToolbarItem(placement: .cancellationAction) { Button("Annulla") { model.cancel() } }
                ToolbarItem(placement: .confirmationAction) {
                    Button("Salva") { model.save() }.bold().disabled(model.loading && model.title.isEmpty)
                        .accessibilityIdentifier("share-save")
                }
            }
        }
    }
}
