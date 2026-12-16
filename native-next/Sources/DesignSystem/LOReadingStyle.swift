import SwiftUI

enum LOReadingStyle {
    static let section = Font.title3
    static let metric = Font.title2
    static let total = Font.largeTitle
    static let detail = Font.caption
    static let control = Font.body
}

extension View {
    func loMetricCard() -> some View {
        background(NativeDesign.surface, in: RoundedRectangle(cornerRadius: NativeDesign.cardRadius, style: .continuous))
    }
    func loNutritionField() -> some View {
        background(NativeDesign.nutritionInput, in: RoundedRectangle(cornerRadius: NativeDesign.controlRadius))
    }
    func loChartCell(_ fill: Color) -> some View {
        background(fill, in: RoundedRectangle(cornerRadius: NativeDesign.Space.small, style: .continuous))
    }
    func loPeriodSelection(_ selected: Bool) -> some View {
        background(selected ? Color.primary : Color.clear, in: Capsule())
    }
}

enum NativeWrappedStyle {
    static let darkInk = Color(red: 0.09, green: 0.06, blue: 0.02)
    static let artBackground = Color(white: 0.085)
    static let hero = Font.system(size: 64, weight: .black)
    static let year = Font.system(size: 120, weight: .black)
    static let title = Font.system(size: 30, weight: .heavy)
    static let cover = Font.system(size: 46, weight: .heavy)
    static let tile = Font.system(size: 24, weight: .black)
    static let duration: TimeInterval = 6.5
    static let topInset: CGFloat = 72
    static let barHeight: CGFloat = 3
    static let rowBar: CGFloat = 12
    static let chartHeight: CGFloat = 200
    static let bannerArt: CGFloat = 104
    static let bannerHeight: CGFloat = 60
    static let storyRadius: CGFloat = 16

    static func color(_ index: Int) -> Color {
        index < 0 ? Color(red: 0.043, green: 0.047, blue: 0.055) : hex(NativeWrapped.paletteHex[index % NativeWrapped.paletteHex.count])
    }
    static func hex(_ value: UInt32) -> Color {
        Color(red: Double((value >> 16) & 0xff) / 255, green: Double((value >> 8) & 0xff) / 255, blue: Double(value & 0xff) / 255)
    }
    static func ease(_ x: Double) -> Double { let c = min(1, max(0, x)); return 1 - pow(1 - c, 3) }
}
