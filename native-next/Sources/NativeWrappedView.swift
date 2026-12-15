import SwiftUI

// WRAPPED-109: le storie a tutto schermo («Il tuo anno», «La tua settimana») e i due ingressi (Dashboard, Statistiche).
// Stesso disegno del sito: storie a tutto colore, numeri che contano, grafiche della settimana generate dai numeri.

enum NativeWrappedStyle {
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

// MARK: - Lettore a storie

struct NativeWrappedStories: View {
    let title: String
    let slides: [NativeWrappedSlide]
    var week: NativeWrapped.Week?
    @Environment(\.dismiss) private var dismiss
    @Environment(\.nativeReduceMotion) private var reduceMotion
    @State private var index = 0
    @State private var start = Date()

    var body: some View {
        TimelineView(.animation(paused: reduceMotion)) { context in
            let slide = slides[min(index, slides.count - 1)]
            let t = reduceMotion ? 30 : context.date.timeIntervalSince(start)
            let ink: Color = slide.darkText ? Color(red: 0.09, green: 0.06, blue: 0.02) : .white
            ZStack(alignment: .top) {
                NativeWrappedStyle.color(slide.background).ignoresSafeArea()
                if case .art(let art) = slide.visual, let week {
                    GeometryReader { g in
                        NativeWrappedArt(art: art, week: week, background: slide.background, mini: false, t: t, clock: context.date.timeIntervalSinceReferenceDate)
                            .frame(height: slide.fullArt ? g.size.height : g.size.height * 0.6)
                            .frame(maxHeight: .infinity, alignment: .bottom)
                    }
                    .ignoresSafeArea(edges: .bottom)
                }
                HStack(spacing: NativeDesign.Space.none) {
                    Color.clear.contentShape(Rectangle()).onTapGesture { go(index - 1) }
                    Color.clear.contentShape(Rectangle()).frame(maxWidth: .infinity).layoutPriority(1).onTapGesture { go(index + 1) }
                }
                .accessibilityHidden(true)
                NativeWrappedSlideView(slide: slide, week: week, t: t, clock: context.date.timeIntervalSinceReferenceDate, again: { go(0) }, close: { dismiss() })
                    .foregroundStyle(ink)
                    .padding(.horizontal, NativeDesign.Space.xLarge)
                    .padding(.top, NativeWrappedStyle.topInset)
                    .padding(.bottom, NativeDesign.Space.xLarge)
                    .id(slide.id)
                    .allowsHitTesting(slide.id == "end")
                header(t: t, ink: ink)
            }
            .onChange(of: t >= NativeWrappedStyle.duration) { _, done in if done, index < slides.count - 1 { go(index + 1) } }
        }
        .statusBarHidden()
        .accessibilityAction(named: "Avanti") { go(index + 1) }
        .accessibilityAction(named: "Indietro") { go(index - 1) }
    }

    private func header(t: Double, ink: Color) -> some View {
        VStack(spacing: NativeDesign.Space.small) {
            HStack(spacing: NativeDesign.Space.xs) {
                ForEach(slides.indices, id: \.self) { i in
                    Capsule().fill(ink.opacity(0.25))
                        .overlay(alignment: .leading) {
                            GeometryReader { g in Capsule().fill(ink).frame(width: g.size.width * (i < index ? 1 : i > index ? 0 : min(1, t / NativeWrappedStyle.duration))) }
                        }
                        .frame(height: NativeWrappedStyle.barHeight)
                }
            }
            HStack {
                Text(title).font(.footnote.weight(.semibold))
                Spacer()
                Button { dismiss() } label: { Image(systemName: "xmark").font(.body.weight(.semibold)).frame(width: NativeDesign.Layout.touchTarget, height: NativeDesign.Layout.touchTarget) }
                    .accessibilityLabel("Chiudi").accessibilityIdentifier("wrapped-close")
            }
        }
        .foregroundStyle(ink)
        .padding(.horizontal, NativeDesign.Space.medium)
        .padding(.top, NativeDesign.Space.small)
    }

    private func go(_ next: Int) {
        index = max(0, min(slides.count - 1, next))
        start = Date()
    }
}

/// One story: title, big number that counts up, caption, then its visual.
struct NativeWrappedSlideView: View {
    let slide: NativeWrappedSlide
    let week: NativeWrapped.Week?
    let t: Double
    let clock: Double
    let again: () -> Void
    let close: () -> Void

