import SwiftUI
import UIKit
import CoreLocation

/// BLOOM-MAP-PINS-98 (approved mockup): round pins like a saved list in Google Maps — a coloured disc with a
/// white ring and a white centre, or a white symbol when the user picks one. Colour and symbol can be set per
/// place type and, from a place's panel, for one place only. Stored on this iPhone.
struct NativeBloomPinStyle: Codable, Equatable {
    var color: String
    var symbol: String?
}

enum NativeBloomPinStyles {
    static let storageKey = "lifeos.bloom.pinStyles.v1"
    static let namesKey = "lifeos.bloom.pinNames.v1"
    static let changed = Notification.Name("lifeos.bloom.pinStyles.changed")

    /// Eight colours with white text on top (each at least 4.5:1 with white).
    static let palette: [(name: String, hex: String)] = [
        ("Rosso", "#c5221f"), ("Arancio", "#b54708"), ("Ocra", "#8a5a00"), ("Verde", "#137333"),
        ("Petrolio", "#0b6e69"), ("Blu", "#1a5fc9"), ("Indaco", "#4b4fc9"), ("Viola", "#8430ce")
    ]
    static let symbols: [(name: String, symbol: String)] = [
        ("Posate", "fork.knife"), ("Tazza", "cup.and.saucer.fill"), ("Borsa", "bag.fill"), ("Monte", "mountain.2.fill"),
        ("Foglia", "leaf.fill"), ("Ombrellone", "beach.umbrella.fill"), ("Museo", "building.columns.fill"), ("Letto", "bed.double.fill"),
        ("Macchina foto", "camera.fill"), ("Stella", "star.fill"), ("Cuore", "heart.fill"), ("Bandiera", "flag.fill")
    ]

    static func defaultStyle(_ kind: NativeBloomPlaceKind) -> NativeBloomPinStyle {
        let hex: String
        switch kind {
        case .restaurant: hex = "#c5221f"
        case .cafe: hex = "#8a5a00"
        case .shop: hex = "#8430ce"
        case .mountain, .nature: hex = "#137333"
        case .beach: hex = "#0b6e69"
        case .culture, .city: hex = "#1a5fc9"
        case .stay: hex = "#4b4fc9"
        case .sport: hex = "#b54708"
        case .other: hex = "#c5221f"
        }
        return NativeBloomPinStyle(color: hex, symbol: nil)
    }

    static func all(_ defaults: UserDefaults = .standard) -> [String: NativeBloomPinStyle] {
        guard let data = defaults.data(forKey: storageKey),
              let value = try? JSONDecoder().decode([String: NativeBloomPinStyle].self, from: data) else { return [:] }
        return value
    }
    static func style(kind: NativeBloomPlaceKind, placeID: String?, defaults: UserDefaults = .standard) -> NativeBloomPinStyle {
        let saved = all(defaults)
        if let placeID, let own = saved["place:" + placeID] { return own }
        return saved["kind:" + kind.rawValue] ?? defaultStyle(kind)
    }
    static func save(_ style: NativeBloomPinStyle?, kind: NativeBloomPlaceKind?, placeID: String?, defaults: UserDefaults = .standard) {
        var saved = all(defaults)
        let key = placeID.map { "place:" + $0 } ?? ("kind:" + (kind ?? .other).rawValue)
        saved[key] = style
        if let data = try? JSONEncoder().encode(saved) { defaults.set(data, forKey: storageKey) }
        NotificationCenter.default.post(name: changed, object: nil)
    }
    static var showsNames: Bool {
        get { UserDefaults.standard.object(forKey: namesKey) as? Bool ?? true }
        set { UserDefaults.standard.set(newValue, forKey: namesKey); NotificationCenter.default.post(name: changed, object: nil) }
    }
    static func uiColor(_ hex: String) -> UIColor {
        let clean = hex.trimmingCharacters(in: CharacterSet(charactersIn: "#"))
        guard clean.count == 6, let value = UInt32(clean, radix: 16) else { return .systemRed }
        return UIColor(red: CGFloat((value >> 16) & 0xff) / 255, green: CGFloat((value >> 8) & 0xff) / 255, blue: CGFloat(value & 0xff) / 255, alpha: 1) // DS-EXCEPTION: pin colour chosen by the user
    }
}

