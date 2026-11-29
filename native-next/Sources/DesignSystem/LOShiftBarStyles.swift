import SwiftUI

/// SHIFT-BAR-DETAIL-98: three candidate looks for the shift progress inside the Dashboard capsule.
/// Only shown with a launch argument (`--shift-bar=A|B|C`) until the user picks one; the default stays as in build 97.
enum NativeShiftBarStyle: String {
    case classic, glass = "A", ruler = "B", flow = "C"
    static var current: NativeShiftBarStyle {
        let prefix = "--shift-bar="
        guard let argument = ProcessInfo.processInfo.arguments.first(where: { $0.hasPrefix(prefix) }) else { return .classic }
        return NativeShiftBarStyle(rawValue: String(argument.dropFirst(prefix.count))) ?? .classic
    }
}

/// Position of "now" across all parts, 0...1.
private func shiftPosition(_ slots: [NativeShiftSlot]) -> CGFloat {
    guard !slots.isEmpty else { return 0 }
    return CGFloat(slots.reduce(0) { $0 + $1.fraction }) / CGFloat(slots.count)
}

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

/// B · Righello: a ruler of the shift (tick every 15 minutes, taller every hour, dividers between the
/// 2-hour parts), a dot lit for each finished part and a white cursor at the current time.
struct LOShiftBarRuler: View {
    let slots: [NativeShiftSlot]
    let tint: Color
    let reveal: Double
    let step: Double
    let reduceMotion: Bool

    var body: some View {
        GeometryReader { geometry in
            let size = geometry.size
            let position = shiftPosition(slots)
            let hours = slots.reduce(0) { $0 + $1.duration } / 3600
            ZStack(alignment: .topLeading) {
                ZStack {
                    LinearGradient(colors: [tint.opacity(0.55), tint.opacity(0.8)], startPoint: .leading, endPoint: .trailing)
                    Canvas { context, canvas in
                        var x: CGFloat = -canvas.height
                        while x < canvas.width {
                            var stripe = Path()
                            stripe.move(to: CGPoint(x: x, y: canvas.height))
                            stripe.addLine(to: CGPoint(x: x + canvas.height * 0.6, y: 0))
                            context.stroke(stripe, with: .color(Color.white.opacity(0.07)), lineWidth: 4)
                            x += 11
                        }
                    }
                }
                .frame(width: size.width * position * reveal)
                .animation(reduceMotion ? nil : .easeOut(duration: step * Double(max(slots.count, 1))), value: reveal)
                Canvas { context, canvas in
                    let quarters = Int((hours * 4).rounded())
                    guard quarters > 0 else { return }
                    for index in 1..<quarters {
                        let x = canvas.width * CGFloat(index) / CGFloat(quarters)
                        let hour = index % 4 == 0
                        let part = index % 8 == 0
                        var tick = Path()
                        if part {
                            tick.move(to: CGPoint(x: x, y: 0)); tick.addLine(to: CGPoint(x: x, y: canvas.height))
                            context.stroke(tick, with: .color(Color.black.opacity(0.5)), lineWidth: 1.5)
                        } else {
                            tick.move(to: CGPoint(x: x, y: canvas.height)); tick.addLine(to: CGPoint(x: x, y: canvas.height - (hour ? 7 : 4)))
                            context.stroke(tick, with: .color(Color.white.opacity(hour ? 0.45 : 0.28)), lineWidth: 1)
                        }
                    }
                }
                ForEach(slots.filter { $0.fraction >= 1 && $0.index < slots.count - 1 }) { slot in
                    Circle().fill(Color.white).frame(width: 5, height: 5)
                        .offset(x: size.width * CGFloat(slot.index + 1) / CGFloat(slots.count) - 2.5, y: 4)
                        .opacity(reveal)
                        .animation(reduceMotion ? nil : .easeOut(duration: step).delay(Double(slot.index + 1) * step), value: reveal)
                }
                if position > 0 && position < 1 {
                    VStack {
                        Rectangle().fill(Color.white).frame(width: 3, height: 9)
                        Spacer(minLength: 0)
                        Rectangle().fill(Color.white).frame(width: 3, height: 11)
                    }
                    .frame(height: size.height)
                    .shadow(color: tint.opacity(0.9), radius: 4)
                    .offset(x: size.width * position - 1.5)
                    .opacity(reveal)
                    .animation(reduceMotion ? nil : .easeOut(duration: step).delay(Double(slots.count) * step), value: reveal)
                }
            }
        }
    }
}