    private func shown(_ delay: Double) -> Double { NativeWrappedStyle.ease((t - delay) / 0.5) }
    private func appear(_ delay: Double) -> some ViewModifier { NativeWrappedAppear(p: shown(delay)) }

    var body: some View {
        VStack(alignment: .leading, spacing: NativeDesign.Space.xs) {
            switch slide.visual {
            case .intro(let year): intro(year)
            case .summary(let tiles): summary(tiles)
            default:
                if slide.fullArt {
                    Text(slide.caption).font(.subheadline.weight(.semibold)).opacity(0.85).modifier(appear(0.15))
                    Text("La tua\nsettimana").font(NativeWrappedStyle.cover).modifier(appear(0.3)).accessibilityAddTraits(.isHeader)
                } else {
                    Text(slide.title).font(NativeWrappedStyle.title).modifier(appear(0.1)).accessibilityAddTraits(.isHeader)
                    if let value = slide.value { hero(value) }
                    if !slide.caption.isEmpty { Text(slide.caption).font(.subheadline.weight(.semibold)).opacity(0.85).modifier(appear(0.4)) }
                    Spacer(minLength: NativeDesign.Space.large)
                    visual.modifier(appear(0.6))
                    if !slide.footnote.isEmpty { Text(slide.footnote).font(.subheadline.weight(.semibold)).opacity(0.85).padding(.top, NativeDesign.Space.small).modifier(appear(0.9)) }
                }
            }
        }
        .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .topLeading)
    }

    private func hero(_ value: Double) -> some View {
        let shownValue = value * NativeWrappedStyle.ease((t - 0.25) / 1.6)
        return HStack(alignment: .firstTextBaseline, spacing: NativeDesign.Space.xs) {
            Text(slide.prefix + NativeWrapped.number(slide.decimals > 0 ? (shownValue * 10).rounded() / 10 : shownValue.rounded(), slide.decimals))
                .font(NativeWrappedStyle.hero).monospacedDigit()
            if !slide.unit.isEmpty { Text(slide.unit).font(.title2.weight(.heavy)) }
        }
        .lineLimit(1).minimumScaleFactor(0.5)
        .modifier(appear(0.25))
        .accessibilityElement(children: .ignore)
        .accessibilityLabel(slide.prefix + NativeWrapped.number(value, slide.decimals) + " " + slide.unit)
    }

    private func intro(_ year: Int) -> some View {
        VStack(alignment: .leading, spacing: NativeDesign.Space.xs) {
            Spacer()
            Text(slide.title).font(.title3.weight(.semibold)).modifier(appear(0.2))
            HStack(spacing: NativeDesign.Space.none) {
                ForEach(Array(String(year).enumerated()), id: \.offset) { item in
                    let p = shown(0.1 + Double(item.offset) * 0.08)
                    Text(String(item.element)).font(NativeWrappedStyle.year).offset(y: (1 - p) * 120).opacity(p)
                }
            }
            .lineLimit(1).minimumScaleFactor(0.5).clipped()
            Text("in numeri.").font(NativeWrappedStyle.title).modifier(appear(0.7))
            Spacer()
            Text(slide.caption).font(.subheadline.weight(.semibold)).opacity(0.85).modifier(appear(1))
        }
        .background(alignment: .topTrailing) {
            Circle().fill(NativeWrappedStyle.color(0).opacity(0.35)).frame(width: 300, height: 300)
                .offset(x: 120 + sin(clock / 3) * 20, y: 60 + cos(clock / 4) * 20)
        }
    }

