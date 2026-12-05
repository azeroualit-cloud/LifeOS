import SwiftUI
import ImageIO

struct NativeBloomImageFraming {
    var top = 0.0
    var bottom = 0.0
    var left = 0.0
    var right = 0.0
    init(_ record: Record = [:]) { top = record.amount("top"); bottom = record.amount("bottom"); left = record.amount("left"); right = record.amount("right") }
    var record: Record { ["top": .number(top), "bottom": .number(bottom), "left": .number(left), "right": .number(right)] }
}
struct NativeBloomFramedImage: View {
    let data: Data
    let framing: Record
    @State private var orientedPreview: CGImage?
    @State private var previewFinished = false
    private var image: UIImage? {
        guard let cg = orientedPreview else { return nil }
        let f = NativeBloomImageFraming(framing)
        let width = Double(cg.width), height = Double(cg.height)
        let rect = CGRect(x: width * f.left, y: height * f.top, width: width * (1 - f.left - f.right), height: height * (1 - f.top - f.bottom))
        guard let crop = cg.cropping(to: rect.integral) else { return UIImage(cgImage: cg) }
        return UIImage(cgImage: crop)
    }
    var body: some View {
        Group {
            if let image { Image(uiImage: image).resizable().scaledToFit().accessibilityLabel("Anteprima immagine") }
            else if previewFinished { Label("Anteprima non disponibile", systemImage: "photo") }
            else { ProgressView("Anteprima immagine") }
        }.task(id: data) {
            previewFinished = false; orientedPreview = nil
            let bytes = data
            let preview = await Task.detached(priority: .utility) {
                guard let source = CGImageSourceCreateWithData(bytes as CFData, nil) else { return Optional<CGImage>.none }
                let options: [CFString: Any] = [kCGImageSourceCreateThumbnailFromImageAlways: true, kCGImageSourceCreateThumbnailWithTransform: true, kCGImageSourceThumbnailMaxPixelSize: 2048]
                return CGImageSourceCreateThumbnailAtIndex(source, 0, options as CFDictionary)
            }.value
            guard !Task.isCancelled else { return }; orientedPreview = preview; previewFinished = true
        }
    }
}
struct NativeBloomFramingEditor: View {
    let data: Data
    @Binding var framing: Record
    var body: some View {
        LOForm {
            NativeBloomFramedImage(data: data, framing: framing)
            Section("Nascondi i bordi") {
                edge("Alto", key: "top", opposite: "bottom")
                edge("Basso", key: "bottom", opposite: "top")
                edge("Sinistra", key: "left", opposite: "right")
                edge("Destra", key: "right", opposite: "left")
                Button("Mostra originale") { framing = NativeBloomImageFraming().record }
                Text("Il file originale resta intatto. L’inquadratura viene salvata con la nota.").font(.footnote).foregroundStyle(.secondary)
            }.listRowBackground(NativeDesign.surface)
        }.navigationTitle("Inquadratura").onAppear { if framing.isEmpty { framing = NativeBloomImageFraming().record } }
    }
    private func edge(_ label: String, key: String, opposite: String) -> some View {
        VStack(alignment: .leading) {
            Text(label)
            Slider(value: Binding(get: { framing.amount(key) }, set: { framing[key] = .number($0) }), in: 0...max(0, min(0.8, 0.9 - framing.amount(opposite))))
                .accessibilityLabel(label)
        }
    }
}