/// C · Flusso: finished parts full with a luminous thread on top that lights one at a time, future parts
/// barely tinted behind dashed dividers; the current part has a slow sheen and a breathing edge.
struct LOShiftBarFlow: View {
    let slots: [NativeShiftSlot]
    let tint: Color
    let reveal: Double
    let step: Double
    let reduceMotion: Bool
    @State private var sheen = false
    @State private var breathe = false

    var body: some View {
        GeometryReader { geometry in
            let size = geometry.size
            let width = size.width / CGFloat(max(slots.count, 1))
            ZStack(alignment: .topLeading) {
                ForEach(slots) { slot in
                    let current = slot.fraction > 0 && slot.fraction < 1
                    ZStack(alignment: .topLeading) {
                        tint.opacity(slot.fraction == 0 ? 0.1 : 0)
                        LinearGradient(colors: current ? [tint.opacity(0.95), tint.opacity(0.85)] : [tint.opacity(0.7), tint.opacity(0.6)], startPoint: .top, endPoint: .bottom)
                            .frame(width: width * slot.fraction * reveal)
                            .overlay {
                                if current && !reduceMotion {
                                    LinearGradient(colors: [Color.white.opacity(0), Color.white.opacity(0.35), Color.white.opacity(0)], startPoint: .leading, endPoint: .trailing)
                                        .frame(width: width * 0.5)
                                        .offset(x: sheen ? width : -width)
                                }
                            }
                            .clipped()
                            .animation(reduceMotion ? nil : .easeOut(duration: step).delay(Double(slot.index) * step), value: reveal)
                        if slot.fraction >= 1 {
                            Capsule().fill(Color.white).frame(width: width - 6, height: 2.5)
                                .shadow(color: Color.white.opacity(0.8), radius: 3)
                                .offset(x: 3)
                                .scaleEffect(x: reveal, anchor: .leading)
                                .animation(reduceMotion ? nil : .spring(response: 0.35, dampingFraction: 0.6).delay(Double(slot.index) * step + step), value: reveal)
                        }
                    }
                    .frame(width: width, height: size.height)
                    .offset(x: CGFloat(slot.index) * width)
                }
                Canvas { context, canvas in
                    for index in 1..<max(slots.count, 1) {
                        let x = canvas.width * CGFloat(index) / CGFloat(slots.count)
                        var line = Path()
                        line.move(to: CGPoint(x: x, y: 0)); line.addLine(to: CGPoint(x: x, y: canvas.height))
                        context.stroke(line, with: .color(Color.white.opacity(0.28)), style: StrokeStyle(lineWidth: 1, dash: [3, 3]))
                    }
                }
                let position = shiftPosition(slots)
                if position > 0 && position < 1 {
                    RadialGradient(colors: [Color.white.opacity(0.75), Color.white.opacity(0)], center: .center, startRadius: 0, endRadius: 6)
                        .frame(width: 12, height: size.height)
                        .opacity(breathe ? 1 : 0.5)
                        .offset(x: size.width * position - 6)
                }
            }
            .onAppear {
                guard !reduceMotion else { return }
                withAnimation(.linear(duration: 2.6).repeatForever(autoreverses: false).delay(1.2)) { sheen = true }
                withAnimation(.easeInOut(duration: 1.8).repeatForever(autoreverses: true)) { breathe = true }
            }
        }
    }
}