    @ViewBuilder private var visual: some View {
        switch slide.visual {
        case .rows(let rows):
            VStack(alignment: .leading, spacing: NativeDesign.Space.small) {
                ForEach(rows.indices, id: \.self) { i in
                    let row = rows[i]
                    VStack(spacing: NativeDesign.Space.xxs) {
                        HStack { Text(row.label); Spacer(); Text(row.text).monospacedDigit() }.font(.subheadline.weight(.semibold))
                        GeometryReader { g in
                            Capsule().fill(Color.black.opacity(0.16))
                                .overlay(alignment: .leading) {
                                    Capsule().fill(row.color == -2 ? NativeWrappedStyle.hex(NativeWrapped.shiftHex[shiftKey(row.label)] ?? 0xffffff) : .white)
                                        .frame(width: g.size.width * row.value * shown(0.6 + Double(i) * 0.06))
                                }
                        }
                        .frame(height: NativeWrappedStyle.rowBar)
                    }
                }
            }
        case .columns(let values):
            VStack(spacing: NativeDesign.Space.xs) {
                HStack(alignment: .bottom, spacing: NativeDesign.Space.xs) {
                    ForEach(values.indices, id: \.self) { i in
                        GeometryReader { g in
                            VStack { Spacer(minLength: NativeDesign.Space.none); RoundedRectangle(cornerRadius: NativeDesign.Space.xs).fill(.white).frame(height: g.size.height * values[i] * shown(0.5 + Double(i) * 0.06)) }
                        }
                    }
                }
                .frame(height: NativeWrappedStyle.chartHeight)
                monthLetters
            }
        case .line(let points):
            NativeWrappedLine(points: points, progress: NativeWrappedStyle.ease((t - 0.5) / 2.4), filled: true).frame(height: NativeWrappedStyle.chartHeight)
        case .road(let points):
            VStack(spacing: NativeDesign.Space.xs) {
                NativeWrappedLine(points: points, progress: NativeWrappedStyle.ease((t - 0.4) / 3), filled: false).frame(height: NativeWrappedStyle.chartHeight)
                monthLetters
            }
        case .weeks(let levels):
            LazyVGrid(columns: Array(repeating: GridItem(.flexible(), spacing: NativeDesign.Space.xs), count: 13), spacing: NativeDesign.Space.xs) {
                ForEach(levels.indices, id: \.self) { i in
                    RoundedRectangle(cornerRadius: NativeDesign.Space.xs).fill(Color.white.opacity([0.15, 0.4, 0.7, 1][levels[i]]))
                        .aspectRatio(1, contentMode: .fit)
                        .scaleEffect(0.3 + 0.7 * shown(0.4 + Double(i) * 0.022)).opacity(shown(0.4 + Double(i) * 0.022))
                }
            }
        case .pins(let pins, let chips):
            VStack(alignment: .leading, spacing: NativeDesign.Space.medium) {
                GeometryReader { g in
                    ZStack(alignment: .topLeading) {
                        ForEach(pins.indices, id: \.self) { i in
                            Circle().fill(.white).frame(width: 11, height: 11)
                                .scaleEffect(shown(0.3 + Double(i) * 0.04))
                                .position(x: g.size.width * pins[i].x, y: g.size.height * pins[i].y)
                        }
                    }
                }
                .background(Color.black.opacity(0.14), in: RoundedRectangle(cornerRadius: NativeWrappedStyle.storyRadius))
                .frame(maxHeight: 260)
                HStack(spacing: NativeDesign.Space.xs) {
                    ForEach(chips, id: \.self) { chip in
                        Text(chip).font(.footnote.weight(.semibold)).padding(.horizontal, NativeDesign.Space.small).padding(.vertical, NativeDesign.Space.xs)
                            .background(Color.black.opacity(0.15), in: Capsule())
                    }
                }
            }
        default: EmptyView()
        }
    }

    private var monthLetters: some View {
        HStack(spacing: NativeDesign.Space.xs) {
            ForEach(NativeWrapped.months, id: \.self) { m in Text(m.prefix(1).uppercased()).font(.caption2.weight(.semibold)).opacity(0.7).frame(maxWidth: .infinity) }
        }
    }
    private func shiftKey(_ label: String) -> String { NativeWrapped.shiftName.first { $0.value == label.lowercased() }?.key ?? "" }

    private func summary(_ tiles: [(label: String, value: String, color: Int, art: String?)]) -> some View {
        VStack(alignment: .leading, spacing: NativeDesign.Space.medium) {
            Text(slide.title).font(NativeWrappedStyle.title).modifier(appear(0.1)).accessibilityAddTraits(.isHeader)
            if !slide.caption.isEmpty { Text(slide.caption).font(.subheadline.weight(.semibold)).opacity(0.85) }
            Grid(horizontalSpacing: NativeDesign.Space.small, verticalSpacing: NativeDesign.Space.small) {
                ForEach(Array(stride(from: 0, to: tiles.count, by: 2)), id: \.self) { i in
                    GridRow {
                        tile(tiles[i]).gridCellColumns(i + 1 < tiles.count ? 1 : 2)
                        if i + 1 < tiles.count { tile(tiles[i + 1]) }
                    }
                }
            }
            .modifier(appear(0.3))
            HStack(spacing: NativeDesign.Space.small) {
                Button("Rivedi", action: again).buttonStyle(NativeWrappedButton(primary: false)).accessibilityIdentifier("wrapped-again")
                Button("Chiudi", action: close).buttonStyle(NativeWrappedButton(primary: true))
            }
        }
    }
    private func tile(_ tile: (label: String, value: String, color: Int, art: String?)) -> some View {
        VStack(alignment: .leading, spacing: NativeDesign.Space.xxs) {
            Spacer(minLength: NativeDesign.Space.none)
            Text(tile.label).font(.caption.weight(.semibold))
            Text(tile.value).font(NativeWrappedStyle.tile).lineLimit(1).minimumScaleFactor(0.6)
        }
        .foregroundStyle(tile.color == NativeWrapped.yellow && tile.art == nil ? Color(red: 0.09, green: 0.06, blue: 0.02) : .white)
        .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .leading)
        .padding(NativeDesign.Space.medium)
        .background {
            ZStack {
                (tile.art == nil ? NativeWrappedStyle.color(tile.color) : Color(white: 0.085))
                if let art = tile.art, let week { NativeWrappedArt(art: art, week: week, background: -1, mini: true, t: 3, clock: 0) }
            }
        }
        .clipShape(RoundedRectangle(cornerRadius: NativeWrappedStyle.storyRadius))
    }
}