/// The pin as SwiftUI draws it in panels and in the editor preview.
struct NativeBloomPinBadge: View {
    let style: NativeBloomPinStyle
    var size: CGFloat = 28
    var body: some View {
        ZStack {
            Circle().fill(Color(uiColor: NativeBloomPinStyles.uiColor(style.color)))
            Circle().strokeBorder(.white, lineWidth: max(2, size / 12))
            if let symbol = style.symbol {
                Image(systemName: symbol).font(.system(size: size * 0.42, weight: .semibold)).foregroundStyle(.white) // DS-EXCEPTION: glyph sized to the pin
            } else {
                Circle().fill(.white).frame(width: size * 0.3, height: size * 0.3)
            }
        }
        .frame(width: size, height: size)
        .shadow(color: .black.opacity(0.3), radius: 1.5, y: 1) // DS-EXCEPTION: map pin
        .accessibilityHidden(true)
    }
}

/// «Icona» (approved mockup): symbol, colour and names next to the pins, for a place type or for one place.
struct NativeBloomPinEditor: View {
    @Environment(\.dismiss) private var dismiss
    let kind: NativeBloomPlaceKind
    /// Set when editing one place only.
    let placeID: String?
    let placeName: String?
    let placeCount: Int
    @State private var style: NativeBloomPinStyle
    @State private var showsNames = NativeBloomPinStyles.showsNames

    init(kind: NativeBloomPlaceKind, placeID: String? = nil, placeName: String? = nil, placeCount: Int) {
        self.kind = kind; self.placeID = placeID; self.placeName = placeName; self.placeCount = placeCount
        _style = State(initialValue: NativeBloomPinStyles.style(kind: kind, placeID: placeID))
    }

