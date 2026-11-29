import SwiftUI

/// A · Vetro: glass segments with rounded outer ends, gradient fill with a top highlight,
/// a glowing notch at the current time; finished parts flash once when they fill.
struct LOShiftBarGlass: View {
    let slots: [NativeShiftSlot]
    let tint: Color
    let reveal: Double
    let step: Double
    let reduceMotion: Bool
    private let inset: CGFloat = 3
    private let gap: CGFloat = 3

    var body: some View {
        GeometryReader { geometry in
            let count = CGFloat(max(slots.count, 1))
            let width = (geometry.size.width - inset * 2 - gap * (count - 1)) / count
            let height = geometry.size.height - inset * 2
            ZStack(alignment: .topLeading) {
                ForEach(slots) { slot in
                    let shape = UnevenRoundedRectangle(
                        topLeadingRadius: slot.index == 0 ? height / 2 : 4,
                        bottomLeadingRadius: slot.index == 0 ? height / 2 : 4,
                        bottomTrailingRadius: slot.index == slots.count - 1 ? height / 2 : 4,
                        topTrailingRadius: slot.index == slots.count - 1 ? height / 2 : 4,
                        style: .continuous)
                    ZStack(alignment: .leading) {
                        tint.opacity(0.14)
                        LinearGradient(colors: [tint.opacity(0.95), tint.opacity(0.78)], startPoint: .top, endPoint: .bottom)
                            .frame(width: width * slot.fraction * reveal)
                            .animation(reduceMotion ? nil : .easeOut(duration: step).delay(Double(slot.index) * step), value: reveal)
                        LinearGradient(colors: [Color.white.opacity(0.26), Color.white.opacity(0)], startPoint: .top, endPoint: .center)
                    }
                    .frame(width: width, height: height)
                    .clipShape(shape)
                    .overlay(shape.stroke(Color.white.opacity(0.14), lineWidth: 0.5))
                    .phaseAnimator(slot.fraction >= 1 && reveal >= 1 && !reduceMotion ? [0.0, 0.3, 0.0] : [0.0], trigger: reveal) { view, glow in
                        view.brightness(glow)
                    } animation: { _ in .easeInOut(duration: 0.22).delay(Double(slot.index) * step + step) }
                    .offset(x: inset + CGFloat(slot.index) * (width + gap), y: inset)
                }
                if let current = slots.first(where: { $0.fraction > 0 && $0.fraction < 1 }) {
                    let x = inset + CGFloat(current.index) * (width + gap) + width * current.fraction
                    VStack {
                        Capsule().fill(Color.white).frame(width: 2, height: 7)
                        Spacer(minLength: 0)
                        Capsule().fill(Color.white).frame(width: 2, height: 7)
                    }
                    .frame(height: height)
                    .shadow(color: Color.white.opacity(0.9), radius: 3)
                    .shadow(color: tint, radius: 6)
                    .offset(x: x - 1, y: inset)
                    .opacity(reveal)
                    .animation(reduceMotion ? nil : .easeOut(duration: step).delay(Double(current.index + 1) * step), value: reveal)
                }
            }
        }
    }
}