struct NativeWrappedAppear: ViewModifier {
    let p: Double
    func body(content: Content) -> some View { content.opacity(p).offset(y: (1 - p) * 16) }
}

struct NativeWrappedButton: ButtonStyle {
    let primary: Bool
    func makeBody(configuration: Configuration) -> some View {
        configuration.label.font(.body.weight(.bold)).frame(maxWidth: .infinity, minHeight: NativeDesign.Layout.touchTarget)
            .foregroundStyle(primary ? Color.black : Color.white)
            .background(primary ? Color.white : Color.white.opacity(0.12), in: RoundedRectangle(cornerRadius: NativeDesign.Space.medium))
            .opacity(configuration.isPressed ? 0.7 : 1)
    }
}

/// A line drawn from left to right as it plays; points are 0...1 from the top.
struct NativeWrappedLine: View {
    let points: [Double]
    let progress: Double
    let filled: Bool
    var body: some View {
        GeometryReader { g in
            let path = Path { p in
                for (i, v) in points.enumerated() {
                    let pt = CGPoint(x: points.count > 1 ? g.size.width * Double(i) / Double(points.count - 1) : g.size.width / 2, y: g.size.height * (0.05 + 0.9 * v))
                    if i == 0 { p.move(to: pt) } else { p.addLine(to: pt) }
                }
            }
            ZStack {
                if filled {
                    Path { p in p.addPath(path); p.addLine(to: CGPoint(x: g.size.width, y: g.size.height)); p.addLine(to: CGPoint(x: 0, y: g.size.height)); p.closeSubpath() }
                        .fill(Color.white.opacity(0.15 * progress))
                }
                path.trim(from: 0, to: progress).stroke(filled ? Color.white : Color.black.opacity(0.85), style: StrokeStyle(lineWidth: 4, lineCap: .round, lineJoin: .round))
            }
        }
    }
}

// MARK: - Grafica generativa della settimana

struct NativeWrappedArt: View {
    let art: String
    let week: NativeWrapped.Week
    let background: Int
    let mini: Bool
    let t: Double
    let clock: Double

    struct Seeded { var s: UInt64; mutating func next() -> Double { s = s &* 6364136223846793005 &+ 1442695040888963407; return Double(s >> 11) / Double(UInt64(1) << 53) } }
    private var others: [Color] { NativeWrapped.paletteHex.indices.filter { $0 != background }.map { NativeWrappedStyle.color($0) } }
    private func e(_ x: Double) -> Double { NativeWrappedStyle.ease(x) }
    private var ink: Color { background == NativeWrapped.yellow ? Color(red: 0.09, green: 0.06, blue: 0.02) : .white }

    var body: some View {
        Canvas { c, size in
            switch art {
            case "spend": spend(&c, size)
            case "food": food(&c, size)
            case "move": move(&c, size)
            case "weight": weight(&c, size)
            case "shifts": shifts(&c, size)
            default: cover(&c, size)
            }
        }
        .accessibilityHidden(true)
    }