    var body: some View {
        NavigationStack {
            ScrollView {
                VStack(alignment: .leading, spacing: NativeDesign.Space.large) {
                    NativeCard {
                        HStack(spacing: NativeDesign.Space.large) {
                            NativeBloomPinBadge(style: NativeBloomPinStyle(color: style.color, symbol: nil), size: 40)
                            NativeBloomPinBadge(style: NativeBloomPinStyle(color: style.color, symbol: style.symbol ?? kind.symbol), size: 40)
                            VStack(alignment: .leading, spacing: NativeDesign.Space.xxs) {
                                Text("Pallino o con simbolo").font(.subheadline.weight(.semibold))
                                Text(placeID == nil ? "Vale per \(placeCount) luoghi di questo tipo" : "Solo per questo luogo")
                                    .font(.footnote).foregroundStyle(NativeDesign.secondary)
                            }
                        }
                    }
                    NativeCard {
                        Text("Simbolo").font(.headline).padding(.bottom, NativeDesign.Space.xs)
                        LazyVGrid(columns: Array(repeating: GridItem(.flexible(), spacing: NativeDesign.Space.small), count: 6), spacing: NativeDesign.Space.small) {
                            choice(symbol: nil, name: "Pallino")
                            ForEach(NativeBloomPinStyles.symbols, id: \.symbol) { item in choice(symbol: item.symbol, name: item.name) }
                        }
                    }
                    NativeCard {
                        Text("Colore").font(.headline).padding(.bottom, NativeDesign.Space.xs)
                        LazyVGrid(columns: Array(repeating: GridItem(.flexible(), spacing: NativeDesign.Space.small), count: 8), spacing: NativeDesign.Space.small) {
                            ForEach(NativeBloomPinStyles.palette, id: \.hex) { item in
                                Button { style.color = item.hex } label: {
                                    Circle().fill(Color(uiColor: NativeBloomPinStyles.uiColor(item.hex)))
                                        .overlay { if style.color == item.hex { Circle().strokeBorder(Color.primary, lineWidth: 3) } }
                                        .frame(height: 36)
                                        .frame(minHeight: NativeDesign.Layout.touchTarget)
                                }
                                .buttonStyle(NativePressStyle())
                                .accessibilityLabel(item.name)
                                .accessibilityAddTraits(style.color == item.hex ? .isSelected : [])
                                .accessibilityIdentifier("bloom-pin-color-" + item.name)
                            }
                        }
                    }
                    NativeCard {
                        Toggle("Mostra il nome accanto all’icona", isOn: $showsNames)
                            .accessibilityIdentifier("bloom-pin-names")
                        if placeID == nil {
                            Text("Puoi anche dare un’icona diversa a un solo luogo, dal suo pannello.").font(.footnote).foregroundStyle(NativeDesign.secondary)
                        } else {
                            Button("Usa l’icona del tipo di luogo") {
                                NativeBloomPinStyles.save(nil, kind: kind, placeID: placeID); dismiss()
                            }.accessibilityIdentifier("bloom-pin-reset")
                        }
                    }
                }
                .padding(.horizontal, NativeDesign.Space.large)
                .padding(.vertical, NativeDesign.Space.medium)
            }
            .background(NativeDesign.canvas)
            .navigationTitle(placeName.map { "Icona di «\($0)»" } ?? "Icona di «\(kind.label)»")
            .navigationBarTitleDisplayMode(.inline)
            .toolbar {
                ToolbarItem(placement: .cancellationAction) { Button("Annulla") { dismiss() } }
                ToolbarItem(placement: .confirmationAction) {
                    NativeSheetConfirm(title: "Fine") {
                        NativeBloomPinStyles.save(style, kind: kind, placeID: placeID)
                        NativeBloomPinStyles.showsNames = showsNames
                        dismiss()
                    }
                }
            }
        }
        .presentationDetents([.large])
    }

    private func choice(symbol: String?, name: String) -> some View {
        let selected = style.symbol == symbol
        return Button { style.symbol = symbol } label: {
            ZStack {
                RoundedRectangle(cornerRadius: 14, style: .continuous) // DS-EXCEPTION: selectable tile in a picker
                    .fill(selected ? Color(uiColor: NativeBloomPinStyles.uiColor(style.color)) : NativeDesign.inset)
                if let symbol {
                    Image(systemName: symbol).font(.headline).foregroundStyle(selected ? Color.white : Color.primary)
                } else {
                    Circle().fill(selected ? Color.white : Color.primary).frame(width: 10, height: 10)
                }
            }
            .frame(height: 48)
        }
        .buttonStyle(NativePressStyle())
        .accessibilityLabel(name)
        .accessibilityAddTraits(selected ? .isSelected : [])
        .accessibilityIdentifier("bloom-pin-symbol-" + name)
    }
}

/// The street address of a saved place, looked up once when its panel opens (nothing shown if offline).
struct NativeBloomPlaceAddress: View {
    let latitude: Double
    let longitude: Double
    @State private var address: String?
    var body: some View {
        Group {
            if let address { Text(address).font(.footnote).foregroundStyle(NativeDesign.secondary).lineLimit(2) }
        }
        .task(id: "\(latitude),\(longitude)") {
            address = nil
            let placemarks = try? await CLGeocoder().reverseGeocodeLocation(CLLocation(latitude: latitude, longitude: longitude), preferredLocale: Locale(identifier: "it_IT"))
            guard !Task.isCancelled, let mark = placemarks?.first else { return }
            let street = [mark.thoroughfare, mark.subThoroughfare].compactMap { $0 }.joined(separator: " ")
            let parts = [street.isEmpty ? nil : street, mark.locality].compactMap { $0 }
            address = parts.isEmpty ? nil : parts.joined(separator: ", ")
        }
    }
}