    private func shape(_ c: inout GraphicsContext, kind: Int, center: CGPoint, size s: Double, turn: Int, color: Color) {
        var p = Path()
        switch kind {
        case 0: p.addEllipse(in: CGRect(x: -s / 2, y: -s / 2, width: s, height: s))
        case 1: p.addArc(center: CGPoint(x: 0, y: s / 2), radius: s / 2, startAngle: .degrees(180), endAngle: .degrees(360), clockwise: false); p.closeSubpath()
        case 2: p.move(to: CGPoint(x: -s / 2, y: s / 2)); p.addArc(center: CGPoint(x: -s / 2, y: s / 2), radius: s, startAngle: .degrees(-90), endAngle: .degrees(0), clockwise: false); p.closeSubpath()
        case 3: p.addRect(CGRect(x: -s / 2, y: -s / 2, width: s, height: s))
        default: p.move(to: CGPoint(x: -s / 2, y: s / 2)); p.addLine(to: CGPoint(x: s / 2, y: s / 2)); p.addLine(to: CGPoint(x: 0, y: -s / 2)); p.closeSubpath()
        }
        c.fill(p.applying(CGAffineTransform(rotationAngle: Double(turn) * .pi / 2).concatenating(CGAffineTransform(translationX: center.x, y: center.y))), with: .color(color))
    }

    private func cover(_ c: inout GraphicsContext, _ size: CGSize) {
        var r = Seeded(s: week.seed), cols = others
        let w = Double(size.width), h = Double(size.height), cw = w / 7, top = max(1, week.steps.max() ?? 1)
        if cols.isEmpty { cols = [.white] }
        for d in 0..<7 {
            let n = 2 + Int((week.steps[d] / top * 4 + (week.minutes[d] > 0 ? 1.5 : 0)).rounded())
            for j in 0..<n {
                let p = e(t * 1.6 - Double(d) * 0.08 - Double(j) * 0.05), s = cw * (0.7 + r.next() * 0.5)
                let kind = Int(r.next() * 5), turn = Int(r.next() * 4), color = cols[Int(r.next() * Double(cols.count)) % cols.count]
                let rise: Double = (1 - p) * 80 + sin(clock / 0.9 + Double(d + j)) * 3
                let y: Double = h - s * 0.45 - Double(j) * cw * 0.78 + rise
                shape(&c, kind: kind, center: CGPoint(x: Double(d) * cw + cw / 2, y: y), size: s * p, turn: turn, color: color)
            }
        }
    }

    private func spend(_ c: inout GraphicsContext, _ size: CGSize) {
        let w = Double(size.width), h = Double(size.height), cols = [Color.white] + others, top = max(1, week.spend.max() ?? 1)
        for (d, v) in week.spend.enumerated() where v > 0 {
            let p = e(t * 1.4 - Double(d) * 0.1), rad = (v / top).squareRoot() * w * 0.15 + 5
            let x: Double = w * 0.2 + Double(d) * w * 0.1
            let lift: Double = (d % 2 == 1 ? h * 0.36 : 0) + Double((d * 37) % 3) * h * 0.07
            let y: Double = h * 0.22 + lift + sin(clock / 1.1 + Double(d)) * 4
            c.fill(Path(ellipseIn: CGRect(x: x - rad * p, y: y - rad * p, width: 2 * rad * p, height: 2 * rad * p)), with: .color(cols[d % cols.count].opacity(0.92)))
            c.stroke(Path { $0.addArc(center: CGPoint(x: x, y: y), radius: rad * p + 5, startAngle: .zero, endAngle: .radians(2 * .pi * p), clockwise: false) }, with: .color(.white), lineWidth: 1.5)
            if !mini {
                c.opacity = p
                c.draw(Text("\(NativeWrapped.weekdayShort[d]) \(Int(v.rounded())) €").font(.caption2.weight(.semibold)).foregroundColor(ink), at: CGPoint(x: x, y: y + rad * p + 16))
                c.opacity = 1
            }
        }
    }

    private func food(_ c: inout GraphicsContext, _ size: CGSize) {
        let m = Double(min(size.width, size.height)), center = CGPoint(x: size.width / 2, y: size.height * 0.55)
        let macro = [NativeWrappedStyle.color(0), NativeWrappedStyle.color(NativeWrapped.yellow), NativeWrappedStyle.color(4)]
        let style = StrokeStyle(lineWidth: m * 0.035, lineCap: .round)
        for (d, row) in week.rows.enumerated() {
            let radius = (mini ? 6 : 24) + Double(d) * m * 0.055, p = e(t * 1.3 - Double(d) * 0.08)
            c.stroke(Path(ellipseIn: CGRect(x: center.x - radius, y: center.y - radius, width: 2 * radius, height: 2 * radius)), with: .color(Color.white.opacity(0.1)), style: style)
            guard row.kcal > 0 else { continue }
            let energy = row.protein * 4 + row.carbs * 4 + row.fat * 9
            let parts = energy > 0 ? [row.protein * 4 / energy, row.carbs * 4 / energy, row.fat * 9 / energy] : [1, 0, 0]
            var a = -Double.pi / 2 + sin(clock / 3 + Double(d)) * 0.05
            for (k, q) in parts.enumerated() {
                let length = q * min(1.25, row.kcal / week.goal) * 2 * .pi * p
                if length > 0.07 {
                    c.stroke(Path { $0.addArc(center: center, radius: radius, startAngle: .radians(a), endAngle: .radians(a + length - 0.06), clockwise: false) },
                             with: .color(energy > 0 ? macro[k] : .white), style: style)
                }
                a += length
            }
        }
    }

    private func move(_ c: inout GraphicsContext, _ size: CGSize) {
        var r = Seeded(s: week.seed &+ 3)
        let w = Double(size.width), h = Double(size.height), cols = [Color.white] + others, n = min(mini ? 80 : 260, Int(week.steps.reduce(0, +) / 1400))
        for i in 0..<max(0, n) {
            var x = r.next() * w, y = r.next() * h * 0.78
            let length = Int(18 + r.next() * 30 * e(t * 1.2 - Double(i) / Double(max(1, n)) * 0.6)), color = cols[Int(r.next() * Double(cols.count)) % cols.count], width = 1 + r.next() * 2.2
            var p = Path(); p.move(to: CGPoint(x: x, y: y))
            for _ in 0..<length {
                let a = sin(x * 0.008 + Double(week.seed % 97)) * 2 + cos(y * 0.01 + clock / 4) * 1.4
                x += cos(a) * 4; y += sin(a) * 4; p.addLine(to: CGPoint(x: x, y: y))
            }
            c.stroke(p, with: .color(color.opacity(0.75)), style: StrokeStyle(lineWidth: width, lineCap: .round))
        }
        for (d, v) in week.minutes.enumerated() where v > 0 {
            let p = e(t * 1.5 - 0.4 - Double(d) * 0.07), rad = (mini ? 3 + v / 30 : 8 + min(v, 120) / 6) * p, x = w * 0.12 + Double(d) * w * 0.127
            c.fill(Path(ellipseIn: CGRect(x: x - rad, y: h * 0.84 - rad, width: 2 * rad, height: 2 * rad)), with: .color(.white))
        }
        if !mini {
            for (d, label) in NativeWrapped.weekdayShort.enumerated() {
                c.draw(Text(label).font(.caption2.weight(.semibold)).foregroundColor(ink), at: CGPoint(x: w * 0.12 + Double(d) * w * 0.127, y: h * 0.93))
            }
        }
    }

    private func weight(_ c: inout GraphicsContext, _ size: CGSize) {
        let w = Double(size.width), h = Double(size.height), first = week.weights.first { $0 > 0 } ?? 0
        let kg = week.weights.map { $0 > 0 ? $0 : first }, low = (kg.min() ?? 0) - 0.4, high = (kg.max() ?? 0) + 0.4
        let y = { (v: Double) -> Double in h * 0.15 + (high - v) / max(0.1, high - low) * h * 0.5 }
        for (k, color) in others.prefix(5).enumerated() {
            var p = Path(); p.move(to: CGPoint(x: 0, y: h))
            for i in 0...60 {
                let f = Double(i) / 60 * 6, d = Int(f), q = f - Double(d), a = kg[d], b = kg[min(6, d + 1)]
                let v = a + (b - a) * (q * q * (3 - 2 * q))
                let wave: Double = sin(Double(i) / 6 + clock / 0.9 + Double(k)) * 4 + (1 - e(t * 1.4 - Double(k) * 0.1)) * h
                p.addLine(to: CGPoint(x: Double(i) / 60 * w, y: y(v) + Double(k) * h * 0.09 + wave))
            }
            p.addLine(to: CGPoint(x: w, y: h)); p.closeSubpath()
            c.fill(p, with: .color(color.opacity(0.85)))
        }
        let points = week.weights.enumerated().compactMap { $0.element > 0 ? CGPoint(x: w * 0.06 + Double($0.offset) * w * 0.147, y: y($0.element) - 14) : nil }
        guard points.count > 1 else { return }
        var line = Path(); line.addLines(points)
        c.stroke(line.trimmedPath(from: 0, to: e(t * 1.2)), with: .color(.white), style: StrokeStyle(lineWidth: mini ? 2 : 3, lineCap: .round, lineJoin: .round))
        for point in points { c.fill(Path(ellipseIn: CGRect(x: point.x - 4, y: point.y - 4, width: 8, height: 8)), with: .color(.white)) }
    }

    private func shifts(_ c: inout GraphicsContext, _ size: CGSize) {
        let w = Double(size.width), h = Double(size.height), cw = w / 7
        for (d, kind) in week.shifts.enumerated() {
            let p = e(t * 1.4 - Double(d) * 0.08), top = h * 0.08 + (1 - p) * h, rect = CGRect(x: Double(d) * cw + 2, y: top, width: cw - 4, height: h * 0.84)
            let base = NativeWrapped.shiftHex[kind].map(NativeWrappedStyle.hex) ?? Color.white.opacity(0.15)
            c.fill(Path(rect), with: .color(base))
            var inner = c; inner.clip(to: Path(rect))
            let step = h * 0.07, shift = (clock * 25 + Double(d) * 13).truncatingRemainder(dividingBy: step)
            for j in 0..<14 {
                let y = top + Double(j) * step + shift, x = Double(d) * cw
                var mark = Path()
                switch kind {
                case "night": mark.addRect(CGRect(x: x, y: y, width: cw, height: 3))
                case "rest", "off": mark.addEllipse(in: CGRect(x: x + cw * 0.28, y: y - cw * 0.22, width: cw * 0.44, height: cw * 0.44))
                case "morning": mark.move(to: CGPoint(x: x, y: y)); mark.addLine(to: CGPoint(x: x + cw, y: y - cw * 0.5)); mark.addLine(to: CGPoint(x: x + cw, y: y - cw * 0.35)); mark.addLine(to: CGPoint(x: x, y: y + cw * 0.15)); mark.closeSubpath()
                case "": break
                default: mark.addRect(CGRect(x: x + cw * 0.3, y: y, width: cw * 0.4, height: cw * 0.4))
                }
                inner.fill(mark, with: .color(Color.black.opacity(0.2)))
            }
            if !mini {
                c.opacity = p
                c.draw(Text(NativeWrapped.weekdayShort[d]).font(.caption.weight(.bold)).foregroundColor(.black), at: CGPoint(x: rect.midX, y: top + 18))
                c.opacity = 1
            }
        }
    }
}

// MARK: - Caricamento e ingressi

@MainActor enum NativeWrappedLoader {
    /// From the app's server (same numbers as the site); steps and workouts fall back to Salute on the phone.
    static func load(_ store: NativeStore, from: String, to: String, bloom: Bool) async -> NativeWrappedInput {
        if store.isDemo { return NativeWrapped.demo(from: from, to: to) }
        var transactions: [Record] = [], shifts: [Record] = []
        var month = String(from.prefix(7))
        while month <= String(to.prefix(7)) {
            if let life = try? await store.read("getLifeData", args: [.string(month)]).object { shifts += life.records("shifts") }
            if let finance = try? await store.read("getFinanceData", args: [.int(Int(month.prefix(4)) ?? 2026), .int(Int(month.suffix(2)) ?? 1)]).object { transactions += finance.records("transactions") }
            month = String(CivilDate.adding(1, to: month + "-01", component: .month).prefix(7))
        }
        var items: [Record] = []
        if bloom, let value = try? await store.read("getBloom") { items = value.object.records("items") }
        var health: [Record] = []
        if let value = try? await store.read("listHealthDays", args: [.string(from), .string(to)]) { health = value.object.records("days") }
        if !health.contains(where: { $0.text("type") == "HKQuantityTypeIdentifierStepCount" }) {
            for (day, steps) in await NativeHealthSteps.daily(from: from, to: to) {
                health.append(["day": .string(day), "type": .string("HKQuantityTypeIdentifierStepCount"), "sum": .number(steps), "count": .number(1)])
            }
            await NativeHealthWorkouts.shared.load()
            for (day, list) in NativeHealthWorkouts.shared.byDay where day >= from && day <= to {
                health.append(["day": .string(day), "type": .string("HKWorkoutTypeIdentifier"), "sum": .number(Double(list.reduce(0) { $0 + $1.minutes })), "count": .number(Double(list.count))])
            }
        }
        return NativeWrappedInput.build(from: from, to: to, health: health, diary: NativeNutritionUIFixture.current.entries, transactions: transactions,
                                        shifts: shifts, bloom: items, categoryName: NativeCategoryTree.label)
    }
}

/// «Il tuo anno»: loads, then plays.
struct NativeWrappedYearView: View {
    var year = NativeWrapped.yearOnShow()
    @EnvironmentObject private var store: NativeStore
    @State private var slides: [NativeWrappedSlide]?
    var body: some View {
        Group {
            if let slides { NativeWrappedStories(title: "LifeOS · Il tuo \(year)", slides: slides) }
            else { NativeWrappedWaiting(text: "Metto insieme il tuo anno…") }
        }
        .task {
            let today = CivilDate.day(), end = "\(year)-12-31" < today ? "\(year)-12-31" : today
            slides = NativeWrapped.year(year, await NativeWrappedLoader.load(store, from: "\(year)-01-01", to: end, bloom: true))
        }
    }
}

/// «La tua settimana»: the week before `monday` (default: last week). Avvisi opens it on Monday.
struct WeeklyRecapView: View {
    var monday = NativeWrapped.lastMonday()
    @EnvironmentObject private var store: NativeStore
    @State private var recap: (week: NativeWrapped.Week, slides: [NativeWrappedSlide])?
    var body: some View {
        Group {
            if let recap { NativeWrappedStories(title: "LifeOS · La tua settimana", slides: recap.slides, week: recap.week) }
            else { NativeWrappedWaiting(text: "Metto insieme la settimana…") }
        }
        .task {
            recap = NativeWrapped.week(monday, await NativeWrappedLoader.load(store, from: CivilDate.adding(-28, to: monday), to: CivilDate.adding(6, to: monday), bloom: false))
        }
    }
}

struct NativeWrappedWaiting: View {
    let text: String
    @Environment(\.dismiss) private var dismiss
    var body: some View {
        ZStack(alignment: .topTrailing) {
            NativeWrappedStyle.color(NativeWrapped.black).ignoresSafeArea()
            VStack(spacing: NativeDesign.Space.medium) { ProgressView().tint(.white); Text(text).font(.subheadline) }
                .foregroundStyle(.white.opacity(0.7)).frame(maxWidth: .infinity, maxHeight: .infinity)
            Button { dismiss() } label: { Image(systemName: "xmark").font(.body.weight(.semibold)).frame(width: NativeDesign.Layout.touchTarget, height: NativeDesign.Layout.touchTarget) }
                .foregroundStyle(.white).accessibilityLabel("Chiudi").padding(.horizontal, NativeDesign.Space.medium)
        }
    }
}

/// Entry row: a small generative cover, title, «Guarda». Opens the stories full screen.
struct NativeWrappedBanner: View {
    enum Kind { case year, week }
    let kind: Kind
    @EnvironmentObject private var store: NativeStore
    @State private var open = false
    private var sample: NativeWrapped.Week {
        let rows = [5, 9, 4, 7, 8, 3, 6].enumerated().map { NativeWrappedDay(steps: Double($0.element) * 1000, workoutMinutes: $0.offset % 2 == 0 ? 40 : 0) }
        return NativeWrapped.Week(monday: "", rows: rows, seed: kind == .year ? UInt64(NativeWrapped.yearOnShow()) : NativeWrapped.hash(NativeWrapped.lastMonday()), backgrounds: [])
    }
    var body: some View {
        Button { open = true } label: {
            HStack(spacing: NativeDesign.Space.medium) {
                NativeWrappedArt(art: "cover", week: sample, background: NativeWrapped.black, mini: true, t: 3, clock: 0)
                    .frame(width: NativeWrappedStyle.bannerArt, height: NativeWrappedStyle.bannerHeight)
                    .background(NativeWrappedStyle.color(NativeWrapped.black))
                VStack(alignment: .leading, spacing: NativeDesign.Space.xxs) {
                    Text(kind == .year ? "Il tuo \(NativeWrapped.yearOnShow())" : "La tua settimana").font(.subheadline.weight(.semibold)).foregroundStyle(.primary)
                    Text(kind == .year ? "Il riepilogo dell'anno, a storie" : "Il riepilogo della settimana scorsa").font(.footnote).foregroundStyle(NativeDesign.secondary)
                }
                Spacer(minLength: NativeDesign.Space.small)
                Text("Guarda").font(.footnote.weight(.semibold)).foregroundStyle(.primary).padding(.trailing, NativeDesign.Space.medium)
            }
            .background(NativeDesign.surface)
            .clipShape(RoundedRectangle(cornerRadius: NativeDesign.hybridRadius))
        }
        .buttonStyle(.plain)
        .accessibilityIdentifier(kind == .year ? "wrapped-year-open" : "wrapped-week-open")
        .fullScreenCover(isPresented: $open) {
            Group { if kind == .year { NativeWrappedYearView() } else { WeeklyRecapView() } }.environmentObject(store)
        }
    }
}
